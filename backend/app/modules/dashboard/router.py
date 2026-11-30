"""Dashboard aggregation endpoint - one call powering the whole overview."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db
from app.models.clone import BodyMeasurement, Clone
from app.models.fashion import FashionPreference, WardrobeItem
from app.models.healthcare import MedicalRecord
from app.models.knowledge import KNOWLEDGE_MODELS
from app.models.timeline import EventCategory, TimelineEvent
from app.models.user import User
from app.modules.clone.service import recommend_sizes

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

@router.get("/")
async def dashboard(days: int = Query(30, le=365),
                    user: User = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)):
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))
             ).scalar_one_or_none()

    measurements = list((await db.execute(
        select(BodyMeasurement)
        .join(Clone, BodyMeasurement.clone_id == Clone.id)
        .where(Clone.user_id == user.id)
        .order_by(desc(BodyMeasurement.recorded_at)).limit(12)
    )).scalars())

    recent_records = list((await db.execute(
        select(MedicalRecord).where(MedicalRecord.user_id == user.id)
        .order_by(desc(MedicalRecord.created_at)).limit(5)
    )).scalars())

    events = list((await db.execute(
        select(TimelineEvent).where(TimelineEvent.user_id == user.id,
                                    TimelineEvent.category != EventCategory.system.value)
        .order_by(desc(TimelineEvent.created_at)).limit(8)
    )).scalars())

    knowledge_counts = {}
    for slug, model in KNOWLEDGE_MODELS.items():
        knowledge_counts[slug] = (await db.execute(
            select(func.count()).select_from(model).where(model.user_id == user.id)
        )).scalar() or 0

    wardrobe_count = (await db.execute(
        select(func.count()).select_from(WardrobeItem)
        .where(WardrobeItem.user_id == user.id))).scalar() or 0
    prefs = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user.id))
    ).scalar_one_or_none()

    size_rec = recommend_sizes(clone) if clone else None

    # weight trend from measurement history
    weight_points = [
        {"date": str(m.recorded_at), "weight_kg": m.weight_kg}
        for m in reversed(measurements) if m.weight_kg
    ]

    return {
        "clone": {
            "display_name": clone.display_name if clone else None,
            "completeness": clone.profile_completeness if clone else 0,
            "version": clone.version if clone else 0,
            "bmi": clone.bmi if clone else None,
            "body_type": clone.body_type if clone else "unknown",
            "height_cm": clone.height_cm if clone else None,
            "weight_kg": clone.weight_kg if clone else None,
        } if clone else None,
        "health": {
            "active_medications": knowledge_counts.get("medications", 0),
            "allergies": knowledge_counts.get("allergies", 0),
            "conditions": knowledge_counts.get("conditions", 0),
            "medical_records": len(recent_records),
            "recent_records": [
                {"id": str(r.id), "title": r.title, "type": r.record_type,
                 "has_summary": bool(r.ai_summary), "created_at": str(r.created_at)}
                for r in recent_records
            ],
        },
        "fashion": {
            "wardrobe_items": wardrobe_count,
            "brands_saved": len(prefs.brands or []) if prefs else 0,
            "size_recommendation": size_rec,
            "style_vibes": prefs.style_vibes if prefs else [],
        },
        "knowledge_counts": knowledge_counts,
        "measurements_history": [
            {"id": str(m.id), "recorded_at": str(m.recorded_at),
             **{k: getattr(m, k) for k in
                ("height_cm", "weight_kg", "chest_cm", "waist_cm", "hip_cm")},
             "source": m.source}
            for m in reversed(measurements)
        ],
        "weight_trend": weight_points,
        "ai_insights": _insights(clone, weight_points, knowledge_counts),
        "recent_activity": [
            {"id": str(e.id), "category": e.category, "title": e.title,
             "icon": e.icon, "color": e.color, "created_at": str(e.created_at)}
            for e in events
        ],
    }

def _insights(clone: Clone | None, weight_points: list[dict],
              knowledge_counts: dict) -> list[dict]:
    """Deterministic insights - no AI dependency."""
    out = []
    if clone is None or clone.profile_completeness < 40:
        out.append({"icon": "sparkles",
                    "text": "Complete your clone profile to unlock accurate size "
                            "recommendations and personalized insights.",
                    "action": "/clone"})
    if clone and clone.bmi:
        zone = ("healthy" if 18.5 <= clone.bmi < 25 else
                "above" if clone.bmi >= 25 else "below")
        out.append({"icon": "activity",
                    "text": f"Your BMI is {clone.bmi} ({zone} the typical healthy range "
                            f"of 18.5-24.9)." + (" Consider discussing with a doctor."
                                                 if zone != "healthy" else ""),
                    "action": "/clone"})
    wp = [p["weight_kg"] for p in weight_points]
    if len(wp) >= 2 and wp[-1] != wp[0]:
        delta = round(wp[-1] - wp[0], 1)
        direction = "gained" if delta > 0 else "lost"
        out.append({"icon": "trending-up",
                    "text": f"You have {direction} {abs(delta)} kg across your last "
                            f"{len(wp)} recorded measurements.",
                    "action": "/timeline"})
    if knowledge_counts.get("medications", 0):
        out.append({"icon": "pill",
                    "text": f"You're tracking {knowledge_counts['medications']} "
                            "medications. Keep dosages up to date for accurate "
                            "assistant answers.",
                    "action": "/knowledge"})
    if not knowledge_counts.get("nutrition-logs", 0):
        out.append({"icon": "apple",
                    "text": "Log a few days of nutrition to unlock trend analysis.",
                    "action": "/knowledge"})
    return out[:4]
