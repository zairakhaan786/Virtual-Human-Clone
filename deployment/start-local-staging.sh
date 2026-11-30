#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
STAGING_DIR="${VHC_STAGING_DIR:-/tmp/vhc_staging_deploy}"
PG_BIN="$(dirname "$(command -v postgres)")"

mkdir -p "$STAGING_DIR"/{pgdata,redisdata,chromadata,uploads,logs}

if [ ! -f "$STAGING_DIR/fernet.key" ]; then
  "$ROOT_DIR/backend/venv/bin/python" -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())" > "$STAGING_DIR/fernet.key"
fi
export ENCRYPTION_KEY="$(cat "$STAGING_DIR/fernet.key")"
export ENV=production
export DEBUG=false
export SECRET_KEY="${SECRET_KEY:-vhc-local-staging-secret-key-at-least-32-chars}"
export DATABASE_URL="postgresql+asyncpg://vhc@127.0.0.1:5433/vhc_staging"
export REDIS_URL="redis://127.0.0.1:6380/0"
export CHROMA_HOST="127.0.0.1"
export CHROMA_PORT="8001"
export UPLOAD_DIR="$STAGING_DIR/uploads"
export ALLOWED_ORIGINS="http://127.0.0.1:4173,http://localhost:4173"
export RATE_LIMIT_DEFAULT="100/minute"

if [ ! -f "$STAGING_DIR/pgdata/PG_VERSION" ]; then
  "$PG_BIN/initdb" -D "$STAGING_DIR/pgdata" -U vhc -A trust >/dev/null
fi
if ! "$PG_BIN/pg_ctl" -D "$STAGING_DIR/pgdata" status >/dev/null 2>&1; then
  "$PG_BIN/pg_ctl" -D "$STAGING_DIR/pgdata" -l "$STAGING_DIR/logs/postgres.log" -o "-p 5433 -k $STAGING_DIR" start
fi
if ! "$PG_BIN/psql" -h 127.0.0.1 -p 5433 -U vhc -lqt | cut -d \| -f 1 | grep -qw vhc_staging; then
  "$PG_BIN/createdb" -h 127.0.0.1 -p 5433 -U vhc vhc_staging
fi

if ! redis-cli -p 6380 ping >/dev/null 2>&1; then
  redis-server --port 6380 --dir "$STAGING_DIR/redisdata" --daemonize yes \
    --pidfile "$STAGING_DIR/redis.pid" --logfile "$STAGING_DIR/logs/redis.log"
fi

if ! curl -sf http://127.0.0.1:8001/api/v2/heartbeat >/dev/null 2>&1 && ! curl -sf http://127.0.0.1:8001/api/v1/heartbeat >/dev/null 2>&1; then
  cd "$ROOT_DIR/backend"
  nohup ./venv/bin/chroma run --host 127.0.0.1 --port 8001 --path "$STAGING_DIR/chromadata" \
    >"$STAGING_DIR/logs/chroma.log" 2>&1 &
  echo $! > "$STAGING_DIR/chroma.pid"
  for _ in $(seq 1 40); do
    if curl -sf http://127.0.0.1:8001/api/v2/heartbeat >/dev/null 2>&1 || curl -sf http://127.0.0.1:8001/api/v1/heartbeat >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

cd "$ROOT_DIR/backend"
./venv/bin/alembic upgrade head

if ! curl -sf http://127.0.0.1:8000/health >/dev/null 2>&1; then
  nohup ./venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 \
    >"$STAGING_DIR/logs/uvicorn.log" 2>&1 &
  echo $! > "$STAGING_DIR/uvicorn.pid"
  for _ in $(seq 1 30); do
    if curl -sf http://127.0.0.1:8000/health >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

cd "$ROOT_DIR/frontend"
npm run build >/dev/null
if ! curl -sf http://127.0.0.1:4173/ >/dev/null 2>&1; then
  nohup npm run preview -- --host 127.0.0.1 --port 4173 \
    >"$STAGING_DIR/logs/frontend.log" 2>&1 &
  echo $! > "$STAGING_DIR/frontend.pid"
  for _ in $(seq 1 30); do
    if curl -sf http://127.0.0.1:4173/ >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

echo "STAGING_WEB_URL=http://127.0.0.1:4173"
echo "STAGING_API_URL=http://127.0.0.1:8000/api/v1"
echo "STAGING_READY=$(curl -s http://127.0.0.1:8000/ready)"
