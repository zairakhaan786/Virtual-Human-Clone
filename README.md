# Virtual Human Clone — AI-Powered Digital Human & Fashion-Health Intelligence Platform

> **One Person → One Digital Clone.**
>
> A full-stack digital twin platform combining anthropometric body profiling, 3D avatar visualization, MediaPipe camera body scanning, multi-currency fashion intelligence & virtual try-on, encrypted healthcare document parsing & anatomical visualization, personal knowledge tracking, and a RAG-backed AI assistant.

---

## Implemented Modules & Capabilities

| Module | What is implemented |
|---|---|
| **Auth & Security** | Email + password signup/login, JWT + rotating refresh tokens, TOTP MFA (QR setup, verify, disable), session list & revocation, password change, GDPR consent gate, full JSON export (sensitive secrets stripped), account erasure (`DELETE /api/v1/auth/me`), audit log. Google OAuth, Apple Sign-In, and Twilio SMS OTP activate when configured via environment variables (console OTP logging in dev). |
| **Digital Human Clone** | Personal profile, 20+ body measurements, derived BMI & body type classification, completeness score, immutable measurement history snapshots, optional encrypted face photo upload (`POST /api/v1/clone/face-photo`), interactive Three.js 3D avatar, LiDAR/camera-ready schema (`scan_data`). |
| **Body Scan** | Front + side camera capture with MediaPipe PoseLandmarker, multi-frame median landmark robustness, height calibration, elliptical circumference math, per-measurement confidence scores (`backend/app/modules/scan/engine.py`). |
| **Fashion Intelligence** | Style DNA preferences, personal wardrobe CRUD, deterministic + weather-aware outfit engine (Open-Meteo), rule matching against `backend/data/fashion_rules.json` (1,019 rules), **multi-currency conversion** (`INR`, `USD`, `EUR`, `GBP`, `CAD` via `open.er-api.com` with cached fallback), **brand comparison** across Zara, H&M, Myntra, Ajio, FabIndia, Uniqlo, Mango, Amazon Fashion, **ML affordability predictor** (Random Forest + XGBoost/GradientBoosting + Logistic Regression ensemble), **retail analytics** over wardrobe + rules, and **3D Virtual Try-On** ease simulation. |
| **Healthcare Vault** | Fernet-encrypted medical file uploads (blood/lab reports, X-ray, MRI, CT, ultrasound, prescription, ECG, vaccination), deterministic lab-value extraction with normal/high/low flags, technical image metrics (`width`, `height`, `contrast`, grayscale check), interactive `BodyMap` anatomical highlighting, inline brightness/contrast/zoom image viewer, lab trend tracking, and explicit clinical safety disclaimers (AI summaries never invent diagnoses). |
| **Personal Knowledge** | Allergies, medications, conditions, fitness goals, nutrition logs, and sleep logs with 7-day trend summaries (`/api/v1/knowledge/summary`, cached). |
| **AI Assistant (RAG)** | SSE streaming chat backed by ChromaDB vector retrieval + structured clone, fashion preference, wardrobe, knowledge, and medical context injection, persisted conversation history, and intent-aware offline fallback (`backend/data/training_intents.json`) when `OPENAI_API_KEY` is unset. |
| **Timeline & Dashboard** | Versioned timeline events with field-level diffs and a unified overview dashboard (`/api/v1/dashboard/`). |

---

## VHC HEALTH — Your Body. Your Digital Twin. (Vision & Roadmap)

Virtual Human Clone is evolving into an **AI-powered human digital twin platform**. The healthcare product, **VHC Health**, will make the person's digital human the centre of their medical experience: layered 3D anatomy (skeleton, muscles, organs, nervous system) personalised to their measurements, medical records and imaging linked to body structures, a strict provenance model that separates *extracted data*, *AI explanations*, *suspected findings* and *clinician-confirmed findings*, patient-controlled sharing with doctors, a clinician/hospital portal, and future VHC Health Scanner hardware.

| Status | Scope |
|---|---|
| **Implemented today** | Everything in the table above, including the encrypted Healthcare Vault, 2D BodyMap, parametric 3D avatar, lab trends and RAG assistant. |
| **Planned (not yet built)** | Layered 3D anatomy, structure-linked findings with provenance levels, sharing & access grants, clinician portal, DICOM parsing/viewer, scan comparison, FHIR/PACS integration, wearables, scanner pilot. |
| **Long-term research (not promised)** | Patient-specific physiological simulation, neuron-level or connectome brain modelling, real-time brain activity. |

The platform never invents diagnoses or findings and does not claim HIPAA/GDPR/DPDP certification. Details: [`docs/vhc-health/`](docs/vhc-health/README.md) — [Vision](docs/vhc-health/VISION.md) · [Capability assessment](docs/vhc-health/CAPABILITY_ASSESSMENT.md) · [Target architecture](docs/vhc-health/ARCHITECTURE.md) · [Roadmap](docs/vhc-health/ROADMAP.md).

---

## Architecture

```text
frontend/   React 18 + TypeScript + Vite + Tailwind CSS + Framer Motion
            Three.js 3D Avatar + Recharts Analytics + Interactive BodyMap
            Global CurrencyContext (INR / USD / EUR / GBP / CAD)
mobile/     React Native + Expo (SDK 52) TypeScript client + native ios/ & android/ projects
            Shares FastAPI /api/v1 auth & data, SecureStore tokens, device Camera/LiDAR detection
backend/    FastAPI (async) + SQLAlchemy 2.0 + Alembic
            PostgreSQL (prod) or SQLite aiosqlite (local dev/tests)
            Redis cache/rate-limit (with in-memory fallback)
            ChromaDB vector index + Fernet encrypted upload storage (local or optional S3/R2)
            scikit-learn + XGBoost affordability ensemble + MediaPipe scan math
deployment/ Dockerfiles (backend + nginx frontend), docker-compose, nginx.conf
render.yaml Render Web Service + managed Postgres blueprint
vercel.json Vercel SPA build + rewrite config
docs/       Architecture & security audit documentation (`docs/security-audit.md`)
            VHC Health vision, capability assessment, target architecture & roadmap (`docs/vhc-health/`)
```

---

## Quick Start (Local Development)

### 1. Backend

```bash
cd backend
python3.11 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

For quick local development without Docker/Postgres, run with SQLite:

```bash
DATABASE_URL="sqlite+aiosqlite:///./data/vhc_dev.db" uvicorn app.main:app --reload --port 8000
# OpenAPI docs: http://localhost:8000/docs
```

Or start PostgreSQL, Redis, and ChromaDB with Docker Compose:

```bash
cd deployment && docker compose up -d postgres redis chroma
cd ../backend && uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
# App: http://localhost:5173
```

---

## Key Environment Variables (`backend/.env`)

| Variable | Purpose | Default / Notes |
|---|---|---|
| `ENV` | `development` \| `production` | `development` (`validate_production_secrets()` enforces strong keys in `production`) |
| `DEBUG` | Enables `/docs` | `true` (set `false` in prod) |
| `SECRET_KEY` | JWT signing key | Must be strong random value (`>= 32` chars) in prod |
| `ENCRYPTION_KEY` | Fernet key for medical & face blobs | Required in prod |
| `S3_BUCKET` / `S3_*` | Optional S3/R2 encrypted object storage | Client-side Fernet encryption before S3 upload |
| `SENTRY_DSN` | Optional Sentry error tracking | Disabled when unset (`send_default_pii=False`) |
| `DATABASE_URL` | Async DB connection string | `postgresql+asyncpg://...` or `sqlite+aiosqlite:///...` |
| `REDIS_URL` | Redis cache & rate limits | Optional in dev (falls back to memory) |
| `CHROMA_HOST` / `CHROMA_PORT` | ChromaDB vector store | Optional (graceful fallback if unreachable) |
| `OPENAI_API_KEY` | Enables LLM chat & vision explanations | Optional (deterministic fallbacks active when unset) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` | Google OAuth | Redirect URI defaults to `http://localhost:5173/auth/callback` |
| `SMS_PROVIDER` / `TWILIO_*` | Phone OTP delivery | `console` logs OTPs in dev; `twilio` for SMS |

---

## Key API Endpoints (`/api/v1`)

- **Auth**: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `GET/PATCH /auth/me/consent`, `DELETE /auth/me`, `PATCH /auth/me/password`, `POST /auth/me/mfa/setup|verify`, `DELETE /auth/me/mfa`, `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `GET /auth/export`, `POST /auth/reindex`, `GET /auth/google`, `POST /auth/google/callback`, `POST /auth/apple/callback`
- **System**: `GET /health`, `GET /ready` (PostgreSQL, Redis, ChromaDB readiness probe)
- **Clone & Scan**: `GET/PATCH /clone/`, `GET /clone/measurements/history`, `GET /clone/size-recommendation`, `POST /clone/face-photo`, `POST /scan/process`, `POST /scan/process-image`
- **Fashion Intelligence**: `GET/PUT /fashion/preferences`, `GET/POST /fashion/wardrobe`, `DELETE /fashion/wardrobe/{id}`, `GET /fashion/sizes`, `POST /fashion/outfit-recommendation`, `POST /fashion/styling-consultation`, `GET /fashion/currency/rates`, `GET /fashion/currency/convert`, `GET /fashion/brands/compare`, `POST /fashion/affordability`, `GET /fashion/analytics`, `POST /fashion/try-on`
- **Healthcare**: `POST /healthcare/records`, `GET /healthcare/records`, `GET /healthcare/records/{id}`, `GET /healthcare/records/{id}/file`, `DELETE /healthcare/records/{id}`, `GET /healthcare/trends/{metric}`
- **Knowledge, Assistant, Timeline, Dashboard**: `/knowledge/{allergies,medications,conditions,fitness-goals,nutrition,sleep}`, `GET /knowledge/summary`, `POST /assistant/chat` (SSE), `GET /assistant/conversations`, `GET /assistant/conversations/{id}/messages`, `GET /timeline/`, `GET /dashboard/`

---

## Testing & Verification

```bash
# Backend lint + unit & integration tests
cd backend
./venv/bin/ruff check app tests
./venv/bin/pytest -v

# Frontend strict TypeScript check + production bundle
cd ../frontend
npx tsc -b && npm run build

# Mobile app strict TypeScript check (native iOS/Android simulator builds require Xcode/CocoaPods & Android SDK)
cd ../mobile
npx tsc --noEmit
```

---

## Deployment

- **Deployment Guide**: See `docs/deployment.md` for staging configuration, environment matrices, and internal mobile testing instructions (non-public deployment scope; official grey-and-blue branding).
- **Local Production-Parity Staging**: `./deployment/start-local-staging.sh` serves built SPA (`http://127.0.0.1:4173`), FastAPI (`http://127.0.0.1:8000`), PostgreSQL 16, Redis, and ChromaDB (`./deployment/stop-local-staging.sh --clean` to stop).
- **Docker Compose**: `cd deployment && POSTGRES_PASSWORD=strong-password docker compose up -d --build` (serves nginx SPA on port `8080`, proxying `/api/`, `/health`, and `/ready` to FastAPI on `8000`).
- **Render (Backend)**: Blueprint in `render.yaml` (`PYTHON_VERSION=3.11.9`, persistent disk mount, `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`).
- **Vercel (Frontend)**: Configured via `vercel.json`, `frontend/vercel.json`, and `frontend/.env.example` (`frontend/dist` with SPA rewrites and security headers).
- **Expo Mobile (Internal Testing)**: Configured via `mobile/eas.json` (`development` and `preview` internal profiles; no public store submission).

---

## Screenshots

- Original design references: `screenshots/dashboard.png`, `screenshots/mirror.png`, `screenshots/recommendations.png`
- Verified application UI screenshots: `screenshots/v2-landing.png`, `screenshots/v2-dashboard.png`, `screenshots/v2-clone.png`, `screenshots/v2-fashion-brands.png`, `screenshots/v2-fashion-tryon.png`, `screenshots/v2-healthcare.png`, `screenshots/v2-assistant.png`, `screenshots/v2-settings.png`
