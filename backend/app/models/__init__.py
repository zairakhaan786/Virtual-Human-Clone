"""Import all models so Base.metadata and Alembic see the full schema."""
from app.models.user import AuditLog, OtpCode, RefreshToken, User  # noqa: F401
from app.models.clone import BodyMeasurement, Clone  # noqa: F401
from app.models.healthcare import MedicalRecord  # noqa: F401
from app.models.knowledge import (  # noqa: F401
    Allergy,
    Condition,
    FitnessGoal,
    Medication,
    NutritionLog,
    SleepLog,
)
from app.models.fashion import FashionPreference, WardrobeItem  # noqa: F401
from app.models.timeline import ChatMessage, Conversation, TimelineEvent  # noqa: F401
