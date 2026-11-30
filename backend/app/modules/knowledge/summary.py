"""Knowledge summary endpoint (trends + counts)."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db
from app.models.knowledge import KNOWLEDGE_MODELS, NutritionLog, SleepLog
from app.models.user import User
from app.services.cache import cache_get, cache_set, user_cache_key

router = APIRouter(prefix="/knowledge", tags=["knowledge"])


@router.get("/summary")
async def knowledge_summary(user: User = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)):
    ckey = user_cache_key(str(user.id), "knowledge_summary")
    cached = await cache_get(ckey)
    if cached is not None:
        return cached

    counts = {}
    for slug, model in KNOWLEDGE_MODELS.items():
        total = (await db.execute(
            select(func.count()).select_from(model).where(model.user_id == user.id)
        )).scalar() or 0
        counts[slug] = total

    # 7-day averages for nutrition and sleep trends
    week_ago = date.today() - timedelta(days=7)
    nutrition = (await db.execute(
        select(
            func.avg(NutritionLog.calories_kcal), func.avg(NutritionLog.water_ml),
            func.avg(NutritionLog.protein_g),
        ).where(NutritionLog.user_id == user.id, NutritionLog.logged_date >= week_ago)
    )).one()
    sleep = (await db.execute(
        select(func.avg(SleepLog.duration_hours), func.avg(SleepLog.quality_score))
        .where(SleepLog.user_id == user.id, SleepLog.sleep_date >= week_ago)
    )).one()

    def _r(v):
        return round(v, 1) if v is not None else None

    res = {
        "counts": counts,
        "trends_7d": {
            "avg_calories": _r(nutrition[0]),
            "avg_water_ml": _r(nutrition[1]),
            "avg_protein_g": _r(nutrition[2]),
            "avg_sleep_hours": _r(sleep[0]),
            "avg_sleep_quality": _r(sleep[1]),
        },
    }
    await cache_set(ckey, res, ttl=60)
    return res
