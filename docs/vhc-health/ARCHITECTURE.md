# VHC Health — Target Technical Architecture

> **Status:** Proposed design. Nothing in this document is implemented unless it is marked
> *(exists)*. It extends the current architecture in [`../architecture.md`](../architecture.md)
> rather than replacing it.

## 1. Design decisions

| Decision | Choice | Why |
|---|---|---|
| Keep the stack | FastAPI + SQLAlchemy 2 + Alembic, PostgreSQL, Redis, ChromaDB, React 18 + Vite + TypeScript + Three.js / R3F, Expo mobile | All of it already works and is tested (64 backend tests, strict TS build). No rewrite is justified. |
| New vertical as modules | `backend/app/modules/health_twin/`, `.../clinical/`, `.../sharing/`, `.../imaging/`, `.../devices/` | Matches the existing `modules/<vertical>` pattern. `healthcare/` (the vault) stays and is reused. |
| One anatomy ontology | Stable structure IDs mapped to FMA / SNOMED CT body-structure codes | Lets records, findings, meshes, the assistant and future FHIR exports refer to the *same* "left tibia". |
| Provenance as data, not text | Every finding row stores `level` = extracted / ai_explanation / suspected / confirmed | Enforces the safety rule in the database and the UI, not just in prompts. |
| Imaging separate from documents | Dedicated `imaging` module for DICOM studies/series | DICOM needs metadata parsing, de-identification and series-level viewing that PDFs don't. |

## 2. System overview

```mermaid
flowchart LR
  subgraph Clients
    PW["Patient web app"]
    CW["Clinician portal"]
    MB["Mobile app (Expo)"]
    HW["VHC Health Scanner / wearables"]
  end

  subgraph API["FastAPI /api/v1"]
    AUTH["auth + RBAC (exists)"]
    CLONE["clone + scan (exists)"]
    VAULT["healthcare vault (exists)"]
    TWIN["health_twin: anatomy map + findings"]
    CLIN["clinical: annotations, notes"]
    SHARE["sharing: grants, scopes, access log"]
    IMG["imaging: DICOM studies, series"]
    DEV["devices: observations ingest"]
    ASSIST["assistant RAG (exists)"]
  end

  subgraph Data
    PG[("PostgreSQL")]
    OBJ[("Encrypted object store")]
    VEC[("ChromaDB per-user index")]
    RDS[("Redis")]
  end

  subgraph External
    LLM["LLM provider (optional)"]
    PACS["PACS / DICOMweb"]
    FHIR["EHR via HL7 FHIR"]
  end

  PW & CW & MB --> AUTH
  HW --> DEV
  AUTH --> CLONE & VAULT & TWIN & CLIN & SHARE & IMG & ASSIST
  VAULT & IMG --> OBJ
  CLONE & VAULT & TWIN & CLIN & SHARE & IMG & DEV --> PG
  ASSIST --> VEC
  ASSIST --> LLM
  IMG <--> PACS
  TWIN <--> FHIR
  AUTH --> RDS
```

## 3. How the pieces connect

### 3.1 Patient data → digital human
1. **Body shape** comes from `Clone` measurements *(exists)* — manual, camera scan,
   or later the VHC Health Scanner (`source = scanner`).
2. The **anatomy engine** loads a generic atlas and scales it to the person's height and
   segment lengths (shoulder width, torso, arm, leg). It is labelled *representative
   anatomy* in the UI.
3. **Records** are linked to anatomical structure IDs. Today's coarse `body_locations`
   keys *(exist)* are migrated into a `record_structure_links` table.
4. **Findings** attach to a structure with a provenance level; the 3D view renders them
   according to the truth hierarchy (`VISION.md` §6).

### 3.2 Medical imaging pipeline
```mermaid
flowchart TD
  U["Upload or PACS pull"] --> V["Validate type and size (exists)"]
  V --> E["Encrypt and store (exists)"]
  V --> P["Parse DICOM tags (pydicom)"]
  P --> D["De-identify copy for AI and analytics"]
  P --> S["Study / Series / Instance rows"]
  S --> VW["2D viewer: window/level, scroll, compare"]
  D --> M{"Validated model available?"}
  M -- "no" --> X["No image findings; show report text only"]
  M -- "yes" --> F["Create SUSPECTED finding"]
  F --> R["Clinician review"]
  R -- "confirm" --> C["CONFIRMED finding on 3D structure"]
  R -- "reject" --> RJ["Finding rejected and kept in audit trail"]
```

Patient-specific geometry (optional, later): segment a CT/MRI series into organ/bone
meshes with a validated tool, export glTF, require clinician QA before it replaces the
atlas mesh for that structure.

### 3.3 Medical AI layer
| Function | Input | Output level | Exists? |
|---|---|---|---|
| Lab value extraction + reference flags | Report text | Extracted / Suspected (out of range) | Yes |
| Region keyword mapping | Report text | Link only, no finding | Yes (coarse) |
| Plain-language explanation | Extracted content | AI explanation + disclaimer | Yes |
| Terminology glossary | Medical terms in the record | AI explanation | No |
| Record comparison summary | Two records of the same type | AI explanation with citations | No |
| Image finding detection | De-identified image, validated model | Suspected only | No |
| Assistant answers | Per-user RAG over twin, records, findings | Cites sources and levels | Yes (without levels) |

Rules: the AI sees only the requesting user's data (or a patient's data under an active
grant); every answer cites source records; if data is missing, it says so.

### 3.4 Hardware integration
- Devices authenticate with **device tokens** bound to one user (OAuth device flow).
- Payloads land in `device_observations` (FHIR `Observation`-shaped: code, value, unit,
  time, device, quality).
- The scanner pushes **external** measurements into `BodyMeasurement` with
  `source = scanner` and per-measurement confidence — never internal findings.
- Wearables arrive via the mobile app (HealthKit / Health Connect).

## 4. Proposed data model additions

```mermaid
erDiagram
  USER ||--|| CLONE : owns
  USER ||--o{ MEDICAL_RECORD : owns
  MEDICAL_RECORD ||--o{ RECORD_STRUCTURE_LINK : "linked to"
  ANATOMY_STRUCTURE ||--o{ RECORD_STRUCTURE_LINK : ""
  ANATOMY_STRUCTURE ||--o{ FINDING : "located at"
  USER ||--o{ FINDING : "patient"
  MEDICAL_RECORD ||--o{ FINDING : "source"
  FINDING ||--o{ ANNOTATION : has
  USER ||--o{ ACCESS_GRANT : "grants"
  ACCESS_GRANT ||--o{ ACCESS_LOG : "used in"
  ORGANIZATION ||--o{ ORG_MEMBERSHIP : has
  USER ||--o{ ORG_MEMBERSHIP : "clinician"
  USER ||--o{ IMAGING_STUDY : owns
  IMAGING_STUDY ||--o{ IMAGING_SERIES : contains
  USER ||--o{ DEVICE : registers
  DEVICE ||--o{ DEVICE_OBSERVATION : produces
```

| Entity | Key fields |
|---|---|
| `anatomy_structures` | `id` (stable slug, e.g. `bone.tibia.left`), `system` (skeletal, muscular, cardiovascular, respiratory, digestive, urinary, nervous…), `fma_id`, `snomed_code`, `mesh_ref`, `parent_id` |
| `record_structure_links` | `record_id`, `structure_id`, `method` (keyword / clinician / model), `confidence` |
| `findings` | `patient_id`, `structure_id`, `source_record_id`, `level` (extracted / ai_explanation / suspected / confirmed / rejected), `description`, `created_by`, `confirmed_by`, `confirmed_at`, `model_version` |
| `annotations` | `finding_id` or `study_id`, `author_id`, geometry (2D ROI or 3D point), `note` |
| `access_grants` | `patient_id`, `grantee_user_id` or `organization_id`, `scopes` (records:read, imaging:read, twin:read, findings:write, notes:write), `record_filter`, `expires_at`, `revoked_at` |
| `access_logs` | `grant_id`, `actor_id`, `action`, `resource`, `at`, `ip` (append-only) |
| `organizations` / `org_memberships` | hospital or clinic; clinician role and verified licence metadata |
| `imaging_studies` / `imaging_series` | DICOM UIDs, modality, body part, study date, encrypted object refs, de-identified copy ref |
| `devices` / `device_observations` | device type, owner, token hash; FHIR-style observation rows |

All changes ship as additive, reversible Alembic migrations; no existing table is
dropped or rewritten.

## 5. Access control model

- **Patient** — full control of own twin; creates and revokes grants.
- **Clinician** (`healthcare_provider`, role exists) — can act on a patient **only through
  an active grant** whose scopes cover the action. Only clinicians can create
  `confirmed` findings.
- **Organisation admin** — manages memberships; cannot read patient data without a grant.
- **Platform admin** — operations only; no clinical data access by default (break-glass
  procedure audited separately).

Enforced in one FastAPI dependency (`require_patient_access(patient_id, scope)`) that
checks ownership or a valid grant and writes an `access_logs` row on every access.

## 6. 3D anatomy engine (frontend)

- **Assets:** Z-Anatomy / BodyParts3D derived meshes (CC-BY-SA; attribution required),
  decimated, Draco-compressed glTF, one file per body system, lazy-loaded.
- **Rendering:** existing R3F `Canvas`; layer toggles (skin, muscles, skeleton, organs,
  nervous); picking by structure ID; search; isolate/ghost others.
- **Personalisation:** non-uniform scaling from clone measurements; patient-specific
  meshes replace atlas meshes only after clinician QA.
- **Overlays:** colour/outline by provenance level; click a structure → linked records,
  findings, timeline.
- **Theme:** graphite background, metallic silver tissue shading, electric/holographic
  blue rim light and scan lines — consistent with current tokens.
- **Performance:** keep the base avatar for Phase 1 pages; load anatomy chunks only on
  VHC Health routes.

## 7. Security & privacy architecture

| Layer | Today *(exists)* | VHC Health addition |
|---|---|---|
| Transport | HTTPS via platform (Render/Vercel/nginx) | HSTS enforced, mTLS for PACS links |
| At rest | Fernet-encrypted files and paths | Per-patient data keys wrapped by a KMS master key |
| Identity | JWT, refresh rotation, MFA | Mandatory MFA for clinicians; licence verification |
| Authorisation | Owner scoping, roles | Grant-based scopes, append-only access log visible to the patient |
| AI | Disclaimers, offline fallback | De-identified inputs; provider data-processing agreement; no training on user data |
| Compliance | GDPR-style export and erasure | DPDP Act / HIPAA / GDPR readiness assessment — **no certification claimed** |

## 8. Standards to adopt

HL7 **FHIR R4** (Patient, Observation, DiagnosticReport, ImagingStudy, BodyStructure,
Consent) · **DICOM** / **DICOMweb** (QIDO-RS, WADO-RS, STOW-RS) · **SNOMED CT** and
**FMA** body-structure codes · **LOINC** for lab tests · **UCUM** units.
