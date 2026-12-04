# VHC HEALTH — Your Body. Your Digital Twin.

> **Status of this document:** Product vision. It describes where Virtual Human Clone
> is going. It is **not** a list of shipped features. For what exists in the code today,
> see [`CAPABILITY_ASSESSMENT.md`](./CAPABILITY_ASSESSMENT.md).

---

## 1. The vision in one paragraph

Virtual Human Clone (VHC) is an **AI-powered human digital twin platform**. Every person
should eventually have an intelligent, continuously updated digital representation of
their own body — external shape and measurements, skeleton, muscles, organs and nervous
system — that is linked to their real medical records, imaging, devices and history, and
that they can explore in 3D, understand with AI help, track over time, and share securely
with their doctors.

VHC is **not** a report-storage website, a hospital management system, or a chatbot. The
**digital human is the central experience**; records, AI and analytics hang off it.

## 2. Product architecture (brand hierarchy)

```text
Virtual Human Clone            ← parent platform (one person → one digital clone)
├── VHC Fashion                ← shipped: measurements, sizing, styling, try-on, budget
└── VHC HEALTH                 ← "Your Body. Your Digital Twin."
    ├── Patient experience     ← personal health twin, records, 3D anatomy, sharing
    ├── Clinician / hospital   ← authorised patient twins, imaging, annotation, notes
    ├── Medical AI layer       ← extraction, explanation, retrieval — never diagnosis
    ├── 3D anatomy engine      ← layered body systems mapped to the person
    ├── Secure medical data    ← encryption, consent, audit, access grants
    └── Hardware integration   ← VHC Health Scanner, wearables, clinical imaging feeds
```

Both verticals share one **clone core**: identity, body measurements, timeline, encrypted
storage, consent and the assistant. That is already how the codebase is structured
(`backend/app/modules/<vertical>/`).

## 3. Example journey — Zara Khan

1. Zara signs in and sees **her** digital human, built from her stored height, weight and
   20+ body measurements (or a camera scan).
2. She toggles layers: **skin → muscles → skeleton → organs → nervous system**.
3. She uploads a leg X-ray after an accident. The record is encrypted, its text and
   metadata are extracted, and the **tibia** region is linked to the record.
4. Her orthopaedic surgeon, to whom she has granted time-limited access, reviews the
   image and **confirms** a fracture finding. Only then is the bone highlighted as a
   *confirmed* finding on her skeleton; before that it is shown as *"record linked to this
   region"*.
5. Over the following weeks, follow-up X-rays appear on a timeline; she can compare
   previous and current images side by side.
6. She asks the assistant, *"What did my last report say about healing?"* — the answer
   quotes her own records, cites the source document, and separates extracted text from
   AI explanation.
7. A separate liver function panel shows ALT/AST trends attached to the liver in the
   organ layer, with reference ranges and the advice to discuss results with a clinician.

## 4. Patient experience (target)

- Create and manage a personal digital human.
- Upload reports, X-ray, MRI, CT, ultrasound and laboratory results.
- See each record attached to the relevant body region and body system.
- Explore anatomy in interactive 3D, by layer and by system.
- Medical history timeline; compare previous vs current records and images.
- Plain-language explanations of terminology (AI-assisted, clearly labelled).
- Share selected records and digital-human views with chosen clinicians.
- Full control over who can see what, for how long, with an access log.

## 5. Clinician & hospital experience (target)

- Manage patient digital-human profiles **with patient authorisation**.
- View medical imaging (including DICOM) and the patient's 3D anatomy.
- Annotate affected regions; record clinical findings with author + timestamp.
- Track recovery; compare scans across time.
- Clinical notes and treatment updates.
- Secure sharing between authorised professionals.
- Later: integration with EHR (HL7 FHIR), PACS and DICOMweb infrastructure.

## 6. Medical intelligence — the truth hierarchy

Every medical statement shown by VHC must carry one of these provenance levels. This is
the single most important design rule of VHC Health.

| Level | Meaning | Who can create it | Visual treatment |
|---|---|---|---|
| **Extracted** | Text or values literally present in an uploaded document (e.g. "ALT 62 U/L") | Deterministic parser | Neutral, shows source document |
| **AI explanation** | Plain-language explanation of extracted content | LLM / templates | Labelled "AI explanation — not a diagnosis" |
| **Suspected / flagged** | Out-of-range value or region mentioned in a report, awaiting review | Parser rules, validated models (future) | Amber outline, "needs clinician review" |
| **Confirmed clinical finding** | Finding entered or confirmed by an authorised clinician | Clinician role only | Solid highlight, clinician name + date |

The AI **never** creates a confirmed finding, never invents fractures, lesions or
diagnoses, and never replaces a doctor. Image-based detection (e.g. fracture detection)
may only surface as *suspected* and only from models that have been clinically validated
for that purpose.

## 7. Human-level digital representation — honest scope

| Ambition | Realistic with ordinary records? | Notes |
|---|---|---|
| Body shape and measurements personalised to the user | **Yes** | Already partly implemented (parametric avatar). |
| Generic, high-quality anatomical atlas (bones, muscles, organs, brain, nerves) scaled to the user | **Yes** | Uses licensed atlas models (e.g. Z-Anatomy / BodyParts3D, CC-BY-SA) scaled by measurements. It is *representative*, not the patient's true internal anatomy. |
| Patient-specific organ / bone geometry | **Partly** | Requires segmentation of the patient's own CT/MRI series; feasible with validated tools (e.g. TotalSegmentator) and clinician QA. |
| Physiological simulation (heart rhythm, perfusion, gait) | **Research** | Needs validated biophysical models and calibrated data. |
| Neuron-level brain / connectome reconstruction, live brain activity | **Research only** | Not achievable from standard medical reports or clinical MRI. VHC will **not** claim it. |

## 8. VHC Health Scanner — hardware vision

A physical capture station and device ecosystem that synchronises **supported** physical
measurements with the digital human:

- 3D body scanning with depth / time-of-flight cameras.
- Body measurement sensors (height, weight, body composition via validated scales).
- Posture and movement tracking (pose estimation, gait).
- Connected wearables (heart rate, SpO₂, activity, sleep) via HealthKit / Health Connect.
- Interfaces to hospital-grade imaging equipment through PACS/DICOM — the scanner does
  **not** itself perform clinical imaging.

**Hard boundary:** consumer body scanning measures external shape and movement only. It
must never claim to detect internal injuries or disease. Any medical-grade capability
would require regulatory clearance (e.g. CDSCO in India, FDA, CE-MDR) before release.

## 9. Visual identity — official, unchanged

**Futuristic anime-inspired robotic grey and blue.** VHC Health inherits the existing
theme rather than introducing a new one. Current design tokens
(`frontend/tailwind.config.js`):

| Role | Token | Value |
|---|---|---|
| Deep robotic black | `void` | `#090c10` |
| Dark graphite | `abyss` / `panel` | `#11161d` / `#161c24` |
| Metallic silver-grey edges | `edge` | `#2c3645` |
| Electric blue | `neon.violet` (re-mapped to blue) | `#3b82f6` |
| Holographic blue | `neon.cyan` / `neon.pink` | `#38bdf8` / `#60a5fa` |
| Status | `neon.amber` / `neon.green` | `#fbbf24` / `#34d399` |

Guidance for VHC Health screens: realistic anatomical models rendered with subtle blue
rim-lighting and holographic scan lines on a graphite background; clinical status colours
(amber = needs review, green = normal) used sparingly; no cartoon styling; the feel of an
advanced medical operating system rather than a hospital admin portal.

## 10. Non-negotiable principles

1. **Patient owns the twin.** Access is granted, scoped, time-limited and revocable.
2. **Provenance on every medical fact** (Section 6).
3. **No invented findings.** Missing data is shown as missing.
4. **Consumer ≠ clinical.** Body scans and wearables are labelled as consumer-grade.
5. **Privacy by design.** Encryption at rest and in transit, audit logs, minimal data.
6. **No compliance claims without assessment.** VHC is engineered to support HIPAA /
   GDPR / India DPDP Act requirements, but is not certified against any of them.
7. **Preserve what works.** VHC Health grows on the existing clone core; Phase 1 features
   (fashion, scan, assistant, healthcare vault) stay intact.
