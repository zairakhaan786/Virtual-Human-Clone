"""Clone schemas."""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class CloneUpdate(BaseModel):
    display_name: str | None = Field(None, max_length=200)
    gender: str | None = Field(None, pattern="^(male|female|non_binary|unspecified)$")
    date_of_birth: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    height_cm: float | None = Field(None, gt=30, lt=280)
    weight_kg: float | None = Field(None, gt=1, lt=500)
    shoulder_width_cm: float | None = Field(None, gt=0, lt=100)
    chest_cm: float | None = Field(None, gt=0, lt=250)
    waist_cm: float | None = Field(None, gt=0, lt=250)
    hip_cm: float | None = Field(None, gt=0, lt=250)
    arm_length_cm: float | None = Field(None, gt=0, lt=150)
    leg_length_cm: float | None = Field(None, gt=0, lt=180)
    inseam_cm: float | None = Field(None, gt=0, lt=150)
    neck_cm: float | None = Field(None, gt=0, lt=80)
    thigh_cm: float | None = Field(None, gt=0, lt=150)
    foot_size_eu: float | None = Field(None, gt=10, lt=55)
    skin_tone: str | None = Field(None, pattern="^(fair|light|medium|olive|tan|deep|rich_deep)$")
    hair_color: str | None = Field(None, max_length=30)
    hair_type: str | None = Field(None, max_length=30)
    hair_length: str | None = Field(None, max_length=30)
    face_shape: str | None = Field(None, max_length=30)
    eye_color: str | None = Field(None, max_length=30)
    posture_notes: str | None = Field(None, max_length=2000)
    special_notes: str | None = Field(None, max_length=4000)


class CloneOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    display_name: str | None
    gender: str | None
    date_of_birth: str | None
    height_cm: float | None
    weight_kg: float | None
    bmi: float | None
    body_type: str
    shoulder_width_cm: float | None
    chest_cm: float | None
    waist_cm: float | None
    hip_cm: float | None
    arm_length_cm: float | None
    leg_length_cm: float | None
    inseam_cm: float | None
    neck_cm: float | None
    thigh_cm: float | None
    foot_size_eu: float | None
    skin_tone: str | None
    hair_color: str | None
    hair_type: str | None
    hair_length: str | None
    face_shape: str | None
    eye_color: str | None
    face_photo_path: str | None
    posture_notes: str | None
    special_notes: str | None
    scan_data: dict | None
    avatar_config: dict | None
    profile_completeness: int
    version: int
    updated_at: datetime


class MeasurementSnapshot(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    height_cm: float | None
    weight_kg: float | None
    chest_cm: float | None
    waist_cm: float | None
    hip_cm: float | None
    shoulder_width_cm: float | None
    source: str
    confidence: float | None
    recorded_at: datetime


class SizeRecommendation(BaseModel):
    top_size: str | None
    bottom_size: str | None
    shoe_size_eu: float | None
    shoe_size_us: float | None
    fit_advice: str
    based_on: dict
