#!/usr/bin/env bash
set -euo pipefail

STAGING_DIR="${VHC_STAGING_DIR:-/tmp/vhc_staging_deploy}"
PG_BIN="$(dirname "$(command -v postgres)")"

for pidfile in frontend.pid uvicorn.pid chroma.pid; do
  if [ -f "$STAGING_DIR/$pidfile" ]; then
    pid="$(cat "$STAGING_DIR/$pidfile")"
    kill "$pid" 2>/dev/null || true
    rm -f "$STAGING_DIR/$pidfile"
  fi
done

# Kill any child vite preview node process on 4173 or uvicorn on 8000 from staging
pkill -f "vite preview --host 127.0.0.1 --port 4173" 2>/dev/null || true
pkill -f "uvicorn app.main:app --host 127.0.0.1 --port 8000" 2>/dev/null || true
pkill -f "chroma run --host 127.0.0.1 --port 8001" 2>/dev/null || true

redis-cli -p 6380 shutdown nosave 2>/dev/null || true
if [ -d "$STAGING_DIR/pgdata" ]; then
  "$PG_BIN/pg_ctl" -D "$STAGING_DIR/pgdata" stop -m immediate >/dev/null 2>&1 || true
fi

if [ "${1:-}" = "--clean" ]; then
  rm -rf "$STAGING_DIR"
fi

echo "Local staging stack stopped."
