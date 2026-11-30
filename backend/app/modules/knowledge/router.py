"""Knowledge module: generic CRUD factory over six personal-knowledge models.

Adding a new knowledge resource = add model to KNOWLEDGE_MODELS + a schema pair.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db
from app.models.knowledge import KNOWLEDGE_MODELS
from app.models.user import User


# ---------------------------------------------------------------- schemas
class AllergyIn(BaseModel):
    allergen: str
    severity: str = "mild"
    reaction: str | None = None
    diagnosed_at: str | None = None
    notes: str | None = None


class ConditionIn(BaseModel):
    name: str
    icd_code: str | None = None
    is_chronic: bool = False
    diagnosed_at: str | None = None
    status: str = "active"
    notes: str | None = None


class MedicationIn(BaseModel):
    name: str
    dosage: str | None = None
    frequency: str | None = None
    prescribed_by: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    is_active: bool = True
    notes: str | None = None


class FitnessGoalIn(BaseModel):
    goal_type: str
    target_value: float | None = None
    current_value: float | None = None
    unit: str | None = None
    target_date: str | None = None
    is_achieved: bool = False
    notes: str | None = None


class NutritionLogIn(BaseModel):
    logged_date: str  # ISO date; converted in factory via model_validate
    calories_kcal: float | None = None
    protein_g: float | None = None
    carbs_g: float | None = None
    fat_g: float | None = None
    fiber_g: float | None = None
    water_ml: float | None = None
    meal_details: dict | None = None
    notes: str | None = None


class SleepLogIn(BaseModel):
    sleep_date: str
    bedtime: str | None = None
    wake_time: str | None = None
    duration_hours: float | None = None
    quality_score: int | None = None
    deep_sleep_hours: float | None = None
    rem_sleep_hours: float | None = None
    notes: str | None = None


INPUT_SCHEMAS = {
    "allergies": AllergyIn,
    "medications": MedicationIn,
    "conditions": ConditionIn,
    "fitness-goals": FitnessGoalIn,
    "nutrition-logs": NutritionLogIn,
    "sleep-logs": SleepLogIn,
}

DATE_FIELDS = {"logged_date", "sleep_date"}


def _to_model(slug: str, payload: BaseModel):
    data = payload.model_dump()
    for field in DATE_FIELDS:
        if field in data and isinstance(data[field], str):
            from datetime import date

            try:
                data[field] = date.fromisoformat(data[field])
            except ValueError:
                raise HTTPException(400, f"{field} must be an ISO date (YYYY-MM-DD)")
    return KNOWLEDGE_MODELS[slug](user_id=None, **data)


def build_crud_router() -> APIRouter:
    router = APIRouter(prefix="/knowledge", tags=["knowledge"])

    for slug, model in KNOWLEDGE_MODELS.items():
        schema_in = INPUT_SCHEMAS[slug]

        def make_endpoints(_slug=slug, _model=model, _schema=schema_in):
            @router.post(f"/{_slug}", status_code=status.HTTP_201_CREATED)
            async def create_item(payload: _schema, user: User = Depends(get_current_user),
                                  db: AsyncSession = Depends(get_db)):
                row = _to_model(_slug, payload)
                row.user_id = user.id
                db.add(row)
                await db.commit()
                await db.refresh(row)
                return row

            @router.get(f"/{_slug}")
            async def list_items(user: User = Depends(get_current_user),
                                 db: AsyncSession = Depends(get_db)):
                rows = (await db.execute(
                    select(_model).where(_model.user_id == user.id)
                    .order_by(_model.created_at.desc())
                )).scalars().all()
                return list(rows)

            async def _owned(db: AsyncSession, item_id: uuid.UUID, user: User):
                row = (await db.execute(
                    select(_model).where(_model.id == item_id,
                                         _model.user_id == user.id)
                )).scalar_one_or_none()
                if not row:
                    raise HTTPException(404, "Not found")
                return row

            @router.delete(f"/{_slug}/{{item_id}}", status_code=status.HTTP_204_NO_CONTENT)
            async def delete_item(item_id: uuid.UUID,
                                  user: User = Depends(get_current_user),
                                  db: AsyncSession = Depends(get_db)):
                row = await _owned(db, item_id, user)
                await db.delete(row)
                await db.commit()

        make_endpoints()

    return router
