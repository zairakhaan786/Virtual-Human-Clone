"""Clone router - the digital twin CRUD + size recommendations."""
import asyncio

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_current_user
from app.db.base import get_db
from app.models.timeline import EventCategory
from app.models.user import User
from app.modules.clone.schemas import (
    CloneOut,
    CloneUpdate,
    MeasurementSnapshot,
    SizeRecommendation,
)
from app.modules.clone.service import apply_update, get_or_create_clone, \
    measurement_history, recommend_sizes, snapshot_from_clone
from app.modules.timeline.service import record_event
from app.services import cache
from app.services.rag_index import index_user_context

router = APIRouter(prefix="/clone", tags=["clone"])


async def _reindex_in_background(user_id) -> None:
    """Refresh the RAG vector index with its own DB session (best-effort)."""
    import logging

    from app.db.base import AsyncSessionLocal

    logger = logging.getLogger(__name__)
    try:
        async with AsyncSessionLocal() as session:
            await index_user_context(session, user_id)
    except Exception as e:  # pragma: no cover - never break the request path
        logger.warning("Background reindex failed: %s", e)


@router.get("/", response_model=CloneOut)
async def get_clone(user: User = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)):
    return await get_or_create_clone(db, user.id)


@router.patch("/", response_model=CloneOut)
async def update_clone(payload: CloneUpdate, user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    update_data = payload.model_dump(exclude_unset=True)
    clone, changes = await apply_update(db, user.id, update_data, source="manual")

    weight_changed = "weight_kg" in changes or "height_cm" in changes
    category = EventCategory.weight if weight_changed else EventCategory.clone
    title = "Weight updated" if weight_changed else "Clone profile updated"
    await record_event(
        db, user_id=user.id, category=category, title=title,
        description=f"Updated: {', '.join(update_data.keys())}",
        snapshot=snapshot_from_clone(clone), changes=changes or None,
        related_resource="clone", related_resource_id=clone.id,
    )
    await db.commit()
    await db.refresh(clone)
    await cache.cache_delete_pattern(f"vhc:{user.id}:*")
    # keep the vector index fresh without blocking the response
    if not settings.TESTING:
        asyncio.create_task(_reindex_in_background(user.id))
    return clone


@router.get("/measurements/history", response_model=list[MeasurementSnapshot])
async def get_measurement_history(user: User = Depends(get_current_user),
                                  limit: int = 100,
                                  db: AsyncSession = Depends(get_db)):
    return await measurement_history(db, user.id, limit)


@router.get("/size-recommendation", response_model=SizeRecommendation)
async def size_recommendation(user: User = Depends(get_current_user),
                              db: AsyncSession = Depends(get_db)):
    clone = await get_or_create_clone(db, user.id)
    rec = recommend_sizes(clone)
    if not rec["top_size"] and not rec["bottom_size"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "Add chest and/or waist measurements first")
    return rec


@router.post("/face-photo")
async def upload_face_photo(file: UploadFile, user: User = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)):
    """Optional face profile photo for the avatar. Encrypted at rest."""
    from app.core.encryption import encrypt_bytes
    from app.modules.healthcare.storage import validate_upload

    validate_upload(file, allowed_prefixes=("image/",))
    content = await file.read()
    import os

    upload_dir = os.path.join(os.environ.get("VHC_UPLOAD_DIR",
                                              "./data/uploads"), "faces", str(user.id))
    os.makedirs(upload_dir, exist_ok=True)
    path = os.path.join(upload_dir, "face.bin")
    with open(path, "wb") as fh:
        fh.write(encrypt_bytes(content))

    clone = await get_or_create_clone(db, user.id)
    clone.face_photo_path = path
    await db.commit()
    return {"detail": "Face photo uploaded"}
