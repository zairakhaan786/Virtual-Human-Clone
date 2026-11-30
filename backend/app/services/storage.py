"""Pluggable Fernet-encrypted blob storage (local filesystem default + optional S3/R2).

All payloads are encrypted with Fernet BEFORE writing to disk or object storage, so
neither local storage nor external buckets ever store unencrypted sensitive files.
"""
import logging
import os
import shutil
import uuid

from fastapi import HTTPException

from app.core.config import settings
from app.core.encryption import decrypt_bytes, encrypt_bytes

logger = logging.getLogger(__name__)


def _local_namespace_dir(namespace: str, user_id) -> str:
    path = os.path.join(settings.UPLOAD_DIR, namespace, str(user_id))
    os.makedirs(path, exist_ok=True)
    return path


def _s3_client():
    import boto3  # optional dependency, only required when S3_BUCKET is configured

    kwargs: dict = {"region_name": settings.S3_REGION}
    if settings.S3_ENDPOINT_URL:
        kwargs["endpoint_url"] = settings.S3_ENDPOINT_URL
    if settings.S3_ACCESS_KEY_ID and settings.S3_SECRET_ACCESS_KEY:
        kwargs["aws_access_key_id"] = settings.S3_ACCESS_KEY_ID
        kwargs["aws_secret_access_key"] = settings.S3_SECRET_ACCESS_KEY
    return boto3.client("s3", **kwargs)


def save_encrypted_blob(content: bytes, namespace: str, user_id, ext: str = ".enc") -> str:
    """Encrypt bytes with Fernet and write to configured storage backend. Returns storage ref."""
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(413, f"File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit")
    token = encrypt_bytes(content)
    filename = f"{uuid.uuid4()}{ext}"

    if settings.S3_BUCKET:
        key = f"{namespace}/{user_id}/{filename}"
        client = _s3_client()
        client.put_object(Bucket=settings.S3_BUCKET, Key=key, Body=token)
        return f"s3://{settings.S3_BUCKET}/{key}"

    path = os.path.join(_local_namespace_dir(namespace, user_id), filename)
    with open(path, "wb") as fh:
        fh.write(token)
    return path


def read_encrypted_blob(ref: str) -> bytes:
    """Read and decrypt bytes from local path or s3:// reference."""
    if ref.startswith("s3://"):
        bucket_and_key = ref[len("s3://"):]
        bucket, _, key = bucket_and_key.partition("/")
        obj = _s3_client().get_object(Bucket=bucket, Key=key)
        return decrypt_bytes(obj["Body"].read())

    with open(ref, "rb") as fh:
        return decrypt_bytes(fh.read())


def delete_encrypted_blob(ref: str) -> None:
    if not ref:
        return
    if ref.startswith("s3://"):
        try:
            bucket_and_key = ref[len("s3://"):]
            bucket, _, key = bucket_and_key.partition("/")
            _s3_client().delete_object(Bucket=bucket, Key=key)
        except Exception as e:
            logger.warning("Failed deleting S3 object %s: %s", ref, e)
        return
    try:
        if os.path.exists(ref):
            os.remove(ref)
    except OSError:
        pass


def delete_user_namespace(namespace: str, user_id) -> None:
    """Delete all stored encrypted blobs for a user under a namespace (GDPR erasure)."""
    if settings.S3_BUCKET:
        try:
            client = _s3_client()
            prefix = f"{namespace}/{user_id}/"
            resp = client.list_objects_v2(Bucket=settings.S3_BUCKET, Prefix=prefix)
            objs = [{"Key": o["Key"]} for o in resp.get("Contents", [])]
            if objs:
                client.delete_objects(Bucket=settings.S3_BUCKET, Delete={"Objects": objs})
        except Exception as e:
            logger.warning("Failed deleting S3 namespace %s/%s: %s", namespace, user_id, e)

    local_dir = os.path.join(settings.UPLOAD_DIR, namespace, str(user_id))
    if os.path.exists(local_dir):
        shutil.rmtree(local_dir, ignore_errors=True)
