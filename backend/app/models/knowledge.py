"""Personal knowledge models: allergies, medications, conditions,
fitness goals, nutrition and sleep logs."""
import enum
import uuid
from datetime import date

from app.db.base import JSONType
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, String, Text, func

from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Severity(str, enum.Enum):
    mild = "mild"
    moderate = "moderate"
    severe = "severe"


class KnowledgeBaseModel(Base):
    __abstract__ = True

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Allergy(KnowledgeBaseModel):
    __tablename__ = "allergies"

    allergen: Mapped[str] = mapped_column(String(200))
    severity: Mapped[str] = mapped_column(String(20), default=Severity.mild.value)
    reaction: Mapped[str | None] = mapped_column(Text)
    diagnosed_at: Mapped[str | None] = mapped_column(String(10))


class Medication(KnowledgeBaseModel):
    __tablename__ = "medications"

    name: Mapped[str] = mapped_column(String(200))
    dosage: Mapped[str | None] = mapped_column(String(100))
    frequency: Mapped[str | None] = mapped_column(String(100))
    prescribed_by: Mapped[str | None] = mapped_column(String(200))
    start_date: Mapped[str | None] = mapped_column(String(10))
    end_date: Mapped[str | None] = mapped_column(String(10))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Condition(KnowledgeBaseModel):
    __tablename__ = "conditions"

    name: Mapped[str] = mapped_column(String(200))
    icd_code: Mapped[str | None] = mapped_column(String(20))
    is_chronic: Mapped[bool] = mapped_column(Boolean, default=False)
    diagnosed_at: Mapped[str | None] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(20), default="active")  # active|managed|resolved


class FitnessGoal(KnowledgeBaseModel):
    __tablename__ = "fitness_goals"

    goal_type: Mapped[str] = mapped_column(String(100))  # weight_loss|muscle_gain|endurance|...
    target_value: Mapped[float | None] = mapped_column(Float)
    current_value: Mapped[float | None] = mapped_column(Float)
    unit: Mapped[str | None] = mapped_column(String(20))
    target_date: Mapped[str | None] = mapped_column(String(10))
    is_achieved: Mapped[bool] = mapped_column(Boolean, default=False)


class NutritionLog(KnowledgeBaseModel):
    __tablename__ = "nutrition_logs"

    logged_date: Mapped[date] = mapped_column(Date, index=True)
    calories_kcal: Mapped[float | None] = mapped_column(Float)
    protein_g: Mapped[float | None] = mapped_column(Float)
    carbs_g: Mapped[float | None] = mapped_column(Float)
    fat_g: Mapped[float | None] = mapped_column(Float)
    fiber_g: Mapped[float | None] = mapped_column(Float)
    water_ml: Mapped[float | None] = mapped_column(Float)
    meal_details: Mapped[dict | None] = mapped_column(JSONType)


class SleepLog(KnowledgeBaseModel):
    __tablename__ = "sleep_logs"

    sleep_date: Mapped[date] = mapped_column(Date, index=True)
    bedtime: Mapped[str | None] = mapped_column(String(5))
    wake_time: Mapped[str | None] = mapped_column(String(5))
    duration_hours: Mapped[float | None] = mapped_column(Float)
    quality_score: Mapped[int | None] = mapped_column()  # 1-10
    deep_sleep_hours: Mapped[float | None] = mapped_column(Float)
    rem_sleep_hours: Mapped[float | None] = mapped_column(Float)


KNOWLEDGE_MODELS = {
    "allergies": Allergy,
    "medications": Medication,
    "conditions": Condition,
    "fitness-goals": FitnessGoal,
    "nutrition-logs": NutritionLog,
    "sleep-logs": SleepLog,
}
