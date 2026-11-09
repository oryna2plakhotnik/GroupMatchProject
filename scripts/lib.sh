# Спільні налаштування скриптів. Підключається через `source`.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ ! -f "$ROOT/.env" ]; then cp "$ROOT/.env.example" "$ROOT/.env"; echo "Створено .env з .env.example"; fi
# DATABASE_URL із середовища має пріоритет над .env (так само, як у pydantic-settings).
DATABASE_URL_FROM_ENV="${DATABASE_URL-}"
set -a; . "$ROOT/.env"; set +a
if [ -n "$DATABASE_URL_FROM_ENV" ]; then DATABASE_URL="$DATABASE_URL_FROM_ENV"; fi
export DATABASE_URL
# UTF-8 для виводу Python (зокрема OpenAPI з кирилицею) на Windows.
export PYTHONUTF8=1
# macOS: brew; Linux/WSL: найновіша версія з /usr/lib/postgresql (Debian/Ubuntu).
PGBIN="$( (brew --prefix postgresql@16 2>/dev/null) || true)/bin"
[ -x "$PGBIN/pg_ctl" ] || PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
[ -x "$PGBIN/pg_ctl" ] || PGBIN="$(dirname "$(command -v pg_ctl 2>/dev/null || echo /nonexistent/x)")"
PGDATA_DIR="$ROOT/.pgdata"
PGPORT_LOCAL=5433
# Локальна БД керується скриптами лише якщо DATABASE_URL вказує на localhost:5433.
is_local_db() { case "${DATABASE_URL-}" in *@localhost:$PGPORT_LOCAL/*|*@127.0.0.1:$PGPORT_LOCAL/*) return 0;; *) return 1;; esac; }
# Виконувані файли venv: bin/ на macOS/Linux, Scripts/ на Windows.
venv_bin() { if [ -d "$ROOT/backend/.venv/Scripts" ]; then echo "$ROOT/backend/.venv/Scripts"; else echo "$ROOT/backend/.venv/bin"; fi; }
# Python ≥ 3.11. Перевірка версії відсіює заглушку python3 з Microsoft Store на Windows.
find_python() {
  local c
  for c in python3.12 python3.11 python3 python "py -3"; do
    if $c -c 'import sys; sys.exit(sys.version_info < (3, 11))' >/dev/null 2>&1; then echo "$c"; return 0; fi
  done
  echo "Не знайдено Python ≥ 3.11" >&2
  return 1
}
