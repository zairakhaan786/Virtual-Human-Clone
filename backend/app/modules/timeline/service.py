"""Timeline service - single entry point every module uses to record events."""
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.timeline import EventCategory, TimelineEvent


async def record_event(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    category: EventCategory | str,
    title: str,
    description: str | None = None,
    snapshot: dict | None = None,
    changes: dict | None = None,
    related_resource: str | None = None,
    related_resource_id=None,
    icon: str | None = None,
    color: str | None = None,
) -> TimelineEvent:
    event = TimelineEvent(
        user_id=user_id,
        category=category.value if isinstance(category, EventCategory) else category,
        title=title,
        description=description,
        snapshot=snapshot,
        changes=changes,
        related_resource=related_resource,
        related_resource_id=str(related_resource_id) if related_resource_id else None,
        icon=icon or _icon_for(category),
        color=color or _color_for(category),
    )
    db.add(event)
    return event


def diff_changes(old: dict, new: dict, fields: list[str]) -> dict:
    """Compute {field: {old, new}} for changed fields only."""
    out = {}
    for f in fields:
        ov, nv = old.get(f), new.get(f)
        if ov != nv and nv is not None:
            out[f] = {"old": round(ov, 2) if isinstance(ov, float) else ov,
                      "new": round(nv, 2) if isinstance(nv, float) else nv}
    return out


def _icon_for(category) -> str:
    mapping = {
        "clone": "user", "weight": "scale", "healthcare": "heart-pulse",
        "fashion": "shirt", "knowledge": "brain", "scan": "scan-line", "system": "cog",
    }
    key = category.value if isinstance(category, EventCategory) else category
    return mapping.get(key, "activity")


def _color_for(category) -> str:
    mapping = {
        "clone": "#8b5cf6", "weight": "#06b6d4", "healthcare": "#ef4444",
        "fashion": "#f59e0b", "knowledge": "#10b981", "scan": "#8b5cf6", "system": "#6b7280",
    }
    key = category.value if isinstance(category, EventCategory) else category
    return mapping.get(key, "#8b5cf6")


async def get_events(db: AsyncSession, user_id, category: str | None,
                     limit: int, offset: int) -> tuple[list[TimelineEvent], int]:
    q = select(TimelineEvent).where(TimelineEvent.user_id == user_id)
    count_q = select(func.count()).select_from(TimelineEvent).where(
        TimelineEvent.user_id == user_id
    )
    if category:
        q = q.where(TimelineEvent.category == category)
        count_q = count_q.where(TimelineEvent.category == category)
    q = q.order_by(TimelineEvent.created_at.desc()).limit(limit).offset(offset)
    events = list((await db.execute(q)).scalars())
    total = (await db.execute(count_q)).scalar() or 0
    return events, total
