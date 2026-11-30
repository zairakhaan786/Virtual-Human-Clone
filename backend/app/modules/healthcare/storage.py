"""Healthcare file storage: encrypted at rest, strict validation."""
import os
import uuid

from fastapi import HTTPException, UploadFile

from app.core.config import settings
from app.core.encryption import decrypt_bytes, encrypt_bytes

ALLOWED_MIME_PREFIXES = (
    "image/jpeg", "image/png", "image/webp", "image/heic",
    "application/pdf", "application/dicom",
)
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".pdf", ".dcm"}


def validate_upload(file: UploadFile, allowed_prefixes: tuple = ALLOWED_MIME_PREFIXES) -> None:
    ext = os.path.splitext(file.filename or "")[1].lower()
    if allowed_prefixes and not any(file.content_type.startswith(p) for p in allowed_prefixes):
        raise HTTPException(400, f"Unsupported file type: {file.content_type}")
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported extension: {ext}")


def user_dir(user_id) -> str:
    path = os.path.join(settings.UPLOAD_DIR, "medical", str(user_id))
    os.makedirs(path, exist_ok=True)
    return path


def save_encrypted(content: bytes, user_id) -> str:
    """Encrypt then write. Returns the storage path (stored encrypted in DB)."""
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(413, f"File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit")
    token = encrypt_bytes(content)
    filename = f"{uuid.uuid4()}.enc"
    path = os.path.join(user_dir(user_id), filename)
    with open(path, "wb") as fh:
        fh.write(token)
    return path


def read_encrypted(path: str) -> bytes:
    with open(path, "rb") as fh:
        return decrypt_bytes(fh.read())


def delete_file(path: str) -> None:
    try:
        if os.path.exists(path):
            os.remove(path)
    except OSError:
        pass
