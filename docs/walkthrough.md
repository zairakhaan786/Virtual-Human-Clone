# Project Walkthrough — Virtual Human Clone

## 1. Platform Overview
Virtual Human Clone is built on a **FastAPI + Async SQLAlchemy + React 18 TypeScript** architecture (`backend/` and `frontend/`). Every user has a single unified digital twin (`Clone`) connected to fashion intelligence, encrypted medical records, personal knowledge tracking, and a streaming RAG assistant.

## 2. Core User Flows

1. **Authentication & Security (`/login`, `/register`, `/auth/callback`, `/settings`)**
   - Users register with GDPR consent, receive JWT access + rotating refresh tokens, and can enable TOTP MFA, inspect/revoke active sessions, change passwords, export all personal data (`GET /api/v1/auth/export`, secrets redacted), or erase their account (`DELETE /api/v1/auth/me`).
2. **Dashboard (`/dashboard`)**
   - Aggregates clone completeness, BMI, body type, weight trend charts, wardrobe & size summary, health record status, deterministic insights, and recent timeline activity from `GET /api/v1/dashboard/`.
3. **Digital Clone & Body Scan (`/clone`, `/scan`)**
   - Users manage 20+ body measurements, view measurement history charts, compute top/bottom/shoe sizes (`GET /api/v1/clone/size-recommendation`), upload an optional encrypted face photo (`POST /api/v1/clone/face-photo`), and interact with the Three.js 3D avatar (`AvatarCanvas.tsx`).
   - `/scan` captures front + side MediaPipe PoseLandmarker frames and processes circumference measurements with confidence gating.
4. **Fashion Intelligence (`/fashion`)**
   - **Style Profile & Wardrobe**: Stores color/fabric/brand/budget preferences and personal wardrobe items.
   - **For You**: Weather-aware outfit recommendations matched against `backend/data/fashion_rules.json` with converted pricing.
   - **Brand Compare**: Multi-brand comparison (`Zara`, `H&M`, `Myntra`, `Ajio`, `FabIndia`, `Uniqlo`, `Mango`, `Amazon Fashion`) with clone-specific sizing tips and live multi-currency conversion (`INR`, `USD`, `EUR`, `GBP`, `CAD`).
   - **Budget & Analytics**: Scikit-learn / XGBoost ensemble affordability predictor (`POST /api/v1/fashion/affordability`) and Recharts retail analytics (`GET /api/v1/fashion/analytics`).
   - **Virtual Try-On**: Compares garment size chart measurements against user clone dimensions zone by zone and renders a 3D garment + fit-ring overlay on `AvatarCanvas`.
5. **Healthcare Vault (`/healthcare`)**
   - Encrypts uploaded documents/scans at rest with Fernet, extracts lab values & flags, computes safe technical image metrics (dimensions, contrast, grayscale detection), maps affected regions onto the interactive `BodyMap`, and displays a prominent Clinical Safety Notice separating AI educational summaries from verified clinical diagnoses.
6. **Personal Knowledge & AI Assistant (`/knowledge`, `/assistant`, `/timeline`)**
   - Tracks allergies, medications, conditions, fitness goals, nutrition, and sleep logs; streams personalized RAG replies via SSE (`POST /api/v1/assistant/chat`) with persistent conversation history; versions every mutation in `Timeline`.
