#!/usr/bin/env bash
# Керування локальним PostgreSQL та міграціями: db.sh up | down | migrate
set -euo pipefail
. "$(dirname "$0")/lib.sh"

up() {
  if ! is_local_db; then echo "DATABASE_URL не локальний — використовується зовнішня БД."; return; fi
  [ -x "$PGBIN/pg_ctl" ] || { echo "Локальний PostgreSQL не знайдено. Найпростіше (усі ОС, обов'язково на Windows): вкажіть власну базу Neon у DATABASE_URL у .env (README, «Власна база на Neon»). Альтернатива лише для macOS/Linux: brew install postgresql@16."; exit 1; }
  if [ ! -d "$PGDATA_DIR" ]; then
    "$PGBIN/initdb" -D "$PGDATA_DIR" -U postgres --auth=trust -E UTF8 >/dev/null
  fi
  if ! "$PGBIN/pg_isready" -q -h localhost -p $PGPORT_LOCAL; then
    "$PGBIN/pg_ctl" -D "$PGDATA_DIR" -o "-p $PGPORT_LOCAL -c listen_addresses=localhost" -l "$ROOT/.pglog" -w start >/dev/null
    touch "$ROOT/.pgdata/.started_by_script"
  fi
  PSQL=("$PGBIN/psql" -h localhost -p $PGPORT_LOCAL -U postgres -v ON_ERROR_STOP=1 -qtA)
  [ "$("${PSQL[@]}" -c "SELECT 1 FROM pg_roles WHERE rolname='groupmatch'")" = 1 ] || \
    "${PSQL[@]}" -c "CREATE ROLE groupmatch LOGIN PASSWORD 'groupmatch'"
  [ "$("${PSQL[@]}" -c "SELECT 1 FROM pg_database WHERE datname='groupmatch'")" = 1 ] || \
    "${PSQL[@]}" -c "CREATE DATABASE groupmatch OWNER groupmatch"
  echo "Локальний PostgreSQL готовий (localhost:$PGPORT_LOCAL)."
}

down() {
  if is_local_db && [ -d "$PGDATA_DIR" ]; then
    "$PGBIN/pg_ctl" -D "$PGDATA_DIR" -m fast stop >/dev/null 2>&1 || true
    echo "Локальний PostgreSQL зупинено (дані в .pgdata збережено)."
  fi
}

migrate() { (cd "$ROOT/backend" && "$(venv_bin)/alembic" upgrade head); }

"${1:?usage: db.sh up|down|migrate}"
