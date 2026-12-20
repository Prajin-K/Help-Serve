"""Shared Zero-Trust Auth & Owner-Admin Enforcement Dependencies."""
import uuid
from typing import Any

from fastapi import Depends, Header, HTTPException, Request

from .cedar_authz import check_cedar_policy
from .config import now_epoch
from .db import store
from .logging_utils import get_logger, log_event
from .security import is_owner_admin, verify_jwt_payload

logger = get_logger("helpandserve.auth")


def _client_ip(request: Request | None) -> str:
    if not request:
        return "unknown"
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def get_current_session(
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")

    raw_token = authorization.split(" ", 1)[1].strip()
    try:
        claims = verify_jwt_payload(raw_token)
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired auth token") from exc

    user = store.get_user(claims.get("user_id", ""))
    if not user or user.get("deleted") or user.get("status") == "DELETED":
        raise HTTPException(status_code=401, detail="Account not found or deleted")

    active_role = claims.get("active_role", "BUYER")
    if active_role not in user.get("roles", []):
        raise HTTPException(status_code=403, detail="Active role not held by account")

    groups = list(claims.get("cognito:groups", []))
    return {
        "user": user,
        "active_role": active_role,
        "cognito_groups": groups,
        "ip_address": _client_ip(request),
    }


def get_optional_session(
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, Any] | None:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    try:
        return get_current_session(request=request, authorization=authorization)
    except HTTPException:
        return None


def require_owner_admin(
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    """
    Strict Zero-Trust Single-Owner Admin Guard:
    1. Signed JWT must carry 'Admins' Cognito group claim.
    2. User record must hold 'ADMIN' role.
    3. Identity must match AWS SSM /helpandserve/prod/ADMIN_PHONE_NUMBER (or ADMIN_EMAIL in FREE_AUTH_MODE).
    4. Embedded AWS Cedar admin_manage policy must permit.
    """
    user = session["user"]
    groups = session.get("cognito_groups", [])
    owner_match = is_owner_admin(phone=user.get("phone"), email=user.get("email"))

    if "Admins" not in groups or "ADMIN" not in user.get("roles", []) or not owner_match:
        log_event(
            logger,
            "unauthorized_admin_attempt",
            user_id=user.get("user_id"),
            ip=session.get("ip_address"),
        )
        raise HTTPException(status_code=403, detail="Forbidden: Owner Admin privileges required.")

    allowed, reason = check_cedar_policy(
        user=user,
        active_role="ADMIN",
        action="admin_manage",
        resource_id="admin-portal",
        is_verified_owner=True,
    )
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    return session


def record_admin_audit(
    session: dict[str, Any],
    action: str,
    target_id: str,
    details: str = "",
) -> dict[str, Any]:
    entry = {
        "audit_id": f"aud-{uuid.uuid4().hex[:10]}",
        "actor_id": session["user"]["user_id"],
        "action": action,
        "target_id": target_id,
        "ip_address": session.get("ip_address", "unknown"),
        "details": details,
        "timestamp": now_epoch(),
    }
    store.write_admin_audit(entry)
    log_event(logger, "admin_audit", action=action, target_id=target_id, actor_id=entry["actor_id"])
    return entry
