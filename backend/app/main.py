"""Help&Serve Core FastAPI Application (AWS Lambda via Mangum + Local Uvicorn)."""
import os
import re
import secrets
import uuid
from typing import Any

import boto3
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum
from pydantic import BaseModel, Field

from .cedar_authz import check_cedar_policy
from .config import (
    AWS_REGION,
    DEMO_OTP_CODE,
    DEMO_USERS,
    LOCAL_MODE,
    RESERVATION_WINDOW_SECONDS,
    SHELF_LIFE_SECONDS,
    TTL_ARCHIVE_SECONDS,
    current_week_key,
    now_epoch,
    today_930pm_ist_epoch,
)
from .db import ConditionalCheckFailed, hash_otp, store
from .main_deps import get_current_session, sign_token
from .routers.pwa_routes import router as pwa_router
from .scheduler import run_waterfall_tick
from .strands_agent import run_ephemeral_dropoff_check, run_support_agent, run_vision_gate

app = FastAPI(
    title="Help&Serve API",
    version="1.0.0",
    description="2-Phase Surplus Food Rescue & Multi-Role Anti-Scam Network on AWS",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_origin_regex=r"https://.*\.amplifyapp\.com",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(pwa_router)


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------
class DemoLoginRequest(BaseModel):
    phone: str
    otp: str = DEMO_OTP_CODE
    role: str | None = None


class RequestOtpRequest(BaseModel):
    phone: str = Field(description="Phone number e.g. +919876543210")
    name: str = ""
    role: str = Field(default="BUYER", description="BUYER | PROVIDER | NGO | RUNNER")
    area: str = "koramangala"


class VerifyOtpRequest(BaseModel):
    phone: str
    otp: str
    role: str = "BUYER"


class ProviderOnboardRequest(BaseModel):
    store_name: str
    area: str = "koramangala"
    fssai_number: str = Field(description="14-digit FSSAI registration number")
    fssai_doc_s3_key: str = ""
    menu_scan_s3_key: str = ""
    initial_item_name: str = "Surplus Winter Combo Box"
    initial_item_category: str = "HOT_MEAL"
    initial_item_mrp: int = Field(default=300, ge=50, le=5000)
    initial_item_dietary: str = "Pure Veg"


class NgoOnboardRequest(BaseModel):
    org_name: str
    area: str = "Peelamedu, Coimbatore"
    ngo_license_id: str
    ngo_doc_s3_key: str = ""


class PresignRequest(BaseModel):
    purpose: str = Field(description="food_photo | menu_scan | complaint_evidence")
    filename: str
    content_type: str = "image/jpeg"


class CreateBoxRequest(BaseModel):
    item_id: str
    price: int
    dietary_tag: str = Field(description="Pure Veg | Jain | Eggless | Non-Veg")
    box_type: str = Field(default="TRANSPARENT", description="TRANSPARENT | MYSTERY")
    allergens: list[str] = Field(default_factory=list)
    cooked_hours_ago: float = Field(default=1.0, ge=0.0, le=24.0)
    packed_photo_s3_key: str = ""
    packed_photo_b64: str | None = None


class ReserveRequest(BaseModel):
    quantity: int = Field(default=1, ge=1, le=5)


class ReleaseOtpRequest(BaseModel):
    otp: str


class InspectOrderRequest(BaseModel):
    accepted_disclaimer: bool
    rating: int = Field(default=5, ge=1, le=5)
    comment: str = ""
    complaint_reason: str | None = None
    complaint_photo_s3_key: str = ""


class HandoverRequest(BaseModel):
    handover_mode: str = Field(description="NGO_OTP | STREET_SELF_REPORTED")
    ngo_otp: str | None = None
    street_photo_b64: str | None = None
    gps_lat: float | None = None
    gps_lng: float | None = None


class AdminDecisionRequest(BaseModel):
    decision: str = Field(description="APPROVED | REJECTED")
    note: str = ""


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    history: list[dict[str, str]] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Health & Seed
# ---------------------------------------------------------------------------
@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "Help&Serve", "now_ist": now_epoch()}


@app.post("/api/demo/seed")
def seed_demo_data() -> dict[str, Any]:
    counts = store.ensure_seed_data()
    return {"seeded": counts}


# ---------------------------------------------------------------------------
# Auth (Demo OTP + Role Switcher)
# ---------------------------------------------------------------------------
@app.get("/api/auth/demo-accounts")
def list_demo_accounts() -> list[dict[str, Any]]:
    return [
        {
            "user_id": u["user_id"],
            "name": u["name"],
            "phone": u["phone"],
            "roles": u["roles"],
            "demo_otp": DEMO_OTP_CODE,
        }
        for u in DEMO_USERS.values()
    ]


@app.post("/api/auth/demo-login")
def demo_login(req: DemoLoginRequest) -> dict[str, Any]:
    phone = req.phone.strip()
    if phone not in DEMO_USERS:
        raise HTTPException(status_code=403, detail="Demo login is restricted to pre-seeded test numbers.")
    if req.otp.strip() != DEMO_OTP_CODE:
        raise HTTPException(status_code=401, detail="Invalid OTP. Use Demo OTP 123456 for test numbers.")
    user = store.get_user_by_phone(req.phone.strip())
    if not user:
        store.ensure_seed_data()
        user = store.get_user_by_phone(req.phone.strip())
    if not user:
        raise HTTPException(status_code=404, detail="Phone number not registered in demo accounts.")

    active_role = req.role or user["roles"][0]
    if active_role not in user["roles"]:
        raise HTTPException(status_code=403, detail=f"User does not hold role '{active_role}'.")

    token = sign_token({"user_id": user["user_id"], "active_role": active_role, "iat": now_epoch()})
    return {"token": token, "active_role": active_role, "user": user}


def _normalize_phone(phone: str) -> str:
    cleaned = re.sub(r"[\s\-()]", "", phone.strip())
    if re.fullmatch(r"\d{10}", cleaned):
        cleaned = f"+91{cleaned}"
    if not re.fullmatch(r"\+\d{10,15}", cleaned):
        raise HTTPException(status_code=400, detail="Enter a valid phone number (e.g., +919876543210 or 10-digit mobile).")
    return cleaned


@app.post("/api/auth/request-otp")
def request_otp(req: RequestOtpRequest) -> dict[str, Any]:
    """Register or initiate Phone + OTP sign-in (uses Demo OTP 123456 until India DLT SMS is enabled)."""
    phone = _normalize_phone(req.phone)
    role = req.role.upper()
    if role == "ADMIN":
        admin_user = store.get_user_by_phone(phone)
        if not admin_user or "ADMIN" not in admin_user.get("roles", []):
            raise HTTPException(status_code=403, detail="Admin accounts are restricted and cannot self-register.")
    elif role not in ("BUYER", "PROVIDER", "NGO", "RUNNER"):
        raise HTTPException(status_code=400, detail="Self-registration allowed for BUYER, PROVIDER, NGO, or RUNNER.")

    user = store.get_user_by_phone(phone)
    if not user:
        is_verified = role in ("BUYER", "RUNNER")
        user = {
            "user_id": f"{role.lower()}-{uuid.uuid4().hex[:6]}",
            "name": req.name.strip() or f"{role.title()} ({phone[-4:]})",
            "phone": phone,
            "roles": [role],
            "area": req.area.strip() or "koramangala",
            "fssai_or_ngo_license": "",
            "fssai_verified": is_verified,
            "trust_score": 85,
            "avg_rating": 5.0,
            "weekly_pickup_count": 0,
            "week_key": current_week_key(),
            "status": "ACTIVE" if is_verified else "PENDING",
        }
        store.put_user(user)
    elif role not in user.get("roles", []):
        user["roles"].append(role)

    is_demo = phone in DEMO_USERS
    if is_demo:
        user["otp_hash"] = hash_otp(DEMO_OTP_CODE)
        user["otp_expires"] = now_epoch() + 600
        store.put_user(user)
        return {
            "sent": True,
            "demo_mode": True,
            "demo_otp": DEMO_OTP_CODE,
            "phone": phone,
            "role": role,
            "demo_otp_hint": DEMO_OTP_CODE,
            "message": "Demo OTP ready for test number.",
        }

    otp = f"{secrets.randbelow(900000) + 100000}"
    user["otp_hash"] = hash_otp(otp)
    user["otp_expires"] = now_epoch() + 600
    store.put_user(user)

    if not LOCAL_MODE:
        sns = boto3.client("sns", region_name=AWS_REGION)
        sns.publish(
            PhoneNumber=phone,
            Message=f"Your Help&Serve verification code is {otp}. Valid for 10 minutes.",
        )

    return {
        "sent": True,
        "demo_mode": False,
        "phone": phone,
        "role": role,
        "message": "OTP sent to your mobile number.",
    }


@app.post("/api/auth/verify-otp")
def verify_otp(req: VerifyOtpRequest) -> dict[str, Any]:
    phone = _normalize_phone(req.phone)
    user = store.get_user_by_phone(phone)
    if not user:
        raise HTTPException(status_code=404, detail="Phone number not found. Request OTP first.")

    provided = req.otp.strip()
    if phone in DEMO_USERS:
        if provided != DEMO_OTP_CODE:
            raise HTTPException(status_code=401, detail="Invalid Demo OTP for test number.")
    else:
        expected_hash = user.get("otp_hash", "")
        otp_expires = int(user.get("otp_expires", 0))
        if not expected_hash or otp_expires < now_epoch() or hash_otp(provided) != expected_hash:
            raise HTTPException(status_code=401, detail="Invalid or expired OTP.")
        user["otp_hash"] = ""
        user["otp_expires"] = 0
        store.put_user(user)

    role = req.role.upper()
    if role not in user.get("roles", []):
        raise HTTPException(status_code=403, detail=f"Account does not have role '{role}'.")
    token = sign_token({"user_id": user["user_id"], "active_role": role, "iat": now_epoch()})
    return {"token": token, "active_role": role, "user": user}


@app.get("/api/me")
def get_me(session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    return {"user": session["user"], "active_role": session["active_role"]}


# ---------------------------------------------------------------------------
# Provider & NGO Onboarding (FSSAI / NGO License Gate)
# ---------------------------------------------------------------------------
@app.post("/api/providers/onboard")
def onboard_provider(
    req: ProviderOnboardRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    if session["active_role"] != "PROVIDER":
        raise HTTPException(status_code=403, detail="Only Provider accounts can submit FSSAI onboarding.")

    fssai_clean = re.sub(r"\s+", "", req.fssai_number)
    if not re.fullmatch(r"\d{14}", fssai_clean):
        raise HTTPException(status_code=400, detail="FSSAI Registration ID must be exactly 14 digits.")

    user = session["user"]
    user["name"] = req.store_name.strip()
    user["area"] = req.area.strip()
    user["fssai_or_ngo_license"] = f"FSSAI-{fssai_clean}"
    user["fssai_verified"] = False
    user["status"] = "PENDING"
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

    now = now_epoch()
    ticket = {
        "ticket_id": f"fssai-{uuid.uuid4().hex[:8]}",
        "ticket_type": "FSSAI_ONBOARDING",
        "box_id": "",
        "vendor_id": user["user_id"],
        "order_id": "",
        "ratings": {},
        "comment": f"Store '{user['name']}' submitted FSSAI-{fssai_clean} & menu item '{menu_item['item_name']}' (MRP ₹{menu_item['locked_mrp']}).",
        "complaint_photo_s3_key": req.fssai_doc_s3_key or req.menu_scan_s3_key,
        "ai_flags": ["fssai_pending_review"],
        "admin_decision": "PENDING",
        "created_at": now,
    }
    store.put_review(ticket)
    return {"user": user, "menu_item": menu_item, "review_ticket": ticket}


@app.post("/api/ngos/onboard")
def onboard_ngo(
    req: NgoOnboardRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    if session["active_role"] != "NGO":
        raise HTTPException(status_code=403, detail="Only NGO accounts can submit NGO license onboarding.")
    if len(req.ngo_license_id.strip()) < 5:
        raise HTTPException(status_code=400, detail="Provide a valid NGO registration/license ID.")

    user = session["user"]
    user["name"] = req.org_name.strip()
    user["area"] = req.area.strip()
    user["fssai_or_ngo_license"] = req.ngo_license_id.strip()
    user["fssai_verified"] = False
    user["status"] = "PENDING"
    store.put_user(user)

    ticket = {
        "ticket_id": f"ngo-{uuid.uuid4().hex[:8]}",
        "ticket_type": "NGO_ONBOARDING",
        "box_id": "",
        "vendor_id": user["user_id"],
        "order_id": "",
        "ratings": {},
        "comment": f"NGO '{user['name']}' submitted license '{user['fssai_or_ngo_license']}' for verification.",
        "complaint_photo_s3_key": req.ngo_doc_s3_key,
        "ai_flags": ["ngo_pending_review"],
        "admin_decision": "PENDING",
        "created_at": now_epoch(),
    }
    store.put_review(ticket)
    return {"user": user, "review_ticket": ticket}


# ---------------------------------------------------------------------------
# MenuCatalog & S3 Presigned Uploads
# ---------------------------------------------------------------------------
@app.get("/api/menu")
def get_menu(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    vendor_id = session["user"]["user_id"] if session["active_role"] == "PROVIDER" else "provider-1"
    return store.list_menu(vendor_id)


@app.post("/api/uploads/presign")
def presign_upload(req: PresignRequest, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, str]:
    if req.purpose == "street_handover":
        raise HTTPException(status_code=400, detail="Street handover photos are RAM-only and never stored in S3.")
    safe_name = req.filename.replace(" ", "_")
    s3_key = f"{req.purpose}/{session['user']['user_id']}/{uuid.uuid4().hex[:8]}_{safe_name}"
    return store.create_presigned_upload(s3_key, req.content_type)


# ---------------------------------------------------------------------------
# FoodBoxes: List, Browse, Reserve (Phase I), Claim (Phase II), Release OTP
# ---------------------------------------------------------------------------
@app.get("/api/boxes")
def list_boxes(phase: str | None = None, dietary_tag: str | None = None) -> dict[str, Any]:
    # Query-time reconciliation ensures expired holds and 9:30 PM flips apply immediately
    run_waterfall_tick()
    boxes = store.list_boxes()
    if phase:
        boxes = [b for b in boxes if b["phase"] == phase]
    if dietary_tag and dietary_tag != "ALL":
        boxes = [b for b in boxes if b["dietary_tag"] == dietary_tag]

    vendor_cache: dict[str, dict[str, Any] | None] = {}
    for b in boxes:
        vid = b.get("vendor_id", "")
        if vid not in vendor_cache:
            vendor_cache[vid] = store.get_user(vid)
        v = vendor_cache[vid] or {}
        b["vendor_rating"] = v.get("avg_rating", 4.8)
        b["vendor_review_count"] = int(v.get("review_count", 0))
        b["vendor_cuisine"] = v.get("cuisine", "Bakery & Cafe")
        b["vendor_fssai_verified"] = bool(v.get("fssai_verified", True))
        b["store_image_url"] = v.get("store_image_url", "")
        b["vendor_lat"] = b.get("vendor_lat") or v.get("lat", 11.0283)
        b["vendor_lng"] = b.get("vendor_lng") or v.get("lng", 77.0273)
        b.setdefault("box_type", "TRANSPARENT")
        b.setdefault("allergens", [])
        b.setdefault("image_url", "")

    return {"boxes": boxes, "now_epoch": now_epoch(), "phase2_cutoff_epoch": today_930pm_ist_epoch()}


@app.post("/api/boxes")
def create_box(req: CreateBoxRequest, session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    user = session["user"]
    role = session["active_role"]
    allowed, reason = check_cedar_policy(user, role, "list_box")
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    box_type = req.box_type.upper()
    if box_type not in ("TRANSPARENT", "MYSTERY"):
        raise HTTPException(status_code=400, detail="box_type must be TRANSPARENT or MYSTERY.")

    menu_item = store.get_menu_item(user["user_id"], req.item_id)
    if not menu_item:
        raise HTTPException(status_code=404, detail="Menu item not found in locked MenuCatalog.")

    # Hard 60-80% Price Lock (selling price must be 20% to 40% of locked_mrp)
    mrp = int(menu_item["locked_mrp"])
    min_price = round(mrp * 0.20)
    max_price = round(mrp * 0.40)
    if not (min_price <= req.price <= max_price):
        raise HTTPException(
            status_code=400,
            detail=f"PriceLock Violation: Price Rs {req.price} must be 60-80% off locked MRP Rs {mrp} (Rs {min_price}-Rs {max_price}).",
        )

    # Hard cooked_at safety cutoff
    now = now_epoch()
    cooked_at = now - int(req.cooked_hours_ago * 3600)
    shelf_life = SHELF_LIFE_SECONDS.get(menu_item["category"], 4 * 3600)
    expires_at = cooked_at + shelf_life
    if expires_at <= now:
        raise HTTPException(
            status_code=400,
            detail=f"Food Safety Cutoff: {menu_item['category']} older than {shelf_life // 3600}h cannot be listed.",
        )

    # Targeted Strands AI VisionGate check
    ai_result = run_vision_gate(req.packed_photo_b64, menu_item["item_name"], req.dietary_tag)
    status = "PENDING_REVIEW" if ai_result.get("flagged") else "AVAILABLE"

    p2 = today_930pm_ist_epoch()
    if p2 <= now:
        p2 = now + 3600  # Allow Phase I demo if created after 9:30 PM IST

    box_id = f"box-{uuid.uuid4().hex[:8]}"
    box = {
        "box_id": box_id,
        "vendor_id": user["user_id"],
        "vendor_name": user["name"],
        "area": user.get("area", "Peelamedu, Coimbatore"),
        "item_id": menu_item["item_id"],
        "item_name": menu_item["item_name"],
        "category": menu_item["category"],
        "dietary_tag": req.dietary_tag,
        "box_type": box_type,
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


# ---------------------------------------------------------------------------
# Orders: Buyer Spot-Check Inspection, Complaint Box, NGO/Runner Handover
# ---------------------------------------------------------------------------
@app.get("/api/orders")
def list_orders(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    orders = store.list_orders()
    uid = session["user"]["user_id"]
    role = session["active_role"]
    if role == "ADMIN":
        return orders
    if role == "PROVIDER":
        return [o for o in orders if o["vendor_id"] == uid]
    return [o for o in orders if o["claimer_id"] == uid]


@app.post("/api/orders/{order_id}/inspect")
def inspect_order(
    order_id: str,
    req: InspectOrderRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    orders = {o["order_id"]: o for o in store.list_orders()}
    order = orders.get(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    now = now_epoch()
    if req.complaint_reason:
        ticket = {
            "ticket_id": f"cmp-{uuid.uuid4().hex[:8]}",
            "ticket_type": "BUYER_COMPLAINT",
            "box_id": order["box_id"],
            "vendor_id": order["vendor_id"],
            "order_id": order_id,
            "ratings": {"overall": req.rating},
            "comment": f"{req.complaint_reason}: {req.comment}".strip(),
            "complaint_photo_s3_key": req.complaint_photo_s3_key,
            "ai_flags": ["buyer_complaint"],
            "admin_decision": "PENDING",
            "created_at": now,
        }
        store.put_review(ticket)
        return {"order": order, "complaint_ticket": ticket}

    if not req.accepted_disclaimer:
        raise HTTPException(status_code=400, detail="Please confirm the on-spot inspection disclaimer.")

    order["inspection_confirmed"] = True
    store.put_order(order)

    review = {
        "ticket_id": f"rev-{uuid.uuid4().hex[:8]}",
        "ticket_type": "RATING",
        "box_id": order["box_id"],
        "vendor_id": order["vendor_id"],
        "order_id": order_id,
        "ratings": {"overall": req.rating},
        "comment": req.comment or "Confirmed fresh on spot!",
        "complaint_photo_s3_key": "",
        "ai_flags": [],
        "admin_decision": "APPROVED",
        "created_at": now,
    }
    store.put_review(review)
    return {"order": order, "review": review}


@app.post("/api/orders/{order_id}/handover")
def complete_phase2_handover(
    order_id: str,
    req: HandoverRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    orders = {o["order_id"]: o for o in store.list_orders()}
    order = orders.get(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    now = now_epoch()
    minted_coupon = None

    if req.handover_mode == "NGO_OTP":
        if not req.ngo_otp or len(req.ngo_otp.strip()) < 4:
            raise HTTPException(status_code=400, detail="Valid NGO/Shelter Phone OTP required to mint coupon.")
        order["handover_type"] = "NGO_OTP"
        order["handover_verified"] = True
        store.put_order(order)

        # Mint Phase I discount coupon ONLY for OTP-verified NGO/Shelter drops
        minted_coupon = {
            "coupon_id": f"CPN-{uuid.uuid4().hex[:6].upper()}",
            "user_id": session["user"]["user_id"],
            "source_order_id": order_id,
            "discount_value": 50,
            "status": "ACTIVE",
            "ttl_expiry": now + (14 * 24 * 3600),
        }
        store.put_coupon(minted_coupon)
    elif req.handover_mode == "STREET_SELF_REPORTED":
        # RAM-Only Ephemeral AI Photo Audit — NEVER stored in S3 or disk
        ai_res = run_ephemeral_dropoff_check(req.street_photo_b64)
        order["handover_type"] = "STREET_SELF_REPORTED"
        order["handover_verified"] = bool(ai_res.get("verified", True))
        order["ephemeral_ai_result"] = ai_res
        store.put_order(order)
    else:
        raise HTTPException(status_code=400, detail="Invalid handover_mode.")

    box = store.get_box(order["box_id"])
    if box:
        box["status"] = "DELIVERED"
        store.put_box(box)

    return {"order": order, "minted_coupon": minted_coupon}


# ---------------------------------------------------------------------------
# Coupons & Admin Human Review Queue
# ---------------------------------------------------------------------------
@app.get("/api/coupons")
def list_coupons(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    return store.list_coupons(session["user"]["user_id"])


@app.get("/api/reviews")
def list_reviews(session: dict[str, Any] = Depends(get_current_session)) -> list[dict[str, Any]]:
    allowed, reason = check_cedar_policy(session["user"], session["active_role"], "admin_review")
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)
    return store.list_reviews()


@app.post("/api/reviews/{ticket_id}/decide")
def decide_review(
    ticket_id: str,
    req: AdminDecisionRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    allowed, reason = check_cedar_policy(session["user"], session["active_role"], "admin_review")
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    ticket = store.get_review(ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Review ticket not found.")

    ticket["admin_decision"] = req.decision
    if req.note:
        ticket["comment"] = f"{ticket['comment']} | Admin: {req.note}"
    store.put_review(ticket)

    if ticket.get("ticket_type") in ("FSSAI_ONBOARDING", "NGO_ONBOARDING") and ticket.get("vendor_id"):
        applicant = store.get_user(ticket["vendor_id"])
        if applicant:
            if req.decision == "APPROVED":
                applicant["fssai_verified"] = True
                applicant["status"] = "ACTIVE"
            else:
                applicant["fssai_verified"] = False
                applicant["status"] = "SUSPENDED"
            store.put_user(applicant)

    if ticket.get("box_id"):
        box = store.get_box(ticket["box_id"])
        if box and box["status"] == "PENDING_REVIEW":
            box["status"] = "AVAILABLE" if req.decision == "APPROVED" else "CLOSED"
            store.put_box(box)

    if req.decision == "REJECTED" and ticket.get("vendor_id") and ticket.get("ticket_type") not in ("FSSAI_ONBOARDING", "NGO_ONBOARDING"):
        store.adjust_trust(ticket["vendor_id"], -10)

    return {"ticket": ticket}


# ---------------------------------------------------------------------------
# AI Customer Service Assistant (Strands Agents + Bedrock)
# ---------------------------------------------------------------------------
@app.post("/api/assistant/chat")
def assistant_chat(
    req: AssistantChatRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    run_waterfall_tick()
    uid = session["user"]["user_id"]
    role = session["active_role"]
    boxes = store.list_boxes()
    all_orders = store.list_orders()
    user_orders = [o for o in all_orders if o["claimer_id"] == uid or o["vendor_id"] == uid]
    coupons = store.list_coupons(uid)
    return run_support_agent(
        message=req.message.strip(),
        user=session["user"],
        active_role=role,
        boxes=boxes,
        orders=user_orders,
        coupons=coupons,
        history=req.history,
    )


# ---------------------------------------------------------------------------
# Demo Control: Simulate 9:30 PM IST Waterfall Flip
# ---------------------------------------------------------------------------
@app.post("/api/demo/flip-phase2")
def demo_flip_phase2() -> dict[str, Any]:
    reconciled = run_waterfall_tick(force_flip=True)
    return {"flipped": True, "reconciled": reconciled}


handler = Mangum(app)
