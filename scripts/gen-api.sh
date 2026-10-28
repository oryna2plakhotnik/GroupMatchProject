#!/usr/bin/env bash
# OpenAPI backend → shared/openapi.json → shared/src/api.d.ts (типи для frontend).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
(cd "$ROOT/backend" && .venv/bin/python -c "import json; from app.main import app; print(json.dumps(app.openapi(), indent=2, ensure_ascii=False))" > "$ROOT/shared/openapi.json")
(cd "$ROOT" && npx --no-install openapi-typescript shared/openapi.json -o shared/src/api.d.ts)
