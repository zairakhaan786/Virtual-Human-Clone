"""Healthcare service: AI report explanation with extractive fallback,
key-value extraction, body-location mapping."""
import base64
import logging
import uuid
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.healthcare import MedicalRecord
from app.services.ai import ai_enabled, complete_llm, explain_image

logger = logging.getLogger(__name__)

RECORD_TYPE_PROMPTS = {
    "mri": "This is an MRI report or image.",
    "ct_scan": "This is a CT scan report or image.",
    "xray": "This is an X-ray report or image.",
    "blood_report": "This is a blood test / lab report.",
    "lab_report": "This is a laboratory report.",
}


def _text_from_content(content: bytes, mime_type: str) -> str:
    """Best-effort text extraction for PDFs; images are handled via vision.
    If pypdf cannot parse the file, falls back to a raw text decode so
    deterministic lab-value extraction still works on text-like content."""
    if mime_type == "application/pdf":
        try:
            import io

            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(content))
            text = "\n".join(page.extract_text() or "" for page in reader.pages[:10])
            if text.strip():
                return text
        except Exception as e:
            logger.debug("PDF extraction failed: %s", e)
        # fallback: treat as plain text when it looks textual
        try:
            decoded = content.decode("utf-8")
            printable_ratio = sum(ch.isprintable() or ch in "\n\r\t"
                                  for ch in decoded[:2000]) / max(len(decoded[:2000]), 1)
            return decoded if printable_ratio > 0.8 else ""
        except UnicodeDecodeError:
            return ""
    return ""


def extract_key_values(text: str) -> dict:
    """Deterministic regex extraction of common lab values."""
    import re

    patterns = {
        "hemoglobin": r"(?:haemoglobin|hemoglobin|hb)[^\d]{0,20}([\d.]+)",
        "wbc": r"(?:wbc|white blood cell(?: count)?)[^\d]{0,20}([\d.]+)",
        "platelets": r"platelet[^\d]{0,20}([\d.]+)",
        "glucose": r"(?:glucose|blood sugar)[^\d]{0,20}([\d.]+)",
        "hba1c": r"(?:hba1c|hba 1c|a1c)[^\d]{0,20}([\d.]+)",
        "cholesterol_total": r"(?:total cholesterol|cholesterol total)[^\d]{0,20}([\d.]+)",
        "ldl": r"\bldl\b[^\d]{0,20}([\d.]+)",
        "hdl": r"\bhdl\b[^\d]{0,20}([\d.]+)",
        "creatinine": r"creatinine[^\d]{0,20}([\d.]+)",
        "vitamin_d": r"vitamin d[^\d]{0,20}([\d.]+)",
        "tsh": r"\btsh\b[^\d]{0,20}([\d.]+)",
    }
    found = {}
    lowered = text.lower()
    for key, pat in patterns.items():
        match = re.search(pat, lowered)
        if match:
            try:
                found[key] = float(match.group(1))
            except ValueError:
                pass
    return found


# Common reference ranges (adult, indicative only)
REFERENCE_RANGES = {
    "hemoglobin": (13.0, 17.0), "glucose": (70, 100), "hba1c": (4.0, 5.6),
    "cholesterol_total": (0, 200), "ldl": (0, 100), "hdl": (40, 90),
    "creatinine": (0.6, 1.3), "tsh": (0.4, 4.0), "vitamin_d": (30, 100),
}

BODY_LOCATION_KEYWORDS = {
    "knee": "knees", "knees": "knees",
    "shoulder": "shoulders", "shoulders": "shoulders",
    "spine": "spine", "back": "spine", "lumbar": "spine", "cervical": "spine",
    "hip": "hips", "hips": "hips",
    "ankle": "ankles", "ankles": "ankles",
    "foot": "feet", "feet": "feet",
    "hand": "hands", "hands": "hands",
    "wrist": "wrists", "wrists": "wrists",
    "elbow": "elbows", "elbows": "elbows",
    "chest": "chest", "thorax": "chest",
    "heart": "heart", "cardiac": "heart",
    "lung": "lungs", "lungs": "lungs", "pulmonary": "lungs",
    "brain": "brain", "head": "brain", "cranial": "brain",
    "liver": "liver", "hepatic": "liver",
    "kidney": "kidneys", "kidneys": "kidneys", "renal": "kidneys",
    "rib": "ribs", "ribs": "ribs",
}

AI_CLINICAL_DISCLAIMER = (
    "AI-generated educational summary only — not a medical diagnosis. "
    "Always consult a licensed clinician for verified clinical findings."
)


def map_body_locations(text: str) -> list[str]:
    lowered = text.lower()
    return sorted({loc for kw, loc in BODY_LOCATION_KEYWORDS.items()
                   if loc and kw in lowered})


def extract_image_metrics(content: bytes, mime_type: str) -> dict | None:
    """Extract safe technical imaging metadata (dimensions, contrast) for medical images.
    Never invents clinical diagnoses or findings."""
    if not mime_type.startswith("image/"):
        return None
    try:
        import io

        import numpy as np
        from PIL import Image

        img = Image.open(io.BytesIO(content))
        width, height = img.size
        mode = img.mode
        gray = np.asarray(img.convert("L"), dtype=np.float32)
        mean_val = round(float(np.mean(gray)), 1)
        std_val = round(float(np.std(gray)), 1)
        rgb = img.convert("RGB")
        arr = np.asarray(rgb, dtype=np.int16)
        channel_spread = float(np.mean(np.ptp(arr, axis=2)))
        return {
            "width_px": width,
            "height_px": height,
            "color_mode": mode,
            "mean_intensity": mean_val,
            "contrast_std": std_val,
            "is_grayscale_scan": channel_spread < 4.0,
        }
    except Exception as e:
        logger.debug("Image metrics extraction skipped: %s", e)
        return None


async def generate_summary(record: MedicalRecord, content: bytes | None,
                           db: AsyncSession) -> MedicalRecord:
    """Produce ai_summary + extracted_data. AI when available, deterministic
    fallback otherwise. Runs as a background job after upload."""
    extracted: dict = {}
    summary = ""

    if content is not None:
        text = _text_from_content(content, record.mime_type)
        if not text and content[:6] != b"\x89PNGI" and len(content) < 8_000_000:
            try:
                # vision path for image reports
                b64 = base64.b64encode(content).decode()
                prompt_ctx = (
                    f"{RECORD_TYPE_PROMPTS.get(record.record_type, 'This is a medical document')} "
                    "Explain the findings in simple language a patient can understand. "
                    "List any abnormalities, mention which body parts are affected, "
                    "and suggest what to discuss with a doctor. Add a disclaimer that "
                    "this is not medical advice."
                )
                summary = await explain_image(
                    "You are a careful medical report explainer. Never diagnose definitively; "
                    "always advise consulting a doctor.", b64, prompt_ctx)
                record.body_locations = map_body_locations(summary)
            except Exception as e:
                logger.warning("Vision summary failed: %s", e)

    if not summary and ai_enabled() and content is not None:
        text = _text_from_content(content, record.mime_type)
        if text:
            summary = await complete_llm(
                "Explain this medical report in simple language. List abnormal values, "
                "affected body areas, and questions to ask a doctor. Not medical advice.",
                text[:12000],
            )

    # deterministic layer always runs on whatever text + metadata we have
    meta_text = f"{record.title or ''} {record.description or ''}".lower()
    if content is not None:
        raw_text = (_text_from_content(content, record.mime_type) or "").lower()
        combined_text = f"{meta_text} {raw_text}".strip()
        kv = extract_key_values(raw_text)
        if kv:
            flags = {}
            for k, v in kv.items():
                rng = REFERENCE_RANGES.get(k)
                if rng:
                    flags[k] = ("high" if v > rng[1] else "low" if v < rng[0] else "normal")
            extracted.update({"values": kv, "flags": flags})
        img_metrics = extract_image_metrics(content, record.mime_type)
        if img_metrics:
            extracted["image_metrics"] = img_metrics
        record.body_locations = record.body_locations or map_body_locations(combined_text)
    else:
        record.body_locations = record.body_locations or map_body_locations(meta_text)

    if not summary and extracted.get("values"):
        vals = extracted["values"]
        flg = extracted["flags"]
        lines = [f"{k.replace('_', ' ').title()}: {v} - {flg.get(k, 'range unknown')}"
                 for k, v in vals.items()]
        summary = ("Key values from your report:\n- " + "\n- ".join(lines)
                   + "\n\nCompare these with reference ranges and discuss "
                     "abnormal values with your doctor.")
    elif not summary and extracted.get("image_metrics"):
        im = extracted["image_metrics"]
        summary = (
            f"Medical image stored securely ({im['width_px']}×{im['height_px']} px, "
            f"{'grayscale diagnostic format' if im['is_grayscale_scan'] else im['color_mode']}). "
            "No automated clinical diagnosis is performed offline; inspect brightness/contrast in the "
            "viewer or configure OPENAI_API_KEY for plain-language explanations."
        )

    extracted["ai_disclaimer"] = AI_CLINICAL_DISCLAIMER
    base_summary = summary or (
        "Automated explanation unavailable for this file type. The file is securely "
        "stored; you can view it anytime or consult your doctor for interpretation."
    )
    if AI_CLINICAL_DISCLAIMER not in base_summary and "not medical advice" not in base_summary.lower():
        base_summary = f"{base_summary}\n\nNote: {AI_CLINICAL_DISCLAIMER}"

    record.ai_summary = base_summary
    record.extracted_data = extracted
    record.ai_summary_generated_at = datetime.utcnow()

    db.add(record)
    await db.commit()
    return record


def summarize_trend(records: list[MedicalRecord], metric: str) -> list[dict]:
    """Track one lab value across records over time."""
    points = []
    for rec in sorted(records, key=lambda r: r.created_at):
        data = rec.extracted_data or {}
        values = data.get("values", {})
        if metric in values:
            points.append({
                "date": str(rec.report_date or rec.created_at),
                "value": values[metric],
                "flag": data.get("flags", {}).get(metric),
                "record_id": str(rec.id),
            })
    return points


def new_record(user_id: uuid.UUID) -> MedicalRecord:
    return MedicalRecord(user_id=user_id)
