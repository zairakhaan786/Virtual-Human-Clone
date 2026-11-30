# Security & Privacy Audit Summary — Virtual Human Clone V2

> **Scope & Compliance Notice:** This document summarizes technical controls verified directly in code and tests during V2 release validation. **No formal regulatory certification (HIPAA, GDPR legal counsel sign-off, or SOC 2 audit) has been conducted or is claimed.** External legal/compliance assessment is required prior to handling regulated clinical data in production.

---

## 1. Encryption & Sensitive Media Handling
- **Medical documents (`app/modules/healthcare/storage.py`, `app/services/storage.py`):** Every uploaded medical file is encrypted at rest using Fernet (`cryptography.fernet`) before writing to `UPLOAD_DIR/medical/<user_id>/` or optional S3-compatible object storage (`S3_BUCKET`, encrypted client-side before `put_object`). Database rows store `file_path_encrypted` (base64-obfuscated storage key) and strip `_encrypted` fields from GDPR JSON exports (`app/services/gdpr.py`).
- **Face photos (`app/modules/clone/router.py`):** `POST /api/v1/clone/face-photo` enforces `settings.max_upload_bytes` (`413 Payload Too Large` on oversize), encrypts image bytes at rest via `save_encrypted_blob("faces", user.id, ...)` before disk/S3 persistence, deletes any previous face blob on replacement, and excludes storage paths from `CloneOut`.
- **Production fail-fast (`app/core/encryption.py`):** `validate_production_secrets()` is executed in FastAPI startup lifespan (`app/main.py`) and raises `RuntimeError` when `ENV=production` without a valid `ENCRYPTION_KEY` or while using default/weak `SECRET_KEY` values (`< 32` chars).

## 2. Authentication, Session Revocation & MFA
- **JWT + Refresh Token Rotation (`app/core/security.py`, `app/modules/auth/router.py`):** Short-lived HS256 access tokens carry unique `jti` and unix numeric `iat` claims; refresh tokens are SHA-256 hashed in `refresh_tokens` and rotated single-use on `POST /auth/refresh`.
- **Immediate Access-Token Revocation:**
  - `POST /api/v1/auth/logout` revokes both the DB refresh token and the active access token `jti` (`vhc:revoked_jti:<jti>`) until expiry, returning `401` on immediate reuse.
  - `PATCH /api/v1/auth/me/password` deletes all `refresh_tokens` and records `vhc:revoked_user_before:<user_id>` (`revoke_all_user_access_tokens`), invalidating all previously minted access tokens immediately.
- **TOTP MFA:** `POST /auth/me/mfa/setup` generates base32 secrets and QR codes, `POST /auth/me/mfa/verify` activates MFA only after valid TOTP verification, and `POST /auth/login` returns `401` with `X-MFA-Required: true` when MFA is enabled without `totp_code`.
- **Phone OTP Brute-Force Protection & SMS Safety (`app/modules/auth/router.py`, `app/services/sms.py`):** `POST /auth/otp/verify` checks the latest unconsumed unexpired OTP for the phone number, increments persistent `attempts` in DB on mismatch (`401`), locks further attempts at `OTP_MAX_ATTEMPTS` with `429 Too Many Requests`, and suppresses plaintext OTP console logging whenever `ENV=production` (`send_sms` returns `False` if Twilio is unconfigured).
- **OAuth Providers:** Google (`/auth/google`, `/auth/google/callback`) and Apple (`/auth/apple/callback`) explicitly return `501 Not Implemented` when credentials are absent; exchange flows require external provider credentials.

## 3. User Data Isolation, Privacy Rights & Non-Diagnostic Boundaries
- **User Isolation:** All clone, measurement, fashion, healthcare, knowledge, timeline, and assistant queries filter strictly by authenticated `user.id` (`404` on cross-user record/file access). Per-user Chroma collections (`user_<uuid_underscored>`) isolate vector search (`test_ai` + live ChromaDB verified cross-user non-leakage).
- **GDPR Data Portability (`GET /api/v1/auth/export`):** Exports profile (excluding `hashed_password` and `mfa_secret`), clone, measurements, knowledge items, fashion data, wardrobe, timeline, and medical metadata (excluding encrypted file blobs).
- **GDPR Erasure (`DELETE /api/v1/auth/me`):** Removes encrypted blobs in both `medical` and `faces` namespaces, deletes the user's Chroma vector collection (`delete_user_index`), clears `vhc:<user_id>:*` cache keys, revokes user tokens, deletes all dependent database tables (`erase_user_content`), and deletes the `users` row.
- **Consent Management:** `POST /auth/register` enforces explicit `consent_given=true`; `GET/PATCH /auth/me/consent` allows reading and updating consent with audit logging.
- **Medical AI Guardrails (`app/modules/healthcare/service.py`):** Extracted reports attach `AI_CLINICAL_DISCLAIMER` stating clearly that AI summaries are informational aids and not medical diagnoses.

## 4. Transport, HTTP Headers & Logging Hygiene
- **HTTP Security Middleware (`app/main.py`):** Sets `X-Request-ID`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=()`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains` when `ENV=production`.
- **Readiness & Error Tracking:** `GET /ready` probes Postgres (`SELECT 1`), Redis (`PING`), and ChromaDB (`heartbeat`). Optional `SENTRY_DSN` initializes `sentry-sdk` (`send_default_pii=False`) without capturing sensitive PII payloads.
- **API Key Hygiene:** Upstream LLM failures fall back gracefully without surfacing API keys or raw stack traces to clients (verified in automated tests).

## 5. Remaining Operational Controls for Public Production Launch
1. Terminate HTTPS via managed reverse proxy / platform edge (Render / Cloudflare / Vercel) and enforce strict `ALLOWED_ORIGINS` (disable wildcard origins).
2. Provision managed PostgreSQL automated daily encrypted snapshots + PITR backups, managed Redis, persistent ChromaDB volume, and private encrypted S3/R2 bucket (`S3_BUCKET`).
3. Configure external credentials in secret manager (`OPENAI_API_KEY`, `GOOGLE_CLIENT_ID/SECRET`, `APPLE_*`, `TWILIO_*`, `SENTRY_DSN`).
4. Run periodic secret rotation procedures for `SECRET_KEY` and `ENCRYPTION_KEY` and schedule independent third-party penetration testing and formal regulatory review if storing clinical patient health data.
