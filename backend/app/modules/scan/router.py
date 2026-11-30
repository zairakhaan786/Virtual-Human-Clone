"""Body scan router: receives multi-frame captures per view, runs MediaPipe
world-landmark extraction + the measurement engine, optionally persists to clone."""
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db
from app.models.timeline import EventCategory
from app.models.user import User
from app.modules.clone.service import apply_update, snapshot_from_clone
from app.modules.scan.engine import analyze_front_side
from app.modules.scan.mediapipe_client import extract_world_landmarks_batch
from app.modules.timeline.service import record_event

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/scan", tags=["scan"])


class ScanFrame(BaseModel):
    """One captured frame - raw landmarks from client-side MediaPipe OR a
    base64 image when processed server-side."""
    landmarks: list[list[float]] | None = Field(
        None, description="MediaPipe world landmarks [[x,y,z,visibility] x 33]")
    image_b64: str | None = None


class ScanRequest(BaseModel):
    front_frames: list[ScanFrame] = Field(min_length=1, max_length=30)
    side_frames: list[ScanFrame] = Field(default_factory=list, max_length=30)
    reported_height_cm: float = Field(gt=50, lt=280)
    gender: str | None = None
    save_to_clone: bool = True


@router.post("/analyze")
async def analyze_scan(payload: ScanRequest, user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    front_lm = await _collect_landmarks(payload.front_frames)
    if not front_lm:
        raise HTTPException(422, "No valid front frames - ensure full body is visible")
    side_lm = await _collect_landmarks(payload.side_frames)

    result = analyze_front_side(front_lm, side_lm,
                                payload.reported_height_cm, payload.gender)
    if not result.measurements_cm:
        reason = (
            result.quality_issues[0]
            if result.quality_issues
            else "Front view not usable - ensure your full upper body is clearly visible"
        )
        raise HTTPException(status_code=422, detail=reason)

    saved = False
    if payload.save_to_clone and result.measurements_cm:
        update_fields = {
            "height_cm": payload.reported_height_cm,
        }
        mapping = {
            "shoulder_width_cm": "shoulder_width_cm",
            "chest_cm": "chest_cm",
            "waist_cm": "waist_cm",
            "hip_cm": "hip_cm",
            "arm_length_cm": "arm_length_cm",
            "leg_length_cm": "leg_length_cm",
            "inseam_cm": "inseam_cm",
        }
        for src, dst in mapping.items():
            if src in result.measurements_cm:
                update_fields[dst] = result.measurements_cm[src]

        # only overwrite fields whose confidence clears the bar
        confident_fields = {
            k: v for k, v in update_fields.items()
            if k == "height_cm" or result.confidence.get(src_of(k), 0) >= 0.5
        }

        clone, changes = await apply_update(db, user.id, confident_fields, source="scan")
        clone.scan_data = {
            "measurements": result.measurements_cm,
            "confidence": result.confidence,
            "overall_confidence": result.overall_confidence,
            "quality_issues": result.quality_issues,
            "front_frames_used": len(front_lm),
            "side_frames_used": len(side_lm),
        }
        await record_event(
            db, user_id=user.id, category=EventCategory.scan,
            title=f"Body scan completed ({result.overall_confidence:.0%} confidence)",
            description=", ".join(f"{k}: {v} cm" for k, v in
                                  result.measurements_cm.items()),
            snapshot=snapshot_from_clone(clone), changes=changes or None,
            related_resource="clone", related_resource_id=clone.id,
        )
        await db.commit()
        saved = True

    return {
        "measurements_cm": result.measurements_cm,
        "confidence": result.confidence,
        "overall_confidence": result.overall_confidence,
        "quality_issues": result.quality_issues,
        "saved_to_clone": saved,
    }


async def _collect_landmarks(frames: list[ScanFrame]) -> list[list]:
    out = []
    for f in frames:
        if f.landmarks and len(f.landmarks) == 33:
            out.append(f.landmarks)
        elif f.image_b64:
            lm = extract_world_landmarks_batch([f.image_b64])
            if lm:
                out.append(lm[0])
    return out


def src_of(clone_field: str) -> str:
    return clone_field  # measurement keys match confidence keys
