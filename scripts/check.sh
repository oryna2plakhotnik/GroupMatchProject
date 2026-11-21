#!/usr/bin/env bash
# Єдина перевірка якості: backend (ruff, mypy, pytest), frontend (lint, typecheck, vitest, build), генеровані файли.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
VB="$(venv_bin)"
step() { echo; echo "== $* =="; }

step "backend: ruff check"; (cd "$ROOT/backend" && "$VB/ruff" check .)
# Тести епіка не переформатовуються (AGENTS.md §7), тому формат перевіряємо лише для коду застосунку.
step "backend: ruff format --check"; (cd "$ROOT/backend" && "$VB/ruff" format --check app migrations)
step "backend: mypy"; (cd "$ROOT/backend" && "$VB/mypy")
step "backend: pytest"; bash "$ROOT/scripts/test-backend.sh"
step "frontend: eslint"; (cd "$ROOT" && npm run lint)
step "frontend: typecheck"; (cd "$ROOT" && npm run typecheck)
step "frontend: vitest"; (cd "$ROOT" && npm run test:frontend)
step "frontend: build"; (cd "$ROOT" && npm run build)
step "shared: генеровані файли відповідають OpenAPI"
bash "$ROOT/scripts/gen-api.sh" >/dev/null
if ! git -C "$ROOT" diff --quiet -- shared/openapi.json shared/src/api.d.ts; then
  echo "shared/ розійшовся з OpenAPI backend: запустіть npm run gen:api і закомітьте зміни." >&2
  exit 1
fi
echo; echo "Усі перевірки пройдено."
