#!/usr/bin/env bash
# Запуск усього: БД → міграції → backend (8000) + frontend (5173). Ctrl+C зупиняє все.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

[ -d "$ROOT/backend/.venv" ] && [ -d "$ROOT/node_modules" ] || { echo "Спочатку виконайте: npm run setup"; exit 1; }

"$ROOT/scripts/db.sh" up
"$ROOT/scripts/db.sh" migrate

PIDS=()
cleanup() {
  trap - INT TERM EXIT
  echo; echo "Зупинка…"
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null || true; done
  wait 2>/dev/null || true
  # БД зупиняємо лише якщо її запустив цей скрипт
  if [ -f "$ROOT/.pgdata/.started_by_script" ]; then rm -f "$ROOT/.pgdata/.started_by_script"; "$ROOT/scripts/db.sh" down; fi
}
trap cleanup INT TERM EXIT

(cd "$ROOT/backend" && exec "$(venv_bin)/uvicorn" app.main:app --reload --port 8000) &
PIDS+=($!)
(cd "$ROOT/frontend" && exec npm run dev -- --host localhost) &
PIDS+=($!)

echo "UI: http://localhost:5173 | API: http://localhost:8000/api/v1/health | OpenAPI: http://localhost:8000/docs"
wait
