"""Timeline router."""
import math

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db
from app.models.user import User
from app.modules.timeline.service import get_events

router = APIRouter(prefix="/timeline", tags=["timeline"])


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: object
    category: str
    title: str
    description: str | None
    snapshot: dict | None
    changes: dict | None
    related_resource: str | None
    related_resource_id: str | None
    icon: str | None
    color: str | None
    created_at: object


@router.get("/")
async def list_events(category: str | None = None, limit: int = Query(50, le=200),
                      offset: int = 0, user: User = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
    events, total = await get_events(db, user.id, category, limit, offset)
    return {"items": [EventOut.model_validate(e) for e in events],
            "total": total, "pages": math.ceil(total / limit) if limit else 1}


@router.get("/summary")
async def timeline_summary(user: User = Depends(get_current_user),
                           db: AsyncSession = Depends(get_db)):
    events, total = await get_events(db, user.id, None, 1000, 0)
    by_category: dict[str, int] = {}
    for e in events:
        by_category[e.category] = by_category.get(e.category, 0) + 1
    return {"total": total, "by_category": by_category}
