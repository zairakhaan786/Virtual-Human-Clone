"""Healthcare file storage: encrypted at rest, strict validation."""
import os

from fastapi import HTTPException, UploadFile

from app.core.config import settings
from app.services.storage import delete_encrypted_blob, read_encrypted_blob, save_encrypted_blob

ALLOWED_MIME_PREFIXES = (
    "image/jpeg", "image/png", "image/webp", "image/heic",
    "application/pdf", "application/dicom",
)
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".pdf", ".dcm"}


def validate_upload(file: UploadFile, allowed_prefixes: tuple = ALLOWED_MIME_PREFIXES) -> None:
    ext = os.path.splitext(file.filename or "")[1].lower()
    ctype = file.content_type or ""
    if allowed_prefixes and not any(ctype.startswith(p) for p in allowed_prefixes):
        raise HTTPException(400, f"Unsupported file type: {file.content_type}")
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported extension: {ext}")


def user_dir(user_id) -> str:
    path = os.path.join(settings.UPLOAD_DIR, "medical", str(user_id))
    os.makedirs(path, exist_ok=True)
    return path


def save_encrypted(content: bytes, user_id) -> str:
    """Encrypt then write. Returns the storage reference (stored encrypted in DB)."""
    return save_encrypted_blob(content, namespace="medical", user_id=user_id, ext=".enc")


def read_encrypted(path: str) -> bytes:
    return read_encrypted_blob(path)


def delete_file(path: str) -> None:
    delete_encrypted_blob(path)
