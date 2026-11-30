# Deployment & Staging Verification Guide — Virtual Human Clone

> **Scope Notice:** This configuration covers **staging and internal testing deployment only** (no public beta, public production launch, or app-store submission).
>
> **Visual Identity Rule:** Every web, dashboard, login, and mobile surface preserves the official **Grey and Blue** theme (`#090c10` deep robotic black, `#11161d` / `#161c24` dark graphite grey, `#2c3645` / `#94a3b8` metallic silver grey, `#3b82f6` / `#38bdf8` electric blue).

---

## 1. Verified Local Production-Parity Staging Stack

Run the full production-configured stack locally (PostgreSQL 16, Redis 7, ChromaDB 0.6.3, Alembic migrations, Fernet encrypted file storage, FastAPI `ENV=production`, and built Vite production SPA preview):

```bash
./deployment/start-local-staging.sh
```

Verified local staging endpoints (tested end-to-end):
- **Web Application (Built Production SPA):** `http://127.0.0.1:4173`
- **Backend API (`/api/v1`):** `http://127.0.0.1:8000/api/v1`
- **Liveness / Readiness Probes:** `http://127.0.0.1:8000/health` and `http://127.0.0.1:8000/ready` (`{"status":"ready","checks":{"database":"ok","redis":"ok","chroma":"ok"}}`)
- **PostgreSQL 16:** `127.0.0.1:5433` (`vhc_staging`, 19 public tables via `alembic upgrade head`)
- **Redis:** `127.0.0.1:6380`
- **ChromaDB:** `127.0.0.1:8001`

Teardown:

```bash
./deployment/stop-local-staging.sh          # preserves /tmp/vhc_staging_deploy state
./deployment/stop-local-staging.sh --clean  # removes temporary staging state
```

---

## 2. Cloud Deployment Targets (Configured in Repository)

### A. Backend — Render (`render.yaml`)
- Service: `virtual-human-clone-api` (`rootDir: backend`, `PYTHON_VERSION=3.11.9`)
- Start command: `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check: `/health` (and `/ready` verifies database, Redis, ChromaDB)
- Persistent disk: `/var/data/uploads` (`UPLOAD_DIR=/var/data/uploads`, or configure private `S3_BUCKET` for client-side Fernet-encrypted object storage)
- Database: `virtual-human-clone-db` (managed PostgreSQL)
- Required secrets (`sync: false` in `render.yaml`): `ENCRYPTION_KEY`, `ALLOWED_ORIGINS`, `REDIS_URL`, `CHROMA_HOST`, `S3_*` (if using object storage), `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID`/`SECRET`/`REDIRECT_URI`, `TWILIO_*`, `SENTRY_DSN`.

### B. Web Frontend — Vercel (`vercel.json`, `frontend/vercel.json`)
- Build: `npm install && npm run build` (`outputDirectory: dist` / `frontend/dist`)
- Security headers configured: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.
- Set `VITE_API_URL` (documented in `frontend/.env.example`) to your Render API base URL (`https://<render-service>.onrender.com/api/v1`).

### C. Containerized Stack — Docker Compose (`deployment/docker-compose.yml`)
- Services: `postgres:16-alpine`, `redis:7-alpine`, `chromadb/chroma:0.6.3`, `backend` (`Dockerfile.backend`), `frontend` (`Dockerfile.frontend` + `nginx.conf` proxying `/api/`, `/health`, `/ready`), and nightly `backups` service (`uploads_*.tar.gz`, 7-day retention).
- Run on any Docker-enabled host:
  ```bash
  cd deployment
  POSTGRES_PASSWORD=strong-staging-pw docker compose up -d --build
  ```

---

## 3. Mobile Internal Deployment Testing (`mobile/eas.json`)

- Configured for **internal testing only** (`distribution: "internal"` in `mobile/eas.json` profiles `development` and `preview` — no public store release or `submit` profile).
- Set `EXPO_PUBLIC_API_URL` in `mobile/.env` or `mobile/eas.json` to your reachable HTTPS staging API `/api/v1` URL.
- Build internal testing binaries once signed into an Expo EAS account:
  ```bash
  cd mobile
  npx eas build --profile preview --platform android   # internal APK
  npx eas build --profile preview --platform ios       # iOS simulator/internal build
  ```

---

## 4. Host / Account Blockers Observed During Automated Deployment Run
- **Cloud CLI & Account Auth:** `vercel`, `render`, and `eas` CLIs are not installed locally, `gh` keyring auth failed, and Vercel (`https://vercel.com/login`), Render (`https://dashboard.render.com/login-next`), and Expo (`https://expo.dev/`) require interactive user login in Chrome — therefore remote cloud URLs could not be provisioned automatically from this host.
- **Docker CLI / Mobile Native SDKs:** `docker`, CocoaPods (`pod`), and Android `adb`/SDK are absent on this machine, preventing local container image builds and native iOS/Android binary compilation.
