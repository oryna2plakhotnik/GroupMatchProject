#!/usr/bin/env bash
# Smoke-перевірка розгорнутого сервісу (docs/epics/07-release-demo.md §11): health, SPA fallback, CORS,
# створення сесії, завантаження знеособленого еталонного ІНП, GET /input, HTTPS.
# Запускається після кожного деплою `main`. УВАГА: створює тестову сесію в БД цільового сервісу
# (самоочищується за 7 днів, ADR-0005); нічого не видаляє.
#
#   API_URL=https://groupmatch-api.onrender.com WEB_URL=https://groupmatch-ashy.vercel.app npm run smoke:deploy
#
# Змінні: API_URL, WEB_URL (обов'язкові, без секретів); COLD_START_TIMEOUT — секунди на перший запит
# (холодний старт Render, ~40 с; за замовчуванням 120); ALLOW_INSECURE=1 — дозволити http (лише локальна перевірка).
# У вивід не потрапляють X-Session-ID і вміст файлу.
set -euo pipefail
# Не підключаємо scripts/lib.sh: він створює .env і читає DATABASE_URL, а цьому скрипту секрети не потрібні.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FIXTURE="$ROOT/backend/tests/fixtures/inp_sample_2025_2026.pdf"
: "${API_URL:?Вкажіть API_URL (адреса backend, напр. https://groupmatch-api.onrender.com)}"
: "${WEB_URL:?Вкажіть WEB_URL (адреса frontend, напр. https://groupmatch-ashy.vercel.app)}"
API_URL="${API_URL%/}"
WEB_URL="${WEB_URL%/}"
COLD_START_TIMEOUT="${COLD_START_TIMEOUT:-120}"
REQUEST_TIMEOUT=30
PY="$(command -v python3 || command -v python || true)"
[ -n "$PY" ] || { echo "Не знайдено python3 (потрібен для розбору JSON)" >&2; exit 2; }
[ -f "$FIXTURE" ] || { echo "Немає еталонного ІНП: $FIXTURE" >&2; exit 2; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FAILED=0
step() { echo; echo "== $* =="; }
ok() { echo "  ок: $*"; }
fail() { echo "  ПОМИЛКА: $*" >&2; FAILED=$((FAILED + 1)); }

# req TIMEOUT МЕТОД URL [аргументи curl…] → STATUS, файли $WORK/body і $WORK/headers.
STATUS=000
req() {
  local timeout="$1" method="$2" url="$3"
  shift 3
  : >"$WORK/body"; : >"$WORK/headers"
  STATUS="$(curl -sS --max-time "$timeout" -X "$method" -o "$WORK/body" -D "$WORK/headers" -w '%{http_code}' "$@" "$url" 2>"$WORK/err")" || {
    STATUS=000
    echo "  curl: $(head -c 200 "$WORK/err")" >&2
  }
}
header() { { tr -d '\r' <"$WORK/headers" | grep -i "^$1:" | head -1 | cut -d: -f2- | sed 's/^ *//'; } || true; }
# json ВИРАЗ → значення з $WORK/body (вираз Python над `d`); порожньо, якщо розібрати не вдалося.
json() { "$PY" -I -c 'import json,sys; d=json.load(open(sys.argv[1],encoding="utf-8")); print(eval(sys.argv[2]))' "$WORK/body" "$1" 2>/dev/null || true; }

step "HTTPS"
for u in "$API_URL" "$WEB_URL"; do
  case "$u" in
    https://*) ok "$u" ;;
    *) if [ "${ALLOW_INSECURE:-}" = "1" ]; then ok "$u (http дозволено ALLOW_INSECURE=1)"; else fail "$u не використовує HTTPS"; fi ;;
  esac
done

step "health backend (перший запит може бути холодним стартом, до ${COLD_START_TIMEOUT} с)"
req "$COLD_START_TIMEOUT" GET "$API_URL/api/v1/health"
if [ "$STATUS" = 200 ] && [ "$(json 'd.get("status")')" = ok ] && [ "$(json 'd.get("database")')" = ok ]; then
  ok "GET /api/v1/health → 200, status=ok, database=ok"
else
  fail "GET /api/v1/health → HTTP $STATUS (очікувалось 200, status=ok, database=ok)"
fi

step "frontend: прямий перехід на SPA-маршрути не дає 404"
for path in / /add /check /analysis; do
  req "$REQUEST_TIMEOUT" GET "$WEB_URL$path"
  if [ "$STATUS" = 200 ] && grep -q 'id="root"' "$WORK/body"; then ok "GET $path → 200, index.html"; else fail "GET $path → HTTP $STATUS (очікувався index.html)"; fi
done

step "frontend: збірка вшила адресу API (VITE_API_URL у Vercel)"
req "$REQUEST_TIMEOUT" GET "$WEB_URL/"
bundle="$(grep -o '/assets/[^"]*\.js' "$WORK/body" | head -1 || true)"
if [ -z "$bundle" ]; then
  fail "у index.html не знайдено JS-бандл"
else
  req "$REQUEST_TIMEOUT" GET "$WEB_URL$bundle"
  if [ "$STATUS" = 200 ] && grep -qF "$API_URL" "$WORK/body"; then ok "бандл містить адресу API"; else fail "бандл $bundle не містить адреси API: перевірте VITE_API_URL у Vercel і зробіть redeploy"; fi
fi

step "CORS: preflight від адреси frontend"
req "$REQUEST_TIMEOUT" OPTIONS "$API_URL/api/v1/sessions" \
  -H "Origin: $WEB_URL" -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: x-session-id,if-match,content-type"
allow_origin="$(header access-control-allow-origin)"
allow_headers="$(header access-control-allow-headers | tr 'A-Z' 'a-z')"
if [ "$STATUS" = 200 ] && [ "$allow_origin" = "$WEB_URL" ]; then ok "Access-Control-Allow-Origin збігається з WEB_URL"; else fail "preflight: HTTP $STATUS, Allow-Origin='$allow_origin' (очікувався $WEB_URL)"; fi
case "$allow_headers" in *x-session-id*if-match*|*if-match*x-session-id*) ok "дозволено X-Session-ID і If-Match" ;; *) fail "preflight не дозволяє X-Session-ID і If-Match: '$allow_headers'" ;; esac

step "сесія: створення (POST /sessions)"
SESSION_ID=""; REVISION=""
SESSION_HEADER_FILE="$WORK/session-header"
req "$REQUEST_TIMEOUT" POST "$API_URL/api/v1/sessions" -H "Origin: $WEB_URL" -H "Content-Type: application/json" -d '{"semester":"AUTUMN"}'
if [ "$STATUS" = 201 ]; then
  SESSION_ID="$(json 'd["data"]["sessionId"]')"
  REVISION="$(json 'd["meta"]["inputRevision"]')"
fi
if [ -n "$SESSION_ID" ] && [ -n "$REVISION" ]; then ok "POST /sessions → 201 (сесію створено, секрет не виводиться)"; else fail "POST /sessions → HTTP $STATUS"; fi
if [ "$(header access-control-allow-origin)" = "$WEB_URL" ]; then ok "відповідь POST /sessions має Allow-Origin = WEB_URL"; else fail "відповідь POST /sessions без Access-Control-Allow-Origin = WEB_URL"; fi
case "$(header access-control-expose-headers | tr 'A-Z' 'a-z')" in *etag*) ok "CORS відкриває ETag" ;; *) fail "відповідь не відкриває ETag (Access-Control-Expose-Headers)" ;; esac

if [ -n "$SESSION_ID" ] && [ -n "$REVISION" ]; then
  # Секрет сесії передається заголовком із файлу (`-H @файл`, curl ≥ 7.55), а не аргументом: так він не видимий у `ps`.
  printf 'X-Session-ID: %s\n' "$SESSION_ID" >"$SESSION_HEADER_FILE"
  step "завантаження еталонного ІНП (POST /files, знеособлена фікстура)"
  CLIENT_FILE_ID="$("$PY" -I -c 'import uuid; print(uuid.uuid4())')"
  req "$REQUEST_TIMEOUT" POST "$API_URL/api/v1/files" -H "Origin: $WEB_URL" \
    -H "@$SESSION_HEADER_FILE" -H "If-Match: \"input-$REVISION\"" \
    -F "manifest=[{\"clientFileId\":\"$CLIENT_FILE_ID\",\"sourceType\":\"INP\"}]" \
    -F "file_$CLIENT_FILE_ID=@$FIXTURE;type=application/pdf"
  if [ "$STATUS" = 200 ]; then ok "POST /files → 200"; else fail "POST /files → HTTP $STATUS"; fi

  step "GET /input"
  req "$REQUEST_TIMEOUT" GET "$API_URL/api/v1/input" -H "Origin: $WEB_URL" -H "@$SESSION_HEADER_FILE"
  inp_status="$(json 'next((f["status"] for f in d["data"]["files"] if f["sourceType"]=="INP"), "")')"
  disciplines="$(json 'len(d["data"]["disciplines"])')"
  if [ "$STATUS" = 200 ] && { [ "$inp_status" = PROCESSED ] || [ "$inp_status" = PROCESSED_WITH_WARNINGS ]; } && [ "${disciplines:-0}" -gt 0 ] 2>/dev/null; then
    ok "GET /input → 200, ІНП опрацьовано ($inp_status), дисциплін: $disciplines"
  else
    fail "GET /input → HTTP $STATUS, статус ІНП='$inp_status', дисциплін='${disciplines:-}'"
  fi
  if [ -n "$(header etag)" ]; then ok "є заголовок ETag"; else fail "відповідь без ETag"; fi
else
  echo; echo "Кроки POST /files і GET /input пропущено: сесію не створено." >&2
fi

echo
if [ "$FAILED" -gt 0 ]; then
  echo "Smoke НЕ пройдено: невдалих перевірок — $FAILED." >&2
  exit 1
fi
echo "Smoke пройдено."
