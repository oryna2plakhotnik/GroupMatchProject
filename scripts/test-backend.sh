#!/usr/bin/env bash
# Smoke-тести backend (pytest) у venv.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
cd "$ROOT/backend" && "$(venv_bin)/python" -m pytest -q
