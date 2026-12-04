# VHC Health — Capability Assessment of the Existing Repository

Assessed on branch `feat/virtual-human-clone-v2` (base commit `c31d4d3`) by reading the
source code, not the README. Baseline verification at assessment time:

| Check | Result |
|---|---|
| `backend`: `ruff check app tests` | PASS — all checks passed |
| `backend`: `pytest` (Python 3.11.15) | PASS — 64 passed |
| `frontend`: `tsc -b` | PASS |
| `frontend`: `npm run build` | PASS (bundle-size warning only: `index` ≈ 1.16 MB, `AvatarCanvas` ≈ 0.84 MB) |

Status legend: **Implemented** (present in code and covered by tests or verified UI) ·
**Partial** (foundation exists, the VHC Health capability does not) · **Missing** ·
**Research** (long-term, not achievable with current data/technology in this product).

---

## 1. What already exists and is reusable for VHC Health

| Capability | Status | Where |
|---|---|---|
| Accounts, JWT + rotating refresh tokens, TOTP MFA, sessions, Google/Apple/SMS OTP (when configured) | Implemented | `backend/app/modules/auth/`, `backend/app/core/security.py` |
| Role model with `user` / `healthcare_provider` / `admin` and a `require_roles()` dependency | Partial — roles defined, **no endpoint uses the provider role yet** | `backend/app/models/user.py:29`, `backend/app/core/security.py:130` |
| GDPR-style consent gate, full export, account erasure, audit log | Implemented | `backend/app/services/gdpr.py`, `backend/app/services/audit.py` |
| Fernet encryption of uploaded medical files and encrypted storage paths; optional S3/R2 | Implemented | `backend/app/core/encryption.py`, `backend/app/modules/healthcare/storage.py`, `backend/app/services/storage.py` |
| Medical record types: MRI, CT, X-ray, ultrasound, blood/lab report, prescription, ECG, vaccination | Implemented | `backend/app/models/healthcare.py` |
| Record upload / list / get / download / delete, owner-scoped | Implemented | `backend/app/modules/healthcare/router.py` |
| Deterministic lab-value extraction with high/low/normal flags vs reference ranges; lab trends | Implemented | `backend/app/modules/healthcare/service.py` (`extract_key_values`, `summarize_trend`) |
| Keyword-based body-region mapping (`body_locations`) incl. brain, heart, lungs, liver, kidneys, spine, ribs, joints | Implemented (keyword level, not image analysis) | `service.py: map_body_locations`, `BODY_LOCATION_KEYWORDS` |
| Technical image metrics (dimensions, intensity, contrast, grayscale) — explicitly no diagnosis | Implemented | `service.py: extract_image_metrics` |
| AI summary with mandatory disclaimer; LLM/vision when `OPENAI_API_KEY` set, deterministic fallback otherwise | Implemented | `service.py: generate_summary`, `AI_CLINICAL_DISCLAIMER` |
| 2D anatomical body map (17 regions) highlighting linked records | Implemented | `frontend/src/components/healthcare/BodyMap.tsx` |
| Inline image viewer with brightness / contrast / zoom | Implemented | `frontend/src/pages/HealthcarePage.tsx` |
| Parametric 3D humanoid avatar scaled from measurements (Three.js / R3F) | Implemented — external shape only, primitives, no anatomy | `frontend/src/components/clone/AvatarCanvas.tsx` |
| 20+ body measurements, BMI, body type, immutable measurement snapshots; `source` field allows `manual / scan / lidar / camera_ai` | Implemented | `backend/app/models/clone.py` |
| Camera body scan (MediaPipe pose, multi-frame median, height calibration, confidence) | Implemented | `backend/app/modules/scan/` |
| Personal knowledge: allergies, medications, conditions, goals, nutrition, sleep | Implemented | `backend/app/modules/knowledge/` |
| Versioned timeline with field-level diffs | Implemented | `backend/app/modules/timeline/` |
| RAG assistant: per-user ChromaDB index over clone + knowledge + healthcare, persisted conversations, offline fallback | Implemented | `backend/app/modules/assistant/`, `backend/app/services/rag_index.py` |
| Mobile client (Expo) with healthcare screen and device camera/LiDAR capability detection | Implemented (client) | `mobile/src/screens/HealthcareScreen.tsx`, `mobile/src/utils/capabilities.ts` |
| Grey-and-blue design tokens | Implemented | `frontend/tailwind.config.js` |

**Conclusion:** VHC already has a credible *secure personal health vault* and a
*measurement-driven external avatar*. VHC Health should be built on these, not beside them.

## 2. What is missing for the VHC Health vision

| Capability | Status | Gap |
|---|---|---|
| Layered 3D anatomy (skeleton, muscles, organs, brain, nerves) | Missing | Only a primitive external avatar exists; no anatomical meshes, no layer toggles, no region picking. |
| Records linked to **3D** anatomical structures | Partial | Links exist only as coarse 2D region keys (`body_locations`). Needs a shared anatomical ontology (e.g. FMA / SNOMED CT body-structure codes) and per-structure mesh IDs. |
| Provenance levels (extracted / AI / suspected / confirmed) | Partial | AI disclaimer exists, but there is no data model for findings, their level, or who confirmed them. |
| Clinical findings & annotations | Missing | No `Finding` / `Annotation` entities. |
| Clinician / hospital portal | Missing | Provider role exists but no provider endpoints, patient list, or UI. |
| Patient-controlled sharing (access grants, scopes, expiry, revocation, access log) | Missing | No sharing model. |
| DICOM support | Partial | `application/dicom` / `.dcm` uploads are accepted and encrypted, but **not parsed** (no `pydicom`), no series handling, no DICOM viewer. |
| Scan comparison (previous vs current) | Missing | Single-image viewer only; lab trends exist for numeric values. |
| EHR / FHIR / PACS / DICOMweb integration | Missing | — |
| Validated imaging AI (fracture detection, segmentation) | Missing | Correctly absent today; would need validated models + clinical review workflow. |
| Wearable / IoT ingestion | Missing | No device or observation stream model. |
| VHC Health Scanner hardware | Missing | Hardware concept only. |
| Organisation / hospital tenancy | Missing | Users are individual; no organisation model. |
| Physiological simulation, neural-level modelling | Research | Out of scope for product engineering (see `VISION.md` §7). |

## 3. Observations worth fixing before VHC Health work starts

These were found during the audit. They are **recorded, not changed**, because this task
is limited to assessment and documentation.

1. **Vision prompt wording vs safety rule.** The image-explanation prompt in
   `generate_summary` asks the model to *"List any abnormalities"*. With a general-purpose
   vision model this invites hallucinated findings. It should be reworded to "describe
   only what the attached report text states" and its output stored as level
   *AI explanation*, never as a finding.
2. **PNG signature check.** `content[:6] != b"\x89PNGI"` in `generate_summary` compares
   against a byte string that no real file starts with (the PNG signature is
   `\x89PNG\r\n\x1a\n`), so the guard is a no-op. Behaviour is currently harmless but the
   intent should be clarified.
3. **Avatar docstring** in `AvatarCanvas.tsx` still says "violet/cyan"; the rendered theme
   is grey/blue. Cosmetic.
4. **Bundle size.** Splitting the 3D engine further (lazy anatomy layers) will matter once
   large anatomical meshes are added.
5. **`file_size_bytes` is typed `int` but mapped to `Float`** in `models/healthcare.py`.
   Harmless today; should be `BigInteger` in the next migration.

## 4. Achievable now vs research

| Horizon | Examples |
|---|---|
| **Achievable with current stack (months)** | Layered generic anatomy atlas scaled to the user; region/structure linking of records; findings with provenance; patient sharing; clinician read + annotate; DICOM metadata parsing and 2D DICOM viewing; side-by-side comparison; FHIR export of the patient's own data. |
| **Achievable with partners / validation (quarters)** | Patient-specific segmentation from CT/MRI with clinician QA; validated fracture-detection model surfaced as *suspected*; PACS / DICOMweb connection with a pilot hospital; wearable ingestion; scanner prototype for external measurements. |
| **Research (years, not promised)** | Physiological simulation; personalised biomechanical models; neuron-level or connectome-level brain modelling; real-time brain activity representation. |
