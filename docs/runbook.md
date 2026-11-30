# Operations Runbook

## Daily operations

| Task | Command |
|---|---|
| Start full stack | `cd deployment && docker compose up -d --build` |
| Start local prod-parity staging | `./deployment/start-local-staging.sh` (web `:4173`, api `:8000`, Postgres `:5433`, Redis `:6380`, Chroma `:8001`) |
| Stop local staging | `./deployment/stop-local-staging.sh --clean` |
| Logs | `docker compose logs -f backend` |
| DB shell | `docker compose exec postgres psql -U vhc` |
| Local SQLite dev | `cd backend && DATABASE_URL="sqlite+aiosqlite:///./data/vhc_dev.db" ./venv/bin/uvicorn app.main:app --reload` |
| Backup uploads now | `docker compose exec backups tar czf /backups/manual.tar.gz /data/uploads` |

## Migrations

```bash
cd backend
alembic revision --autogenerate -m "describe change"
alembic upgrade head
```

Note: `init_db()` runs `create_all` only when `ENV` is not `production`/`prod`. Render and Docker production deployments run `alembic upgrade head`. `normalize_db_url()` automatically converts `postgres://` and `postgresql://` URLs to `postgresql+asyncpg://`.

## Health checks

- Backend: `GET /health` → `{"status":"ok", "app":"Virtual Human Clone", "version":"1.0.0", "ai_enabled":...}` and `GET /ready` → checks `database`, `redis`, and `chroma`.
- Postgres / Redis / Chroma: managed by compose healthchecks (`docker compose ps`)
- Full staging/cloud deployment guide: see `docs/deployment.md`.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Backend exits immediately: `ENCRYPTION_KEY must be set in production` | Generate a Fernet key: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |
| Assistant answers in offline mode | `OPENAI_API_KEY` unset or unreachable — deterministic fallbacks keep every endpoint functional |
| RAG answers missing context | Hit `POST /api/v1/auth/reindex` or use Settings → Rebuild AI RAG index |
| OTP codes not arriving | `SMS_PROVIDER=console` logs codes to backend stdout; configure Twilio credentials for live SMS |
| Google OAuth callback error | Ensure `GOOGLE_REDIRECT_URI` matches `<frontend-origin>/auth/callback` |
