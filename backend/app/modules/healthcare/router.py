"""Healthcare router: upload/list/get/delete encrypted medical records,
trend tracking, GDPR erasure."""
import asyncio
import base64
import logging
import uuid

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_current_user
from app.db.base import get_db
from app.models.healthcare import MedicalRecord, RecordType
from app.models.timeline import EventCategory
from app.models.user import User
from app.modules.healthcare.schemas import MedicalRecordOut, TrendPoint
from app.modules.healthcare.service import generate_summary, summarize_trend
from app.modules.healthcare.storage import delete_file, read_encrypted, save_encrypted, validate_upload
from app.modules.timeline.service import record_event
from app.services.ai import ai_enabled
from app.services.rag_index import index_user_context

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/healthcare", tags=["healthcare"])


async def _reindex_in_background(user_id) -> None:
    """Refresh the RAG vector index with its own DB session (best-effort)."""
    from app.db.base import AsyncSessionLocal

    try:
        async with AsyncSessionLocal() as session:
            await index_user_context(session, user_id)
    except Exception as e:  # pragma: no cover - never break the request path
        logger.warning("Background reindex failed: %s", e)


# in-memory pending content map for background jobs (single-process safe;
# workers use the same API process). Keyed by record id.
_PENDING: dict[str, bytes] = {}


@router.post("/records", response_model=MedicalRecordOut, status_code=status.HTTP_201_CREATED)
async def upload_record(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str = Form(...),
    record_type: str = Form(...),
    report_date: str | None = Form(None),
    doctor_name: str | None = Form(None),
    hospital_name: str | None = Form(None),
    description: str | None = Form(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if record_type not in RecordType.__members__:
        raise HTTPException(400, f"record_type must be one of: "
                                 f"{', '.join(t.value for t in RecordType)}")
    validate_upload(file)

    content = await file.read()
    path = save_encrypted(content, user.id)  # raises 413 on oversize

    record = MedicalRecord(
        user_id=user.id,
        record_type=record_type,
        title=title[:300],
        description=description,
        # store path itself encrypted
        file_path_encrypted=base64.b64encode(path.encode()).decode(),
        file_name=file.filename or "upload",
        file_size_bytes=len(content),
        mime_type=file.content_type,
        report_date=report_date,
        doctor_name=doctor_name,
        hospital_name=hospital_name,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    if ai_enabled():
        # LLM/vision calls are slow -> run after the response
        _PENDING[str(record.id)] = content
        background_tasks.add_task(_run_summary, str(record.id))
        if not settings.TESTING:
            asyncio.create_task(_reindex_in_background(user.id))
    else:
        # offline mode: deterministic extraction is fast, do it inline
        await generate_summary(record, content, db)
        await record_event(
            db, user_id=user.id, category=EventCategory.healthcare,
            title=f"{record.record_type.replace('_', ' ').title()} uploaded",
            description=record.title, related_resource="medical_record",
            related_resource_id=record.id,
        )
        await db.commit()

    return record


async def _run_summary(record_id: str):
    from app.db.base import AsyncSessionLocal
    from app.modules.healthcare.storage import read_encrypted

    content = _PENDING.pop(record_id, None)
    async with AsyncSessionLocal() as db:
        record = (await db.execute(
            select(MedicalRecord).where(MedicalRecord.id == uuid.UUID(record_id))
        )).scalar_one_or_none()
        if not record:
            return
        if content is None and record.file_path:
            try:
                content = read_encrypted(record.file_path)
            except Exception as e:
                logger.error("Could not read encrypted record file %s: %s", record.file_path, e)
        try:
            await generate_summary(record, content, db)
            await record_event(
                db, user_id=record.user_id, category=EventCategory.healthcare,
                title=f"{record.record_type.replace('_', ' ').title()} uploaded",
                description=record.title, related_resource="medical_record",
                related_resource_id=record.id,
            )
            await db.commit()
        except Exception as e:
            await db.rollback()
            raise RuntimeError(f"Summary generation failed: {e}") from e


@router.get("/records", response_model=list[MedicalRecordOut])
async def list_records(record_type: str | None = None,
                       user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    q = select(MedicalRecord).where(MedicalRecord.user_id == user.id)
    if record_type:
        q = q.where(MedicalRecord.record_type == record_type)
    rows = (await db.execute(q.order_by(MedicalRecord.created_at.desc()))).scalars().all()
    return list(rows)


@router.get("/records/{record_id}", response_model=MedicalRecordOut)
async def get_record(record_id: uuid.UUID, user: User = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)):
    record = await _get_owned_record(db, user, record_id)
    return record


@router.get("/records/{record_id}/file")
async def download_record_file(record_id: uuid.UUID,
                               user: User = Depends(get_current_user),
                               db: AsyncSession = Depends(get_db)):
    """Decrypt-on-read streaming of the original file."""
    import base64 as b64mod

    record = await _get_owned_record(db, user, record_id)
    path = b64mod.b64decode(record.file_path_encrypted).decode()
    content = read_encrypted(path)
    import io

    from fastapi.responses import StreamingResponse

    return StreamingResponse(io.BytesIO(content), media_type=record.mime_type,
                             headers={"Content-Disposition":
                                      f'inline; filename="{record.file_name}"'})


@router.delete("/records/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_record(record_id: uuid.UUID, user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    import base64 as b64mod

    record = await _get_owned_record(db, user, record_id)
    path = b64mod.b64decode(record.file_path_encrypted).decode()
    delete_file(path)
    await db.delete(record)
    await db.commit()
    asyncio.create_task(_reindex_in_background(user.id))


@router.get("/trends/{metric}", response_model=list[TrendPoint])
async def lab_trend(metric: str, user: User = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)):
    records = (await db.execute(
        select(MedicalRecord).where(MedicalRecord.user_id == user.id)
    )).scalars().all()
    return summarize_trend(list(records), metric)


async def _get_owned_record(db: AsyncSession, user: User,
                            record_id: uuid.UUID) -> MedicalRecord:
    record = (await db.execute(
        select(MedicalRecord).where(MedicalRecord.id == record_id,
                                    MedicalRecord.user_id == user.id)
    )).scalar_one_or_none()
    if not record:
        raise HTTPException(404, "Record not found")
    return record
