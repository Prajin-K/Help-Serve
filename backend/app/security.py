"""Zero-Trust Security: SSM Owner Admin Resolution, Auth Tokens, and Rate Limiting."""
import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any

import boto3

from .config import ADMIN_EMAIL_SSM_PATH, ADMIN_PHONE_SSM_PATH, AWS_REGION, FREE_AUTH_MODE, LOCAL_MODE, TOKEN_SECRET
from .logging_utils import get_logger, log_event

logger = get_logger("helpandserve.security")

_SSM_CACHE: dict[str, tuple[str, float]] = {}
_CACHE_TTL_SECONDS = 300


def _read_ssm_secret(param_name: str) -> str:
    if not param_name:
        return ""
    now = time.time()
    cached = _SSM_CACHE.get(param_name)
    if cached and (now - cached[1]) < _CACHE_TTL_SECONDS:
        return cached[0]

    if LOCAL_MODE:
        # Local/test override only via explicit env var, never hardcoded in source
        if param_name == ADMIN_PHONE_SSM_PATH:
            val = os.getenv("TEST_ADMIN_PHONE", "")
        elif param_name == ADMIN_EMAIL_SSM_PATH:
            val = os.getenv("TEST_ADMIN_EMAIL", "")
        else:
            val = ""
        _SSM_CACHE[param_name] = (val, now)
        return val

    try:
        ssm = boto3.client("ssm", region_name=AWS_REGION)
        resp = ssm.get_parameter(Name=param_name, WithDecryption=True)
        val = resp["Parameter"]["Value"].strip()
        _SSM_CACHE[param_name] = (val, now)
        return val
    except Exception as exc:
        log_event(logger, "ssm_get_parameter_failed", param=param_name, error=type(exc).__name__)
        return ""


def get_owner_admin_phone() -> str:
    return _read_ssm_secret(ADMIN_PHONE_SSM_PATH)


def get_owner_admin_email() -> str:
    return _read_ssm_secret(ADMIN_EMAIL_SSM_PATH).lower()


def is_owner_admin(phone: str | None = None, email: str | None = None) -> bool:
    """Strictly verify identity against AWS SSM Parameter Store owner secret."""
    owner_phone = get_owner_admin_phone()
    if phone and owner_phone and hmac.compare_digest(phone.strip(), owner_phone):
        return True
    if FREE_AUTH_MODE and email:
        owner_email = get_owner_admin_email()
        if owner_email and hmac.compare_digest(email.strip().lower(), owner_email):
            return True
    return False


def clear_ssm_cache() -> None:
    _SSM_CACHE.clear()


def sign_jwt_payload(payload: dict[str, Any]) -> str:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("utf-8")
    sig = hmac.new(TOKEN_SECRET.encode("utf-8"), b64.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_jwt_payload(token: str) -> dict[str, Any]:
    b64, sig = token.split(".", 1)
    expected = hmac.new(TOKEN_SECRET.encode("utf-8"), b64.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise ValueError("Invalid token signature")
    claims = json.loads(base64.urlsafe_b64decode(b64.encode("utf-8")).decode("utf-8"))
    exp = int(claims.get("exp", 0))
    if exp and exp < int(time.time()):
        raise ValueError("Token expired")
    return claims
