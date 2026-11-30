"""Healthcare schemas."""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class MedicalRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    record_type: str
    title: str
    description: str | None
    file_name: str
    file_size_bytes: float
    mime_type: str
    ai_summary: str | None
    ai_summary_generated_at: datetime | None
    extracted_data: dict | None
    body_locations: list | None
    report_date: str | None
    doctor_name: str | None
    hospital_name: str | None
    created_at: datetime


class TrendPoint(BaseModel):
    date: str
    value: float
    flag: str | None
    record_id: str
