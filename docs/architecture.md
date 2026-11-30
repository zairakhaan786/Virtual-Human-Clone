# Architecture

## Data flow (one person -> one clone)

```
            ┌──────────────┐
  browser ──▶ Vite React SPA │──axios/SSE──▶ FastAPI (/api/v1)
            └──────────────┘                     │
                                     ┌───────────┼─────────────┬────────────┐
                                     ▼           ▼             ▼            ▼
                                PostgreSQL /   Redis        ChromaDB    Encrypted
                                 SQLite dev   (cache,       (per-user   file store
                               (source of     rate-limit)   RAG index)  (Fernet)
                                truth)
```

## Modules (`backend/app/modules/`)

| Module | Responsibility |
|---|---|
| `auth` | Registration/login (email, Google, Apple, OTP), JWT + rotating refresh tokens, TOTP MFA, sessions, RBAC, GDPR export & erasure |
| `clone` | Digital twin: profile CRUD, derived metrics (BMI, body type, completeness), immutable `BodyMeasurement` snapshots, size engine, encrypted face photo |
| `scan` | Camera body scanning (`engine.py` deterministic math + optional `mediapipe_client.py`) |
| `fashion` | Style preferences, wardrobe, weather-aware outfits, `fashion_rules.json` matching, multi-brand comparison, ML affordability ensemble, retail analytics, virtual try-on |
| `healthcare` | Encrypted uploads, AI/plain-language report explanation with deterministic lab-value fallback, technical image metrics, clinical disclaimer enforcement, trend endpoints |
| `knowledge` | Generic CRUD factory over six personal-knowledge models + cached weekly trend summary |
| `assistant` | SSE chat; structured context injection (clone + fashion + knowledge + medical) + Chroma retrieval + `training_intents.json` offline fallback |
| `timeline` | `record_event()` called by every mutating module; field-level diffs |
| `dashboard` | Single aggregation endpoint powering the overview UI |

## Cross-cutting services (`backend/app/services/`)

- **`currency.py`** — INR-base multi-currency conversion (`INR`, `USD`, `EUR`, `GBP`, `CAD`) using cached live `open.er-api.com` rates with deterministic fallback.
- **`rag_index.py`** — rebuilds a per-user Chroma collection from clone + knowledge + healthcare data after mutations.
- **`ai.py`** — unified OpenAI wrapper with deterministic/intent-aware offline fallbacks.
- **`cache.py`** — Redis when reachable, in-memory TTL store otherwise.
- **`sms.py`** — OTP delivery abstraction (`console` or `twilio` with `ImportError` fallback).
- **`gdpr.py`** — full account export (with `hashed_password` & `mfa_secret` stripped) and GDPR Article 17 erasure.
