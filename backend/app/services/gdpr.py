"""GDPR support: full account data collection for export/erasure."""
import uuid

from sqlalchemy import delete as sa_delete
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.clone import BodyMeasurement, Clone
from app.models.fashion import FashionPreference, WardrobeItem
from app.models.healthcare import MedicalRecord
from app.models.knowledge import KNOWLEDGE_MODELS
from app.models.timeline import ChatMessage, Conversation, TimelineEvent
from app.models.user import RefreshToken, User


SENSITIVE_USER_COLUMNS = {"hashed_password", "mfa_secret"}


def _serialize(row) -> dict:
    return {
        c.name: str(getattr(row, c.name))
        for c in row.__table__.columns
        if getattr(row, c.name) is not None
    }


async def collect_user_data(db: AsyncSession, user: User) -> dict:
    profile = {k: v for k, v in _serialize(user).items() if k not in SENSITIVE_USER_COLUMNS}
    data: dict = {"profile": profile}

    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))).scalar_one_or_none()
    if clone:
        data["clone"] = _serialize(clone)
        measurements = (
            await db.execute(select(BodyMeasurement).where(BodyMeasurement.clone_id == clone.id))
        ).scalars().all()
        data["measurements"] = [_serialize(m) for m in measurements]

    for slug, model in KNOWLEDGE_MODELS.items():
        rows = (await db.execute(select(model).where(model.user_id == user.id))).scalars().all()
        data[slug] = [_serialize(r) for r in rows]

    records = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.user_id == user.id))
    ).scalars().all()
    # file contents excluded from export; metadata + AI summaries included
    data["medical_records"] = [
        {k: v for k, v in _serialize(r).items() if not k.endswith("_encrypted")}
        for r in records
    ]

    pref = (
        await db.execute(select(FashionPreference).where(FashionPreference.user_id == user.id))
    ).scalar_one_or_none()
    if pref:
        data["fashion_preferences"] = _serialize(pref)
    items = (
        await db.execute(select(WardrobeItem).where(WardrobeItem.user_id == user.id))
    ).scalars().all()
    data["wardrobe"] = [_serialize(i) for i in items]

    events = (
        await db.execute(select(TimelineEvent).where(TimelineEvent.user_id == user.id))
    ).scalars().all()
    data["timeline"] = [_serialize(e) for e in events]
    return data


async def erase_user_content(db: AsyncSession, user_id: uuid.UUID) -> None:
    """GDPR Article 17 erasure of all content (keeps auth tombstone minimal).
    Caller is responsible for deleting uploaded files first."""
    await db.execute(sa_delete(ChatMessage).where(
        ChatMessage.conversation_id.in_(
            select(Conversation.id).where(Conversation.user_id == user_id)
        )
    ))
    await db.execute(sa_delete(Conversation).where(Conversation.user_id == user_id))
    await db.execute(sa_delete(TimelineEvent).where(TimelineEvent.user_id == user_id))
    for model in list(KNOWLEDGE_MODELS.values()) + [FashionPreference, WardrobeItem,
                                                    MedicalRecord]:
        await db.execute(sa_delete(model).where(model.user_id == user_id))
    await db.execute(sa_delete(BodyMeasurement).where(
        BodyMeasurement.clone_id.in_(select(Clone.id).where(Clone.user_id == user_id))
    ))
    await db.execute(sa_delete(Clone).where(Clone.user_id == user_id))
    await db.execute(sa_delete(RefreshToken).where(RefreshToken.user_id == user_id))


def user_upload_dir(base: str, user_id) -> str:
    import os

    path = os.path.join(base, "medical", str(user_id))
    os.makedirs(path, exist_ok=True)
    return path
