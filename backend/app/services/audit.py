"""Audit log service - every security-relevant action is recorded."""
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import AuditLog


async def audit(
    db: AsyncSession,
    *,
    action: str,
    resource: str,
    user_id=None,
    resource_id: str | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
    user_agent: str | None = None,
    status: str = "success",
) -> None:
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            resource=resource,
            resource_id=str(resource_id) if resource_id else None,
            details=details,
            ip_address=ip_address,
            user_agent=user_agent[:512] if user_agent else None,
            status=status,
        )
    )
    await db.commit()
