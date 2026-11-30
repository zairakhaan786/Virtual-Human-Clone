"""Healthcare records - encrypted at rest."""
import enum
import uuid

from app.db.base import JSONType
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, String, Text, func

from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RecordType(str, enum.Enum):
    mri = "mri"
    ct_scan = "ct_scan"
    xray = "xray"
    ultrasound = "ultrasound"
    blood_report = "blood_report"
    lab_report = "lab_report"
    prescription = "prescription"
    ecg = "ecg"
    vaccination = "vaccination"
    other = "other"


class MedicalRecord(Base):
    __tablename__ = "medical_records"

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    record_type: Mapped[str] = mapped_column(String(30), index=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text)

    # File stored encrypted; path itself encrypted so storage layout is opaque.
    file_path_encrypted: Mapped[str] = mapped_column(Text)
    file_name: Mapped[str] = mapped_column(String(300))
    file_size_bytes: Mapped[int] = mapped_column(Float)
    mime_type: Mapped[str] = mapped_column(String(100))

    ai_summary: Mapped[str | None] = mapped_column(Text)
    ai_summary_generated_at: Mapped[object | None] = mapped_column(DateTime(timezone=True))
    extracted_data: Mapped[dict | None] = mapped_column(JSONType)
    body_locations: Mapped[list | None] = mapped_column(JSONType)  # for body-map markers

    report_date: Mapped[str | None] = mapped_column(String(10))
    doctor_name: Mapped[str | None] = mapped_column(String(200))
    hospital_name: Mapped[str | None] = mapped_column(String(200))
    is_sensitive: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
