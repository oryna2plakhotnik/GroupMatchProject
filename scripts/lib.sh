# Спільні налаштування скриптів. Підключається через `source`.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ ! -f "$ROOT/.env" ]; then cp "$ROOT/.env.example" "$ROOT/.env"; echo "Створено .env з .env.example"; fi
set -a; . "$ROOT/.env"; set +a
export DATABASE_URL
PGBIN="$( (brew --prefix postgresql@16 2>/dev/null) || true)/bin"
[ -x "$PGBIN/pg_ctl" ] || PGBIN="$(dirname "$(command -v pg_ctl 2>/dev/null || echo /nonexistent/x)")"
PGDATA_DIR="$ROOT/.pgdata"
PGPORT_LOCAL=5433
# Локальна БД керується скриптами лише якщо DATABASE_URL вказує на localhost:5433.
is_local_db() { case "$DATABASE_URL" in *@localhost:$PGPORT_LOCAL/*|*@127.0.0.1:$PGPORT_LOCAL/*) return 0;; *) return 1;; esac; }
