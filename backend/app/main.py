"""Help&Serve Production FastAPI Application (AWS Lambda via Mangum + Local Uvicorn)."""
import re
import secrets
import uuid
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum
from pydantic import BaseModel, ConfigDict, Field

from .cedar_authz import check_cedar_policy
from .config import (
    ALLOWED_UPLOAD_CONTENT_TYPES,
    CORS_ALLOW_ORIGIN_REGEX,
    CORS_ALLOW_ORIGINS,
    FREE_AUTH_MODE,
    LOCAL_MODE,
    MAX_OTP_ATTEMPTS,
    MAX_UPLOAD_BYTES,
    OTP_EXPIRY_SECONDS,
    OTP_PER_IP_1H_LIMIT,
    OTP_PER_PHONE_15M_LIMIT,
    RESERVATION_WINDOW_SECONDS,
    SHELF_LIFE_SECONDS,
    SMS_DELIVERY_MODE,
    TTL_ARCHIVE_SECONDS,
    current_week_key,
    now_epoch,
    today_930pm_ist_epoch,
)
from .db import ConditionalCheckFailed, hash_otp, haversine_km, store
from .logging_utils import get_logger, log_event
from .main_deps import get_current_session, get_optional_session
from .notifications import send_otp_email, send_otp_sms, send_push_notification
from .routers.admin_routes import router as admin_router
from .routers.pwa_routes import router as pwa_router
from .scheduler import run_waterfall_tick
from .security import is_owner_admin, sign_jwt_payload
from .strands_agent import run_support_agent, run_vision_gate

logger = get_logger("helpandserve.api")

app = FastAPI(
    title="Help&Serve API",
    version="2.0.0",
    description="Production 2-Phase Surplus Food Rescue & Anti-Scam Network on AWS",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOW_ORIGINS,
    allow_origin_regex=CORS_ALLOW_ORIGIN_REGEX,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = "default-src 'self'"
    return response


app.include_router(pwa_router)
app.include_router(admin_router)


# ---------------------------------------------------------------------------
# Strict Pydantic v2 Schemas (extra="forbid")
# ---------------------------------------------------------------------------
class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RequestOtpRequest(StrictModel):
    phone: str = Field(default="", max_length=24)
    email: str = Field(default="", max_length=120)
    name: str = Field(default="", max_length=80)
    area: str = Field(default="Coimbatore", max_length=80)
    accepted_dpdp_consent: bool = False


class VerifyOtpRequest(StrictModel):
    phone: str = Field(default="", max_length=24)
    email: str = Field(default="", max_length=120)
    otp: str = Field(min_length=6, max_length=6)


class SwitchRoleRequest(StrictModel):
    role: str = Field(pattern="^(BUYER|PROVIDER|NGO|RUNNER|ADMIN)$")


class FcmTokenRequest(StrictModel):
    fcm_token: str = Field(min_length=8, max_length=512)


class ProviderApplicationRequest(StrictModel):
    store_name: str = Field(min_length=2, max_length=120)
    cuisine: str = Field(default="Bakery & Cafe", max_length=80)
    address: str = Field(default="", max_length=200)
    area: str = Field(min_length=2, max_length=100)
    lat: float = Field(default=11.0168, ge=-90.0, le=90.0)
    lng: float = Field(default=76.9558, ge=-180.0, le=180.0)
    fssai_number: str = Field(min_length=14, max_length=20)
    fssai_doc_s3_key: str = Field(default="", max_length=300)
    store_photo_url: str = Field(default="", max_length=500)
    store_photo_s3_key: str = Field(default="", max_length=300)
    menu_scan_s3_key: str = Field(default="", max_length=300)
    initial_item_name: str = Field(default="Daily Surplus Box", min_length=2, max_length=120)
    initial_item_category: str = Field(default="BAKERY", pattern="^(HOT_MEAL|BAKERY)$")
    initial_item_mrp: int = Field(default=300, ge=50, le=10000)
    initial_item_dietary: str = Field(default="Pure Veg", pattern="^(Pure Veg|Jain|Eggless|Non-Veg)$")


class NgoApplicationRequest(StrictModel):
    org_name: str = Field(min_length=2, max_length=120)
    area: str = Field(min_length=2, max_length=100)
    ngo_license_id: str = Field(min_length=5, max_length=80)
    ngo_doc_s3_key: str = Field(default="", max_length=300)


class PresignRequest(StrictModel):
    purpose: str = Field(
        pattern="^(food_photo|packed_today|menu_scan|fssai_doc|fssai_license|store_photo|ngo_doc|ngo_license|complaint_evidence)$"
    )
    filename: str = Field(min_length=1, max_length=120)
    content_type: str = Field(default="image/jpeg", max_length=40)
    file_size_bytes: int = Field(default=1024, ge=1, le=MAX_UPLOAD_BYTES)


class CreateBoxRequest(StrictModel):
    item_id: str = Field(min_length=1, max_length=64)
    price: int = Field(ge=1, le=10000)
    dietary_tag: str = Field(pattern="^(Pure Veg|Jain|Eggless|Non-Veg)$")
    box_type: str = Field(default="TRANSPARENT", pattern="^(TRANSPARENT|MYSTERY)$")
    allergens: list[str] = Field(default_factory=list, max_length=10)
    cooked_hours_ago: float = Field(default=1.0, ge=0.0, le=24.0)
    packed_photo_s3_key: str = Field(default="", max_length=300)
    packed_photo_b64: str | None = None


class ReserveRequest(StrictModel):
    quantity: int = Field(default=1, ge=1, le=5)


class ReleaseOtpRequest(StrictModel):
    otp: str = Field(min_length=4, max_length=6)


class InspectOrderRequest(StrictModel):
    accepted_disclaimer: bool
    rating: int = Field(default=5, ge=1, le=5)
    comment: str = Field(default="", max_length=500)
    complaint_reason: str | None = Field(default=None, max_length=120)
    complaint_photo_s3_key: str = Field(default="", max_length=300)


class AssistantChatRequest(StrictModel):
    message: str = Field(min_length=1, max_length=1000)
    history: list[dict[str, str]] = Field(default_factory=list, max_length=12)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "Help&Serve", "now_ist": now_epoch()}


# ---------------------------------------------------------------------------
# Production Auth: Phone / Email OTP + Rate Limiting + Strict Role Default
# ---------------------------------------------------------------------------
def _normalize_phone(phone: str) -> str:
    cleaned = re.sub(r"[\s\-()]", "", phone.strip())
    if re.fullmatch(r"0\d{10}", cleaned):
        cleaned = f"+91{cleaned[1:]}"
    elif re.fullmatch(r"91\d{10}", cleaned):
        cleaned = f"+{cleaned}"
    elif re.fullmatch(r"\d{10}", cleaned):
        cleaned = f"+91{cleaned}"
    if not re.fullmatch(r"\+\d{10,15}", cleaned):
        raise HTTPException(status_code=400, detail="Enter a valid 10-digit Indian mobile number.")
    return cleaned


def _extract_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.post("/api/auth/request-otp")
def request_otp(req: RequestOtpRequest, request: Request) -> dict[str, Any]:
    ip = _extract_ip(request)
    if not store.check_and_increment_rate_limit(f"otp:ip:{ip}", OTP_PER_IP_1H_LIMIT, 3600):
        raise HTTPException(status_code=429, detail="Too many OTP requests from this IP. Try again in 1 hour.")

    phone = _normalize_phone(req.phone) if req.phone.strip() else ""
    email = req.email.strip().lower() if req.email.strip() else ""

    if not phone and not (FREE_AUTH_MODE and email):
        raise HTTPException(status_code=400, detail="Provide a valid phone number" + (" or email." if FREE_AUTH_MODE else "."))

    identity_key = phone or email
    if not store.check_and_increment_rate_limit(f"otp:id:{identity_key}", OTP_PER_PHONE_15M_LIMIT, 900):
        raise HTTPException(status_code=429, detail="OTP limit exceeded (max 3 per 15 mins). Wait before retrying.")

    user = store.get_user_by_phone(phone) if phone else store.get_user_by_email(email)
    if not user:
        if not req.accepted_dpdp_consent:
            raise HTTPException(status_code=400, detail="Privacy Policy and Terms consent is required to register.")
        user = {
            "user_id": f"usr-{uuid.uuid4().hex[:8]}",
            "name": req.name.strip() or "Help&Serve Member",
            "phone": phone,
            "email": email,
            "roles": ["BUYER"],  # Strict backend default: never trust client-sent role
            "area": req.area.strip() or "Coimbatore",
            "fssai_or_ngo_license": "",
            "fssai_verified": False,
            "trust_score": 85,
            "avg_rating": 0,
            "review_count": 0,
            "followed_vendors": [],
            "weekly_pickup_count": 0,
            "week_key": current_week_key(),
            "dpdp_consent_at": now_epoch(),
            "status": "ACTIVE",
        }

    otp = f"{secrets.randbelow(900000) + 100000}"
    user["otp_hash"] = hash_otp(otp)
    user["otp_expires"] = now_epoch() + OTP_EXPIRY_SECONDS
    user["otp_attempts"] = 0
    store.put_user(user)

    sms_res: dict[str, Any] | bool = True
    if phone:
        sms_res = send_otp_sms(phone, otp)
    else:
        send_otp_email(email, otp)

    delivered = sms_res.get("delivered", True) if isinstance(sms_res, dict) else bool(sms_res)
    is_sandbox_fallback = (
        bool(phone)
        and not LOCAL_MODE
        and (SMS_DELIVERY_MODE != "live-dlt" or not delivered)
    )

    log_event(
        logger,
        "otp_dispatched",
        phone=phone,
        email=email,
        ip=ip,
        delivery_mode="sandbox" if is_sandbox_fallback else "live",
    )
    resp: dict[str, Any] = {
        "sent": True,
        "channel": "sms" if phone else "email",
        "delivery_mode": "sandbox" if is_sandbox_fallback else ("local" if LOCAL_MODE else "live"),
        "expires_in_seconds": OTP_EXPIRY_SECONDS,
        "message": (
            "AWS SNS SMS Sandbox active: enter the Sandbox Verification Code shown below."
            if is_sandbox_fallback
            else "Verification code sent. Valid for 5 minutes."
        ),
    }
    if is_sandbox_fallback:
        resp["sandbox_otp"] = otp
    return resp


@app.post("/api/auth/verify-otp")
def verify_otp(req: VerifyOtpRequest) -> dict[str, Any]:
    phone = _normalize_phone(req.phone) if req.phone.strip() else ""
    email = req.email.strip().lower() if req.email.strip() else ""
    if not phone and not (FREE_AUTH_MODE and email):
        raise HTTPException(status_code=400, detail="Phone or email is required.")

    user = store.get_user_by_phone(phone) if phone else store.get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="Account not found. Request OTP first.")

    now = now_epoch()
    attempts = int(user.get("otp_attempts", 0))
    if attempts >= MAX_OTP_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Maximum failed OTP attempts reached. Request a new OTP.")

    expected_hash = user.get("otp_hash", "")
    otp_expires = int(user.get("otp_expires", 0))
    if not expected_hash or otp_expires < now:
        raise HTTPException(status_code=401, detail="OTP expired. Request a new code.")

    if hash_otp(req.otp.strip()) != expected_hash:
        user["otp_attempts"] = attempts + 1
        if user["otp_attempts"] >= MAX_OTP_ATTEMPTS:
            user["otp_hash"] = ""
            user["otp_expires"] = 0
        store.put_user(user)
        raise HTTPException(status_code=401, detail="Invalid OTP code.")

    user["otp_hash"] = ""
    user["otp_expires"] = 0
    user["otp_attempts"] = 0

    owner = is_owner_admin(phone=user.get("phone"), email=user.get("email"))
    groups = ["Admins"] if owner else []
    if owner:
        if "ADMIN" not in user.get("roles", []):
            user.setdefault("roles", ["BUYER"]).append("ADMIN")
    else:
        user["roles"] = [r for r in user.get("roles", ["BUYER"]) if r != "ADMIN"] or ["BUYER"]

    store.put_user(user)

    active_role = "BUYER"
    token = sign_jwt_payload(
        {
            "user_id": user["user_id"],
            "active_role": active_role,
            "cognito:groups": groups,
            "iat": now,
            "exp": now + 24 * 3600,
        }
    )
    safe_user = {k: v for k, v in user.items() if k not in ("otp_hash", "otp_expires", "otp_attempts")}
    return {"token": token, "active_role": active_role, "cognito_groups": groups, "user": safe_user}


@app.post("/api/auth/switch-role")
def switch_role(req: SwitchRoleRequest, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    user = session["user"]
    target_role = req.role
    if target_role == "ADMIN":
        if not is_owner_admin(phone=user.get("phone"), email=user.get("email")) or "ADMIN" not in user.get("roles", []):
            raise HTTPException(status_code=403, detail="Forbidden: Admin role restricted to verified owner.")
    elif target_role not in user.get("roles", []):
        raise HTTPException(status_code=403, detail=f"Role '{target_role}' not approved for this account.")

    owner = is_owner_admin(phone=user.get("phone"), email=user.get("email"))
    groups = ["Admins"] if (owner and "ADMIN" in user.get("roles", [])) else []
    now = now_epoch()
    token = sign_jwt_payload(
        {
            "user_id": user["user_id"],
            "active_role": target_role,
            "cognito:groups": groups,
            "iat": now,
            "exp": now + 24 * 3600,
        }
    )
    return {"token": token, "active_role": target_role, "cognito_groups": groups, "user": user}


@app.get("/api/me")
def get_me(session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    u = {k: v for k, v in session["user"].items() if k not in ("otp_hash", "otp_expires", "otp_attempts")}
    return {
        "user": u,
        "active_role": session["active_role"],
        "cognito_groups": session["cognito_groups"],
    }


@app.post("/api/me/fcm-token")
def register_fcm_token(req: FcmTokenRequest, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, bool]:
    user = session["user"]
    user["fcm_token"] = req.fcm_token
    store.put_user(user)
    return {"registered": True}


@app.delete("/api/me")
def delete_my_account(session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    """DPDP Act & Google Play Store mandatory self-service account & personal data deletion."""
    store.anonymize_and_delete_user(session["user"])
    log_event(logger, "user_account_deleted", user_id=session["user"]["user_id"])
    return {"deleted": True, "message": "Account and personal data deleted/anonymized."}


# ---------------------------------------------------------------------------
# Role Applications (Provider FSSAI, NGO License, Volunteer Runner)
# ---------------------------------------------------------------------------
@app.post("/api/applications/provider")
def apply_provider(
    req: ProviderApplicationRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    fssai_clean = re.sub(r"\s+", "", req.fssai_number)
    if not re.fullmatch(r"\d{14}", fssai_clean):
        raise HTTPException(status_code=400, detail="FSSAI Registration ID must be exactly 14 digits.")

    user = session["user"]
    user["name"] = req.store_name.strip()
    user["cuisine"] = req.cuisine.strip()
    user["address"] = req.address.strip()
    user["area"] = req.area.strip()
    user["lat"] = req.lat
    user["lng"] = req.lng
    user["fssai_or_ngo_license"] = f"FSSAI-{fssai_clean}"
    user["fssai_doc_s3_key"] = req.fssai_doc_s3_key
    user["store_photo_s3_key"] = req.store_photo_s3_key
    if req.store_photo_url or req.store_photo_s3_key:
        user["store_image_url"] = req.store_photo_url or req.store_photo_s3_key
    user["fssai_verified"] = False
    user["status"] = "PENDING_APPROVAL"
    store.put_user(user)

    menu_item = {
        "vendor_id": user["user_id"],
        "item_id": f"menu-{uuid.uuid4().hex[:6]}",
        "item_name": req.initial_item_name.strip(),
        "category": req.initial_item_category,
        "locked_mrp": req.initial_item_mrp,
        "dietary_tag": req.initial_item_dietary,
        "menu_scan_s3_key": req.menu_scan_s3_key,
    }
    store.put_menu_item(menu_item)

    ticket = {
        "ticket_id": f"app-prov-{uuid.uuid4().hex[:8]}",
        "ticket_type": "PROVIDER_APPLICATION",
        "box_id": "",
        "vendor_id": user["user_id"],
        "vendor_name": user["name"],
        "order_id": "",
        "ratings": {},
        "comment": f"Store '{user['name']}' ({user['area']}) applied with FSSAI-{fssai_clean} & menu '{menu_item['item_name']}' (MRP ₹{menu_item['locked_mrp']}).",
        "complaint_photo_s3_key": req.fssai_doc_s3_key or req.store_photo_s3_key or req.menu_scan_s3_key,
        "fssai_doc_s3_key": req.fssai_doc_s3_key,
        "store_photo_s3_key": req.store_photo_s3_key,
        "ai_flags": ["fssai_pending_owner_approval"],
        "admin_decision": "PENDING",
        "created_at": now_epoch(),
    }
    store.put_review(ticket)
    return {"status": "PENDING_APPROVAL", "menu_item": menu_item, "application_ticket": ticket}


@app.post("/api/applications/ngo")
def apply_ngo(
    req: NgoApplicationRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    user = session["user"]
    user["name"] = req.org_name.strip()
    user["area"] = req.area.strip()
    user["fssai_or_ngo_license"] = req.ngo_license_id.strip()
    user["fssai_verified"] = False
    user["status"] = "PENDING_APPROVAL"
    store.put_user(user)

    ticket = {
        "ticket_id": f"app-ngo-{uuid.uuid4().hex[:8]}",
        "ticket_type": "NGO_APPLICATION",
        "box_id": "",
        "vendor_id": user["user_id"],
        "vendor_name": user["name"],
        "order_id": "",
        "ratings": {},
        "comment": f"NGO '{user['name']}' ({user['area']}) applied with license '{user['fssai_or_ngo_license']}'.",
        "complaint_photo_s3_key": req.ngo_doc_s3_key,
        "ai_flags": ["ngo_pending_owner_approval"],
        "admin_decision": "PENDING",
        "created_at": now_epoch(),
    }
    store.put_review(ticket)
    return {"status": "PENDING_APPROVAL", "application_ticket": ticket}


@app.post("/api/applications/runner")
def register_volunteer_runner(session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    user = session["user"]
    if "RUNNER" not in user.get("roles", []):
        user.setdefault("roles", ["BUYER"]).append("RUNNER")
    store.put_user(user)
    return {"roles": user["roles"], "cedar_quota": {"max_boxes_per_pickup": 2, "max_runs_per_week": 4}}


# ---------------------------------------------------------------------------
# MenuCatalog & Hardened S3 Presigned POST Uploads (60s, <=5MB)
# ---------------------------------------------------------------------------
@app.get("/api/menu")
def get_menu(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    if session["active_role"] != "PROVIDER":
        raise HTTPException(status_code=403, detail="Only approved Providers can view their locked MenuCatalog.")
    return store.list_menu(session["user"]["user_id"])


@app.post("/api/uploads/presign")
def presign_upload(req: PresignRequest, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    if req.content_type not in ALLOWED_UPLOAD_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail=f"Allowed MIME types: {ALLOWED_UPLOAD_CONTENT_TYPES}")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", req.filename)
    s3_key = f"{req.purpose}/{session['user']['user_id']}/{uuid.uuid4().hex[:8]}_{safe_name}"
    return store.create_presigned_upload(s3_key, req.content_type)


# ---------------------------------------------------------------------------
# FoodBoxes: Multi-City Geolocation Discovery, Listing, Reserve & OTP Release
# ---------------------------------------------------------------------------
@app.get("/api/boxes")
def list_boxes(
    phase: str | None = None,
    dietary_tag: str | None = None,
    area: str | None = None,
    lat: float | None = None,
    lng: float | None = None,
    radius_km: float = 25.0,
) -> dict[str, Any]:
    run_waterfall_tick()
    boxes = store.list_boxes()
    if phase:
        boxes = [b for b in boxes if b["phase"] == phase]
    if dietary_tag and dietary_tag != "ALL":
        boxes = [b for b in boxes if b["dietary_tag"] == dietary_tag]
    if area:
        q = area.strip().lower()
        boxes = [b for b in boxes if q in (b.get("area") or "").lower()]

    vendor_cache: dict[str, dict[str, Any] | None] = {}
    filtered_boxes = []
    for b in boxes:
        vid = b.get("vendor_id", "")
        if vid not in vendor_cache:
            vendor_cache[vid] = store.get_user(vid)
        v = vendor_cache[vid] or {}
        v_lat = float(b.get("vendor_lat") or v.get("lat") or 0.0)
        v_lng = float(b.get("vendor_lng") or v.get("lng") or 0.0)
        dist_km = haversine_km(lat, lng, v_lat, v_lng) if (lat is not None and lng is not None and v_lat and v_lng) else None

        if dist_km is not None and dist_km > radius_km:
            continue

        b["vendor_rating"] = v.get("avg_rating", 0)
        b["vendor_review_count"] = int(v.get("review_count", 0))
        b["vendor_cuisine"] = v.get("cuisine", "Bakery & Cafe")
        b["vendor_fssai_verified"] = bool(v.get("fssai_verified", False))
        b["store_image_url"] = v.get("store_image_url", "")
        b["vendor_lat"] = v_lat
        b["vendor_lng"] = v_lng
        if dist_km is not None:
            b["distance_km"] = dist_km
        b.setdefault("box_type", "TRANSPARENT")
        b.setdefault("allergens", [])
        b.setdefault("image_url", "")
        filtered_boxes.append(b)

    if lat is not None and lng is not None:
        filtered_boxes.sort(key=lambda x: x.get("distance_km", 9999.0))

    return {"boxes": filtered_boxes, "now_epoch": now_epoch(), "phase2_cutoff_epoch": today_930pm_ist_epoch()}


@app.post("/api/boxes")
def create_box(req: CreateBoxRequest, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    user = session["user"]
    role = session["active_role"]
    allowed, reason = check_cedar_policy(user, role, "list_box")
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    menu_item = store.get_menu_item(user["user_id"], req.item_id)
    if not menu_item:
        raise HTTPException(status_code=404, detail="Menu item not found in locked MenuCatalog.")

    mrp = int(menu_item["locked_mrp"])
    min_price = round(mrp * 0.20)
    max_price = round(mrp * 0.40)
    if not (min_price <= req.price <= max_price):
        raise HTTPException(
            status_code=400,
            detail=f"PriceLock Violation: Price Rs {req.price} must be 60-80% off locked MRP Rs {mrp} (Rs {min_price}-Rs {max_price}).",
        )

    now = now_epoch()
    cooked_at = now - int(req.cooked_hours_ago * 3600)
    shelf_life = SHELF_LIFE_SECONDS.get(menu_item["category"], 4 * 3600)
    expires_at = cooked_at + shelf_life
    if expires_at <= now:
        raise HTTPException(
            status_code=400,
            detail=f"Food Safety Cutoff: {menu_item['category']} older than {shelf_life // 3600}h cannot be listed.",
        )

    ai_result = run_vision_gate(
        req.packed_photo_b64,
        menu_item["item_name"],
        req.dietary_tag,
        user_id=user["user_id"],
    )
    status = "PENDING_REVIEW" if ai_result.get("flagged") else "AVAILABLE"

    p2 = today_930pm_ist_epoch()
    if p2 <= now:
        p2 = now + 3600

    box_id = f"box-{uuid.uuid4().hex[:8]}"
    box = {
        "box_id": box_id,
        "vendor_id": user["user_id"],
        "vendor_name": user["name"],
        "area": user.get("area", "Coimbatore"),
        "vendor_lat": user.get("lat", 0.0),
        "vendor_lng": user.get("lng", 0.0),
        "item_id": menu_item["item_id"],
        "item_name": menu_item["item_name"],
        "category": menu_item["category"],
        "dietary_tag": req.dietary_tag,
        "box_type": req.box_type,
        "allergens": [a.strip() for a in req.allergens if a.strip()],
        "image_url": menu_item.get("image_url", ""),
        "cooked_at": cooked_at,
        "locked_mrp": mrp,
        "price": req.price,
        "discount_pct": round((1 - (req.price / mrp)) * 100),
        "phase": "PHASE_1",
        "status": status,
        "reserved_by": None,
        "reservation_expires": 0,
        "pickup_otp_hash": None,
        "phase2_at": p2,
        "expires_at": expires_at,
        "packed_photo_s3_key": req.packed_photo_s3_key,
        "ai_check": ai_result,
        "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
    }
    store.put_box(box)

    if status == "PENDING_REVIEW":
        ticket = {
            "ticket_id": f"tkt-{uuid.uuid4().hex[:8]}",
            "ticket_type": "AI_VISION_FLAG",
            "box_id": box_id,
            "vendor_id": user["user_id"],
            "vendor_name": user["name"],
            "order_id": "",
            "ratings": {},
            "comment": ai_result.get("summary", "Flagged by VisionGate"),
            "complaint_photo_s3_key": req.packed_photo_s3_key,
            "ai_flags": ai_result.get("issues", []),
            "admin_decision": "PENDING",
            "created_at": now,
        }
        store.put_review(ticket)

    return {"box": box, "ai_check": ai_result}


@app.post("/api/boxes/{box_id}/reserve")
def reserve_phase1_box(box_id: str, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    run_waterfall_tick()
    user = session["user"]
    role = session["active_role"]
    allowed, reason = check_cedar_policy(user, role, "reserve_phase1", resource_id=box_id)
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    now = now_epoch()
    otp = f"{secrets.randbelow(9000) + 1000}"
    expires_ts = now + RESERVATION_WINDOW_SECONDS

    try:
        updated = store.reserve_box_atomic(
            box_id=box_id,
            buyer_id=user["user_id"],
            expected_phase="PHASE_1",
            otp_hash=hash_otp(otp),
            now_ts=now,
            expires_ts=expires_ts,
        )
    except ConditionalCheckFailed as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    vendor = store.get_user(updated["vendor_id"])
    if vendor:
        send_push_notification(
            vendor.get("fcm_token"),
            "New Counter Reservation",
            f"{updated['item_name']} reserved for 20 minutes.",
        )

    return {
        "box": updated,
        "pickup_otp": otp,
        "reservation_expires": expires_ts,
        "note": "Pay store directly after on-spot inspection. Reservation expires in 20 minutes.",
    }


@app.post("/api/boxes/{box_id}/claim-phase2")
def claim_phase2_box(
    box_id: str,
    req: ReserveRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    run_waterfall_tick()
    user = session["user"]
    role = session["active_role"]
    allowed, reason = check_cedar_policy(user, role, "claim_phase2", resource_id=box_id, quantity=req.quantity)
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    now = now_epoch()
    otp = f"{secrets.randbelow(9000) + 1000}"
    expires_ts = now + RESERVATION_WINDOW_SECONDS

    try:
        updated = store.reserve_box_atomic(
            box_id=box_id,
            buyer_id=user["user_id"],
            expected_phase="PHASE_2",
            otp_hash=hash_otp(otp),
            now_ts=now,
            expires_ts=expires_ts,
        )
    except ConditionalCheckFailed as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    return {"box": updated, "pickup_otp": otp, "reservation_expires": expires_ts}


@app.post("/api/boxes/{box_id}/release-otp")
def provider_release_otp(
    box_id: str,
    req: ReleaseOtpRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    if session["active_role"] != "PROVIDER":
        raise HTTPException(status_code=403, detail="Only Provider can verify pickup OTP and release parcels.")

    box = store.get_box(box_id)
    if not box or box["status"] != "RESERVED":
        raise HTTPException(status_code=400, detail="Box is not currently reserved.")
    if box.get("pickup_otp_hash") != hash_otp(req.otp.strip()):
        raise HTTPException(status_code=400, detail="Invalid pickup OTP.")

    now = now_epoch()
    claimer_id = box["reserved_by"]
    claimer = store.get_user(claimer_id)
    handover_type = "BUYER_STORE_PAYMENT" if box["phase"] == "PHASE_1" else "NGO_OTP"

    box["status"] = "PICKED_UP"
    store.put_box(box)

    if box["phase"] == "PHASE_2" and claimer and "RUNNER" in claimer.get("roles", []):
        store.increment_runner_pickup(claimer_id, current_week_key())

    order = {
        "order_id": f"ord-{uuid.uuid4().hex[:8]}",
        "box_id": box_id,
        "vendor_id": box["vendor_id"],
        "vendor_name": box.get("vendor_name", ""),
        "item_name": box.get("item_name", ""),
        "price": box["price"],
        "phase": box["phase"],
        "claimer_id": claimer_id,
        "handover_type": handover_type,
        "inspection_confirmed": False,
        "otp_verified": True,
        "handover_verified": False,
        "ephemeral_ai_result": None,
        "created_at": now,
    }
    store.put_order(order)
    return {"box": box, "order": order}


@app.get("/api/orders")
def list_orders(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    orders = store.list_orders()
    uid = session["user"]["user_id"]
    role = session["active_role"]
    if role == "PROVIDER":
        return [o for o in orders if o["vendor_id"] == uid]
    return [o for o in orders if o["claimer_id"] == uid]


@app.get("/api/coupons")
def list_coupons(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    return store.list_coupons(session["user"]["user_id"])


@app.post("/api/care-ai/chat")
@app.post("/api/assistant/chat")
def care_ai_chat(
    req: AssistantChatRequest,
    request: Request,
    session: dict[str, Any] | None = Depends(get_optional_session),
) -> dict[str, Any]:
    run_waterfall_tick()
    ip = _extract_ip(request)
    boxes = store.list_boxes()
    if session:
        uid = session["user"]["user_id"]
        role = session["active_role"]
        all_orders = store.list_orders()
        user_orders = [o for o in all_orders if o["claimer_id"] == uid or o["vendor_id"] == uid]
        coupons = store.list_coupons(uid)
        chat_user = session["user"]
    else:
        role = "GUEST"
        user_orders = []
        coupons = []
        chat_user = {"user_id": f"guest:{ip}", "name": "Guest"}

    return run_support_agent(
        message=req.message.strip(),
        user=chat_user,
        active_role=role,
        boxes=boxes,
        orders=user_orders,
        coupons=coupons,
        history=req.history,
    )


handler = Mangum(app)
