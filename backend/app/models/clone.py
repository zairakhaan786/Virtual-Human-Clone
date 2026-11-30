"""Digital clone profile and measurement snapshot models."""
import enum
import uuid

from app.db.base import JSONType
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func

from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _uuid() -> uuid.UUID:
    return uuid.uuid4()


class Gender(str, enum.Enum):
    male = "male"
    female = "female"
    non_binary = "non_binary"
    unspecified = "unspecified"


class BodyType(str, enum.Enum):
    hourglass = "hourglass"
    pear = "pear"
    apple = "apple"
    rectangle = "rectangle"
    inverted_triangle = "inverted_triangle"
    unknown = "unknown"


class SkinTone(str, enum.Enum):
    fair = "fair"
    light = "light"
    medium = "medium"
    olive = "olive"
    tan = "tan"
    deep = "deep"
    rich_deep = "rich_deep"


class Clone(Base):
    """One person -> one digital clone. 1:1 with User."""
    __tablename__ = "clones"
    __table_args__ = (UniqueConstraint("user_id", name="uq_clone_user"),)

    id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    display_name: Mapped[str | None] = mapped_column(String(200))
    gender: Mapped[str | None] = mapped_column(String(20))
    date_of_birth: Mapped[str | None] = mapped_column(String(10))  # ISO date
    height_cm: Mapped[float | None] = mapped_column(Float)
    weight_kg: Mapped[float | None] = mapped_column(Float)
    bmi: Mapped[float | None] = mapped_column(Float)
    body_type: Mapped[str] = mapped_column(String(30), default=BodyType.unknown.value)

    # Body measurements (cm unless noted)
    shoulder_width_cm: Mapped[float | None] = mapped_column(Float)
    chest_cm: Mapped[float | None] = mapped_column(Float)
    waist_cm: Mapped[float | None] = mapped_column(Float)
    hip_cm: Mapped[float | None] = mapped_column(Float)
    arm_length_cm: Mapped[float | None] = mapped_column(Float)
    leg_length_cm: Mapped[float | None] = mapped_column(Float)
    inseam_cm: Mapped[float | None] = mapped_column(Float)
    neck_cm: Mapped[float | None] = mapped_column(Float)
    thigh_cm: Mapped[float | None] = mapped_column(Float)
    foot_size_eu: Mapped[float | None] = mapped_column(Float)

    # Appearance / face profile (optional)
    skin_tone: Mapped[str | None] = mapped_column(String(20))
    hair_color: Mapped[str | None] = mapped_column(String(30))
    hair_type: Mapped[str | None] = mapped_column(String(30))
    hair_length: Mapped[str | None] = mapped_column(String(30))
    face_shape: Mapped[str | None] = mapped_column(String(30))
    eye_color: Mapped[str | None] = mapped_column(String(30))
    face_photo_path: Mapped[str | None] = mapped_column(String(500))

    posture_notes: Mapped[str | None] = mapped_column(Text)
    special_notes: Mapped[str | None] = mapped_column(Text)
    scan_data: Mapped[dict | None] = mapped_column(JSONType)  # raw scan engine output
    avatar_config: Mapped[dict | None] = mapped_column(JSONType)

    profile_completeness: Mapped[int] = mapped_column(Integer, default=0)  # 0-100
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BodyMeasurement(Base):
    """Immutable snapshots - the timeline of a body."""
    __tablename__ = "body_measurements"

    id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=_uuid)
    clone_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("clones.id", ondelete="CASCADE"), index=True
    )
    height_cm: Mapped[float | None] = mapped_column(Float)
    weight_kg: Mapped[float | None] = mapped_column(Float)
    shoulder_width_cm: Mapped[float | None] = mapped_column(Float)
    chest_cm: Mapped[float | None] = mapped_column(Float)
    waist_cm: Mapped[float | None] = mapped_column(Float)
    hip_cm: Mapped[float | None] = mapped_column(Float)
    arm_length_cm: Mapped[float | None] = mapped_column(Float)
    leg_length_cm: Mapped[float | None] = mapped_column(Float)
    inseam_cm: Mapped[float | None] = mapped_column(Float)
    neck_cm: Mapped[float | None] = mapped_column(Float)
    thigh_cm: Mapped[float | None] = mapped_column(Float)
    foot_size_eu: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(20), default="manual")  # manual|scan|lidar|camera_ai
    confidence: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str | None] = mapped_column(Text)
    recorded_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now())
