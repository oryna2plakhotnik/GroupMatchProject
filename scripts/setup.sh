#!/usr/bin/env bash
# Одноразова підготовка: залежності backend (venv) і frontend (npm workspaces).
set -euo pipefail
. "$(dirname "$0")/lib.sh"
cd "$ROOT/backend"
if [ ! -d .venv ]; then PY="$(find_python)"; $PY -m venv .venv; fi
"$(venv_bin)/python" -m pip install -q -e '.[dev]'
cd "$ROOT" && npm install
bash "$ROOT/scripts/gen-api.sh"
echo "Готово. Далі: npm run dev"
