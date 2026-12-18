"""Shared auth session dependency to avoid circular imports between main.py and routers."""
import base64
import hashlib
import hmac
import json
import os
from typing import Any

from fastapi import Header, HTTPException

from .db import store

TOKEN_SECRET = os.getenv("DEMO_TOKEN_SECRET", "help-and-serve-hackathon-secret-2026")


def sign_token(payload: dict[str, Any]) -> str:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("utf-8")
    sig = hmac.new(TOKEN_SECRET.encode("utf-8"), b64.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_token(token: str) -> dict[str, Any]:
    try:
        b64, sig = token.split(".", 1)
        expected = hmac.new(TOKEN_SECRET.encode("utf-8"), b64.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("Invalid signature")
        return json.loads(base64.urlsafe_b64decode(b64.encode("utf-8")).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired auth token") from exc


def get_current_session(
    authorization: str | None = Header(default=None),
    x_demo_token: str | None = Header(default=None),
) -> dict[str, Any]:
    raw_token = x_demo_token
    if not raw_token and authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    if not raw_token:
        raise HTTPException(status_code=401, detail="Authentication required")
    claims = verify_token(raw_token)
    user = store.get_user(claims["user_id"])
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return {"user": user, "active_role": claims["active_role"]}
