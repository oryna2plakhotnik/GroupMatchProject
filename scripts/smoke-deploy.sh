#!/usr/bin/env bash
# Smoke-перевірка розгорнутого сервісу (docs/epics/07-release-demo.md §11): health, SPA fallback, CORS,
# створення сесії, завантаження знеособленого еталонного ІНП, GET /input, HTTPS.
# Запускається після кожного деплою `main`. УВАГА: створює тестову сесію в БД цільового сервісу
# (самоочищується за 7 днів, ADR-0005); нічого не видаляє.
#
#   API_URL=https://groupmatch-api.onrender.com WEB_URL=https://groupmatch-ashy.vercel.app npm run smoke:deploy
#
# Змінні: API_URL, WEB_URL (обов'язкові, без секретів); COLD_START_TIMEOUT — бюджет у секундах на повтори
# health (холодний старт Render, ~40 с; за замовчуванням 120, остання спроба може тривати ще до 20 с); ALLOW_INSECURE=1 — дозволити http (лише локальна перевірка).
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
case "$COLD_START_TIMEOUT" in ''|*[!0-9]*) echo "COLD_START_TIMEOUT має бути цілим числом секунд" >&2; exit 2 ;; esac
REQUEST_TIMEOUT=30
PY=""
for c in python3 python py; do
  # Достатньо, що команда існує й справді запускає інтерпретатор (а не заглушку Microsoft Store).
  if command -v "$c" >/dev/null 2>&1 && "$c" -I -c 'import sys' >/dev/null 2>&1; then PY="$c"; break; fi
done
[ -n "$PY" ] || { echo "Не знайдено робочого python (потрібен для розбору JSON)" >&2; exit 2; }
[ -f "$FIXTURE" ] || { echo "Немає еталонного ІНП: $FIXTURE" >&2; exit 2; }

WORK="$(mktemp -d)"
trap 'cd /; rm -rf "$WORK"' EXIT
# Усі файли для curl і Python — відносні шляхи в тимчасовій теці: нативний curl.exe у Git Bash не завжди відкриває
# абсолютні POSIX-шляхи (`-H @файл`, `-F …=@файл`).
cp "$FIXTURE" "$WORK/inp.pdf"
cd "$WORK"
FAILED=0
step() { echo; echo "== $* =="; }
ok() { echo "  ок: $*"; }
fail() { echo "  ПОМИЛКА: $*" >&2; FAILED=$((FAILED + 1)); }

# req TIMEOUT МЕТОД URL [аргументи curl…] → STATUS, файли body і headers (відповідь і заголовки останньої відповіді).
STATUS=000
req() {
  local timeout="$1" method="$2" url="$3"
  shift 3
  : >body; : >headers
  STATUS="$(curl -sS --max-time "$timeout" -X "$method" -o body -D headers -w '%{http_code}' "$@" "$url" 2>err)" || {
    STATUS=000
    echo "  $(head -c 200 err)" >&2
  }
  # Лишаємо лише заголовки останньої відповіді (раніше можуть бути `100 Continue` чи редірект).
  awk '/^HTTP\//{buf=""} {buf=buf $0 "\n"} END{printf "%s", buf}' headers >headers.last && mv headers.last headers
}
header() { { tr -d '\r' <headers | grep -i "^$1:" | head -1 | cut -d: -f2- | sed 's/^ *//'; } || true; }
# json ВИРАЗ → значення з body (вираз Python над `d`); порожньо, якщо розібрати не вдалося.
json() { "$PY" -I -c 'import json,sys; d=json.load(open(sys.argv[1],encoding="utf-8")); print(eval(sys.argv[2]))' body "$1" 2>/dev/null || true; }

step "HTTPS"
for u in "$API_URL" "$WEB_URL"; do
  case "$u" in
    https://*) ok "$u" ;;
    *) if [ "${ALLOW_INSECURE:-}" = "1" ]; then ok "$u (http дозволено ALLOW_INSECURE=1)"; else fail "$u не використовує HTTPS"; fi ;;
  esac
done

step "health backend (перший запит може бути холодним стартом, до ${COLD_START_TIMEOUT} с)"
# Холодний старт Render і «прокидання» Neon (ліміт БД у health — кілька секунд) можуть дати хибний провал першої
# спроби, тому повторюємо до COLD_START_TIMEOUT. Кожна спроба — до 20 с.
HEALTHY=0; ATTEMPTS=0; SECONDS=0
while :; do
  ATTEMPTS=$((ATTEMPTS + 1))
  req 20 GET "$API_URL/api/v1/health"
  if [ "$STATUS" = 200 ] && [ "$(json 'd.get("status")')" = ok ] && [ "$(json 'd.get("database")')" = ok ]; then HEALTHY=1; break; fi
  [ "$SECONDS" -lt "$COLD_START_TIMEOUT" ] || break
  echo "  спроба $ATTEMPTS: HTTP $STATUS, повторюємо через 5 с…"
  sleep 5
done
if [ "$HEALTHY" = 1 ]; then
  ok "GET /api/v1/health → 200, status=ok, database=ok (спроб: $ATTEMPTS, $SECONDS с)"
else
  fail "GET /api/v1/health → HTTP $STATUS після $ATTEMPTS спроб (очікувалось 200, status=ok, database=ok)"
fi

step "frontend: прямий перехід на SPA-маршрути не дає 404"
for path in / /add /check /analysis; do
  req "$REQUEST_TIMEOUT" GET "$WEB_URL$path"
  if [ "$STATUS" = 200 ] && grep -q 'id="root"' body; then ok "GET $path → 200, index.html"; else fail "GET $path → HTTP $STATUS (очікувався index.html)"; fi
done

step "frontend: збірка вшила адресу API (VITE_API_URL у Vercel)"
req "$REQUEST_TIMEOUT" GET "$WEB_URL/"
bundle="$(grep -o '/assets/[^"]*\.js' body | head -1 || true)"
if [ -z "$bundle" ]; then
  fail "у index.html не знайдено JS-бандл"
else
  req "$REQUEST_TIMEOUT" GET "$WEB_URL$bundle"
  if [ "$STATUS" = 200 ] && grep -qF "$API_URL" body; then ok "бандл містить адресу API"; else fail "бандл $bundle не містить адреси API: перевірте VITE_API_URL у Vercel і зробіть redeploy"; fi
fi

if [ "$HEALTHY" != 1 ]; then
  echo; echo "API недоступний (health не пройшов): перевірки CORS і сесії пропущено." >&2
else
step "CORS: preflight від адреси frontend"
req "$REQUEST_TIMEOUT" OPTIONS "$API_URL/api/v1/sessions" \
  -H "Origin: $WEB_URL" -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: x-session-id,if-match,content-type"
allow_origin="$(header access-control-allow-origin)"
allow_headers="$(header access-control-allow-headers | tr 'A-Z' 'a-z')"
if [ "$STATUS" = 200 ] && [ "$allow_origin" = "$WEB_URL" ]; then ok "Access-Control-Allow-Origin збігається з WEB_URL"; else fail "preflight: HTTP $STATUS, Allow-Origin='$allow_origin' (очікувався $WEB_URL)"; fi
req "$REQUEST_TIMEOUT" OPTIONS "$API_URL/api/v1/sessions" -H "Origin: $WEB_URL" -H "Access-Control-Request-Method: PUT" -H "Access-Control-Request-Headers: x-session-id,if-match"
case "$(header access-control-allow-methods | tr 'a-z' 'A-Z')" in *PUT*) ok "дозволено метод PUT" ;; *) fail "preflight не дозволяє PUT (frontend його використовує)" ;; esac
case "$allow_headers" in *x-session-id*if-match*|*if-match*x-session-id*) ok "дозволено X-Session-ID і If-Match" ;; *) fail "preflight не дозволяє X-Session-ID і If-Match: '$allow_headers'" ;; esac

step "сесія: створення (POST /sessions)"
SESSION_ID=""; REVISION=""
SESSION_HEADER_FILE="session-header"
req "$REQUEST_TIMEOUT" POST "$API_URL/api/v1/sessions" -H "Origin: $WEB_URL" -H "Content-Type: application/json" -d '{"semester":"AUTUMN"}'
if [ "$STATUS" = 201 ]; then
  SESSION_ID="$(json 'd["data"]["sessionId"]')"
  REVISION="$(json 'd["meta"]["inputRevision"]')"
fi
if [ -n "$SESSION_ID" ] && [ -n "$REVISION" ]; then ok "POST /sessions → 201 (сесію створено, секрет не виводиться)"; else fail "POST /sessions → HTTP $STATUS"; fi
if [ "$(header access-control-allow-origin)" = "$WEB_URL" ]; then ok "відповідь POST /sessions має Allow-Origin = WEB_URL"; else fail "відповідь POST /sessions без Access-Control-Allow-Origin = WEB_URL"; fi
case "$(header access-control-expose-headers | tr 'A-Z' 'a-z')" in *etag*) ok "CORS відкриває ETag" ;; *) fail "відповідь не відкриває ETag (Access-Control-Expose-Headers)" ;; esac

fi

if [ -n "$SESSION_ID" ] && [ -n "$REVISION" ]; then
  # Секрет сесії передається заголовком із файлу (`-H @файл`, curl ≥ 7.55), а не аргументом: так він не видимий у `ps`.
  printf 'X-Session-ID: %s\n' "$SESSION_ID" >"$SESSION_HEADER_FILE"
  step "завантаження еталонного ІНП (POST /files, знеособлена фікстура)"
  CLIENT_FILE_ID="$("$PY" -I -c 'import uuid; print(uuid.uuid4())')"
  req "$REQUEST_TIMEOUT" POST "$API_URL/api/v1/files" -H "Origin: $WEB_URL" \
    -H "@$SESSION_HEADER_FILE" -H "If-Match: \"input-$REVISION\"" \
    -F "manifest=[{\"clientFileId\":\"$CLIENT_FILE_ID\",\"sourceType\":\"INP\"}]" \
    -F "file_$CLIENT_FILE_ID=@inp.pdf;type=application/pdf"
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
