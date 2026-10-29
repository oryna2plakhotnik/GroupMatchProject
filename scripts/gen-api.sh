#!/usr/bin/env bash
# OpenAPI backend → shared/openapi.json → shared/src/api.d.ts (типи для frontend).
set -euo pipefail
. "$(dirname "$0")/lib.sh"
(cd "$ROOT/backend" && "$(venv_bin)/python" -c "import json, sys; from app.main import app; open(sys.argv[1], 'w', encoding='utf-8', newline='\n').write(json.dumps(app.openapi(), indent=2, ensure_ascii=False) + '\n')" "$ROOT/shared/openapi.json")
(cd "$ROOT" && npx --no-install openapi-typescript shared/openapi.json -o shared/src/api.d.ts)
