#!/usr/bin/env bash
# Одноразова підготовка: залежності backend (venv) і frontend (npm workspaces).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"
PY="$(command -v python3.12 || command -v python3.11 || command -v python3)"
[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/pip install -q -e '.[dev]'
cd "$ROOT" && npm install
bash "$ROOT/scripts/gen-api.sh"
[ -f .env ] || cp .env.example .env
echo "Готово. Далі: npm run dev"
