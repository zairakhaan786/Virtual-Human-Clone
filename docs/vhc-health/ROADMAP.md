# VHC Health — Realistic Technical Roadmap

> **Status:** Plan. None of the phases below are started. Each phase must keep the
> existing Phase 1 application (fashion, scan, healthcare vault, assistant) working and
> its test suite green. Nothing here authorises a public production launch.

## Guiding order

Safety foundations first (provenance, access control), then the 3D experience, then
clinical workflows, then integrations and hardware. Research tracks run separately and
never block product phases.

```mermaid
flowchart LR
  H0["H0 Hardening"] --> H1["H1 Truth model + 3D anatomy"]
  H1 --> H2["H2 Sharing + clinician portal"]
  H2 --> H3["H3 DICOM imaging + comparison"]
  H3 --> H4["H4 Integrations + devices"]
  H4 --> H5["H5 Validated imaging AI + scanner pilot"]
  R["Research track: patient-specific geometry, simulation, neuro"] -.-> H5
```

## H0 — Hardening the current vault (small)
- Reword the vision prompt so it only explains report content (see
  `CAPABILITY_ASSESSMENT.md` §3).
- Fix the PNG signature check and the `file_size_bytes` column type.
- Add tests asserting that AI summaries never populate findings.
- **Exit:** existing 64 tests + new safety tests pass.

## H1 — Truth model and layered 3D anatomy
- Tables: `anatomy_structures`, `record_structure_links`, `findings` (with `level`).
- Seed ~150 structures across skeletal, muscular, cardiovascular, respiratory,
  digestive, urinary and nervous systems with FMA/SNOMED codes.
- Migrate `body_locations` keys → structure links (non-destructive).
- Frontend `AnatomyViewer` (R3F): layer toggles, picking, search, provenance overlays,
  measurement-based scaling, lazy-loaded glTF per system.
- New "VHC Health" area in the app using existing grey-blue tokens; `BodyMap` stays as
  the lightweight 2D fallback.
- **Exit:** a user can upload a report mentioning "liver", see the liver linked in 3D,
  click it, and see the record — labelled as *linked*, not *diagnosed*.

## H2 — Patient sharing and clinician portal
- `access_grants`, `access_logs`, `organizations`, `org_memberships`.
- `require_patient_access()` dependency on all patient-data routes.
- Clinician portal: patient list (granted only), twin view, records, annotations,
  confirm/reject suspected findings, clinical notes, recovery timeline.
- Patient UI: share dialog (who, what, until when), revoke, access history.
- **Exit:** cross-user access tests prove no data leaks without a grant.

## H3 — DICOM imaging and comparison
- `pydicom` parsing, study/series model, de-identified derivative.
- 2D DICOM viewer (e.g. Cornerstone3D) with window/level and series scrolling.
- Side-by-side and overlay comparison of prior vs current studies and reports.
- **Exit:** a multi-slice CT series uploads, renders and compares with an earlier study.

## H4 — Integrations and devices
- FHIR R4 export/import of the patient's own data (Patient, Observation,
  DiagnosticReport, ImagingStudy, BodyStructure, Consent).
- DICOMweb connector for a pilot PACS (sandbox first).
- Device registry and `device_observations`; HealthKit / Health Connect via mobile app.
- **Exit:** observations from a wearable appear on the timeline with "consumer device"
  labelling.

## H5 — Validated imaging AI and scanner pilot
- Integrate only models with published validation for the specific task (e.g. fracture
  detection on radiographs); outputs are **suspected** and require clinician review.
- Patient-specific segmentation for selected organs with clinician QA.
- VHC Health Scanner prototype: depth-camera body capture → external measurements with
  confidence → `BodyMeasurement(source="scanner")`.
- Regulatory pathway assessment before any clinical claim.

## Research track (no delivery commitment)
- Personalised biomechanics and gait simulation.
- Physiological models (cardiac, respiratory).
- Neural pathway visualisation from atlas tractography; neuron-level or connectome
  modelling is explicitly **out of product scope**.

## Definition of done for every phase
1. Additive, reversible Alembic migration.
2. Backend: `ruff` clean, `pytest` green including new access-control and safety tests.
3. Frontend: `tsc -b` and `npm run build` pass.
4. UI follows grey-and-blue identity; screenshots saved to `Redmi/`.
5. Docs updated (`CAPABILITY_ASSESSMENT.md` statuses moved from Missing → Implemented
   only when verified).
6. No secrets or real patient data committed.
