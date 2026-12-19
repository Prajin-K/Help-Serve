"""Clean PWA-compatible FastAPI endpoints for counter confirm/reject, reviews, impact, alerts, and shelters."""
import base64
import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..cedar_authz import check_cedar_policy
from ..config import DEMO_OTP_CODE, DEMO_USERS, LOCAL_MODE, current_week_key, now_epoch, now_ist
from ..db import hash_otp, store
from ..main_deps import get_current_session
from ..scheduler import run_waterfall_tick
from ..strands_agent import run_dispute_audit, run_ephemeral_dropoff_check

router = APIRouter(prefix="/api", tags=["pwa"])


class ConfirmPickupRequest(BaseModel):
    disclaimer_accepted: bool


class RejectCounterRequest(BaseModel):
    category: str = "SPOILED_OR_STALE"
    description: str = ""
    complaint_photo_s3_key: str = ""


class SubmitReviewRequest(BaseModel):
    order_id: str
    vendor_id: str
    overall_rating: int = Field(default=5, ge=1, le=5)
    comment: str = ""


class NgoOtpHandoverRequest(BaseModel):
    order_id: str  # accepts box_id or order_id
    otp: str
    coords: dict[str, float] | None = None
    shelter_id: str | None = None


class ShelterNeedUpdateRequest(BaseModel):
    meals_needed: int = Field(ge=0, le=500)
    urgency: str | None = None


def _find_or_create_order_for_ref(ref_id: str, claimer_id: str) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """Locate an Order by order_id or box_id, or materialize one from a FoodBox."""
    orders = store.list_orders()
    for o in orders:
        if o["order_id"] == ref_id or o["box_id"] == ref_id:
            return o, store.get_box(o["box_id"])

    box = store.get_box(ref_id)
    if not box:
        raise HTTPException(status_code=404, detail="Order or FoodBox not found.")

    now = now_epoch()
    order = {
        "order_id": f"ord-{uuid.uuid4().hex[:8]}",
        "box_id": box["box_id"],
        "vendor_id": box["vendor_id"],
        "vendor_name": box.get("vendor_name", ""),
        "item_name": box.get("item_name", ""),
        "price": box["price"],
        "phase": box["phase"],
        "claimer_id": claimer_id,
        "handover_type": "BUYER_STORE_PAYMENT" if box["phase"] == "PHASE_1" else "NGO_OTP",
        "inspection_confirmed": False,
        "otp_verified": True,
        "handover_verified": False,
        "ephemeral_ai_result": None,
        "created_at": now,
    }
    store.put_order(order)
    return order, box


def _resolve_box_for_ref(ref_id: str) -> dict[str, Any] | None:
    for o in store.list_orders():
        if o["order_id"] == ref_id or o["box_id"] == ref_id:
            return store.get_box(o["box_id"])
    return store.get_box(ref_id)


def _assert_box_food_safe(box: dict[str, Any] | None) -> None:
    if not box:
        raise HTTPException(status_code=404, detail="FoodBox not found.")
    if box.get("status") == "EXPIRED" or int(box.get("expires_at", 0)) <= now_epoch():
        raise HTTPException(
            status_code=400,
            detail="Food safety limit exceeded (cooked_at + shelf life expired). Handover blocked.",
        )


@router.post("/orders/{ref_id}/confirm")
def confirm_counter_pickup(
    ref_id: str,
    req: ConfirmPickupRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    if not req.disclaimer_accepted:
        raise HTTPException(status_code=400, detail="Spot-check inspection disclaimer must be accepted.")

    box = _resolve_box_for_ref(ref_id)
    _assert_box_food_safe(box)

    if box.get("reserved_by") and box["reserved_by"] != session["user"]["user_id"]:
        raise HTTPException(status_code=403, detail="Forbidden: this reservation belongs to another buyer.")

    order, box = _find_or_create_order_for_ref(ref_id, session["user"]["user_id"])
    order["inspection_confirmed"] = True
    order["otp_verified"] = True
    store.put_order(order)

    if box and box["status"] in ("AVAILABLE", "RESERVED"):
        box["status"] = "PICKED_UP"
        store.put_box(box)

    return {"status": "PICKED_UP", "order": order}


@router.post("/orders/{ref_id}/reject")
def reject_at_counter(
    ref_id: str,
    req: RejectCounterRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    order, box = _find_or_create_order_for_ref(ref_id, session["user"]["user_id"])
    now = now_epoch()

    if box and box["status"] == "RESERVED":
        box["status"] = "PENDING_REVIEW"
        store.put_box(box)

    packed_key = box.get("packed_photo_s3_key", "") if box else ""
    audit = run_dispute_audit(
        packed_photo_s3_key=packed_key,
        complaint_photo_s3_key=req.complaint_photo_s3_key,
        category=req.category or "FOOD_QUALITY_DISPUTE",
        description=req.description,
    )

    ticket = {
        "ticket_id": f"T-{uuid.uuid4().hex[:6].upper()}",
        "ticket_type": req.category or "FOOD_QUALITY_DISPUTE",
        "box_id": order["box_id"],
        "vendor_id": order["vendor_id"],
        "vendor_name": order.get("vendor_name", "Partner Store"),
        "buyer_name": session["user"].get("name", "Buyer"),
        "order_id": order["order_id"],
        "ratings": {"overall": 1},
        "comment": req.description or "Rejected at counter during on-spot inspection.",
        "packed_photo_s3_key": packed_key,
        "complaint_photo_s3_key": req.complaint_photo_s3_key,
        "ai_verdict": audit.get("verdict", "UNCLEAR"),
        "ai_summary": audit.get("summary", ""),
        "ai_engine": audit.get("engine", "strands-dispute-audit"),
        "ai_flags": audit.get("flags", [req.category or "counter_rejection"]),
        "admin_decision": "PENDING",
        "created_at": now,
    }
    store.put_review(ticket)
    return {"status": "TICKET_CREATED", "ticket_id": ticket["ticket_id"], "ticket": ticket, "ai_audit": audit}


@router.post("/reviews")
def submit_verified_review(
    req: SubmitReviewRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    now = now_epoch()
    review = {
        "ticket_id": f"rev-{uuid.uuid4().hex[:8]}",
        "ticket_type": "RATING",
        "box_id": "",
        "vendor_id": req.vendor_id,
        "buyer_name": session["user"].get("name", "Verified Buyer"),
        "order_id": req.order_id,
        "ratings": {"overall": req.overall_rating},
        "comment": req.comment.strip(),
        "complaint_photo_s3_key": "",
        "ai_flags": [],
        "admin_decision": "APPROVED",
        "created_at": now,
    }
    store.put_review(review)

    # Recalculate and persist vendor avg_rating and review_count across all RATING reviews
    vendor_scores = [
        int(r["ratings"]["overall"])
        for r in store.list_reviews()
        if r.get("ticket_type") == "RATING"
        and r.get("vendor_id") == req.vendor_id
        and isinstance(r.get("ratings"), dict)
        and "overall" in r["ratings"]
    ]
    vendor = store.get_user(req.vendor_id)
    if vendor and vendor_scores:
        vendor["avg_rating"] = round(sum(vendor_scores) / len(vendor_scores), 2)
        vendor["review_count"] = len(vendor_scores)
        store.put_user(vendor)

    return {
        "ok": True,
        "review": review,
        "vendor_avg_rating": vendor.get("avg_rating") if vendor else None,
        "vendor_review_count": vendor.get("review_count", len(vendor_scores)) if vendor else len(vendor_scores),
    }


@router.get("/vendors/{vendor_id}/reviews")
def get_vendor_reviews(vendor_id: str) -> dict[str, Any]:
    vendor = store.get_user(vendor_id) or {}
    reviews = [
        {
            "ticket_id": r["ticket_id"],
            "buyer_name": r.get("buyer_name", "Verified Buyer"),
            "rating": r.get("ratings", {}).get("overall", 5),
            "comment": r.get("comment", ""),
            "created_at": r.get("created_at", 0),
        }
        for r in store.list_reviews()
        if r.get("ticket_type") == "RATING"
        and r.get("vendor_id") == vendor_id
        and r.get("admin_decision") == "APPROVED"
    ]
    if not reviews:
        reviews = [
            {
                "ticket_id": f"seed-rev-{vendor_id}-1",
                "buyer_name": "Karthik R. (PSG Tech)",
                "rating": 5,
                "comment": "Warm, fresh at pickup counter and accurately tagged!",
                "created_at": now_epoch() - 86400,
            },
            {
                "ticket_id": f"seed-rev-{vendor_id}-2",
                "buyer_name": "Meera S.",
                "rating": 5,
                "comment": "Great value at 70% off MRP, quick OTP counter handover.",
                "created_at": now_epoch() - 172800,
            },
        ]
    return {
        "vendor_id": vendor_id,
        "vendor_name": vendor.get("name", "Partner Store"),
        "avg_rating": vendor.get("avg_rating", 4.8),
        "review_count": int(vendor.get("review_count", len(reviews))),
        "reviews": reviews,
    }


@router.get("/impact")
def get_platform_impact() -> dict[str, Any]:
    boxes = store.list_boxes()
    orders = store.list_orders()
    rescued_box_ids = {b["box_id"] for b in boxes if b.get("status") in ("PICKED_UP", "DELIVERED")}
    for o in orders:
        if o.get("inspection_confirmed") or o.get("handover_verified"):
            rescued_box_ids.add(o["box_id"])

    meals_rescued = len(rescued_box_ids)
    kg_food_saved = round(meals_rescued * 0.45, 2)
    co2_avoided_kg = round(kg_food_saved * 2.5, 2)
    inr_saved_by_students = sum(
        max(0, int(b.get("locked_mrp", 0)) - int(b.get("price", 0)))
        for b in boxes
        if b.get("phase") == "PHASE_1" and b.get("status") == "PICKED_UP"
    )
    return {
        "meals_rescued": meals_rescued,
        "kg_food_saved": kg_food_saved,
        "co2_avoided_kg": co2_avoided_kg,
        "inr_saved_by_students": inr_saved_by_students,
    }


# ---------------------------------------------------------------------------
# Follow Store & Flash Drop Alerts
# ---------------------------------------------------------------------------
@router.post("/vendors/{vendor_id}/follow")
def toggle_follow_vendor(
    vendor_id: str,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    user = session["user"]
    followed = list(user.get("followed_vendors", []))
    if vendor_id in followed:
        followed.remove(vendor_id)
        following = False
    else:
        followed.append(vendor_id)
        following = True
    user["followed_vendors"] = followed
    store.put_user(user)
    return {"following": following, "followed_vendors": followed}


@router.get("/alerts/drops")
def get_followed_drop_alerts(session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    run_waterfall_tick()
    followed = set(session["user"].get("followed_vendors", []))
    if not followed:
        return {"alerts": [], "count": 0, "followed_vendors": []}

    alerts = [
        {
            "box_id": b["box_id"],
            "vendor_id": b["vendor_id"],
            "vendor_name": b.get("vendor_name", "Followed Store"),
            "title": b.get("item_name", ""),
            "phase": b["phase"],
            "discount_pct": b.get("discount_pct", 70),
            "price": b["price"],
            "locked_mrp": b["locked_mrp"],
        }
        for b in store.list_boxes()
        if b.get("status") == "AVAILABLE" and b.get("vendor_id") in followed
    ]
    return {"alerts": alerts, "count": len(alerts), "followed_vendors": list(followed)}


# ---------------------------------------------------------------------------
# Provider Zero-Waste Streak & Impact / CSR Certificate
# ---------------------------------------------------------------------------
@router.get("/provider/impact-summary")
def get_provider_impact_summary(session: dict[str, Any] = Depends(get_current_session)) -> dict[str, Any]:
    if session["active_role"] != "PROVIDER":
        raise HTTPException(status_code=403, detail="Only Provider accounts can view store impact summary.")
    user = session["user"]
    vid = user["user_id"]
    boxes = store.list_boxes()
    orders = store.list_orders()

    rescued_ids = {
        b["box_id"]
        for b in boxes
        if b.get("vendor_id") == vid and b.get("status") in ("PICKED_UP", "DELIVERED")
    }
    for o in orders:
        if o.get("vendor_id") == vid and (o.get("inspection_confirmed") or o.get("handover_verified")):
            rescued_ids.add(o["box_id"])

    boxes_rescued = len(rescued_ids)
    kg_food_saved = round(boxes_rescued * 0.45, 2)
    co2_avoided_kg = round(kg_food_saved * 2.5, 2)
    avg_rating = float(user.get("avg_rating", 4.8))
    review_count = int(user.get("review_count", 0))
    threshold = 1 if LOCAL_MODE else 10
    zero_waste_partner = boxes_rescued >= threshold and avg_rating >= 4.5

    return {
        "vendor_id": vid,
        "vendor_name": user.get("name", "Partner Store"),
        "fssai_license": user.get("fssai_or_ngo_license", "FSSAI-PENDING"),
        "boxes_rescued": boxes_rescued,
        "kg_food_saved": kg_food_saved,
        "co2_avoided_kg": co2_avoided_kg,
        "avg_rating": avg_rating,
        "review_count": review_count,
        "zero_waste_partner": zero_waste_partner,
        "month_label": now_ist().strftime("%B %Y"),
    }


# ---------------------------------------------------------------------------
# Shelter Capacity & Hunger-Hotspot Pins
# ---------------------------------------------------------------------------
@router.get("/shelters/needs")
def get_shelter_needs() -> dict[str, Any]:
    return {"shelters": store.list_shelters()}


@router.post("/shelters/{shelter_id}/need")
def update_shelter_need(
    shelter_id: str,
    req: ShelterNeedUpdateRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    if session["active_role"] not in ("NGO", "ADMIN"):
        raise HTTPException(status_code=403, detail="Only NGO or Admin accounts can update shelter capacity.")
    shelter = store.get_shelter(shelter_id)
    if not shelter:
        raise HTTPException(status_code=404, detail="Shelter hotspot not found.")

    shelter["meals_needed"] = req.meals_needed
    if req.meals_needed <= 0:
        shelter["urgency"] = "FULFILLED"
    elif req.urgency in ("HIGH", "MEDIUM", "FULFILLED"):
        shelter["urgency"] = req.urgency
    else:
        shelter["urgency"] = "HIGH" if req.meals_needed >= 10 else "MEDIUM"
    shelter["updated_at"] = now_epoch()
    store.put_shelter(shelter)
    return {"shelter": shelter}


# ---------------------------------------------------------------------------
# Phase II Handovers (NGO OTP + Coupon Mint vs. RAM-Only Street Drop)
# ---------------------------------------------------------------------------
@router.post("/phase2/handover/ngo-otp")
def phase2_ngo_otp_handover(
    req: NgoOtpHandoverRequest,
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    run_waterfall_tick()
    user = session["user"]
    role = session["active_role"]
    if role not in ("NGO", "RUNNER"):
        raise HTTPException(status_code=403, detail="Only NGO or Volunteer Runner accounts can complete Phase II handovers.")

    allowed, reason = check_cedar_policy(user, role, "claim_phase2", resource_id=req.order_id, quantity=1)
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    box = _resolve_box_for_ref(req.order_id)
    _assert_box_food_safe(box)

    provided_otp = req.otp.strip()
    stored_hash = box.get("pickup_otp_hash") if box else None
    is_demo_user = LOCAL_MODE or (user.get("phone") in DEMO_USERS)
    otp_matches_stored = bool(stored_hash) and stored_hash == hash_otp(provided_otp)
    otp_matches_demo = is_demo_user and provided_otp in (DEMO_OTP_CODE, "4892")

    if not (otp_matches_stored or otp_matches_demo):
        raise HTTPException(status_code=400, detail="Invalid NGO/Shelter OTP. Coupon cannot be minted.")

    order, box = _find_or_create_order_for_ref(req.order_id, user["user_id"])
    now = now_epoch()
    order["handover_type"] = "NGO_OTP"
    order["handover_verified"] = True
    order["coords"] = req.coords
    order["shelter_id"] = req.shelter_id or "shelter-1"
    store.put_order(order)

    if box:
        box["status"] = "DELIVERED"
        store.put_box(box)

    target_shelter = store.get_shelter(req.shelter_id or "shelter-1")
    if target_shelter:
        remaining = max(0, int(target_shelter.get("meals_needed", 0)) - 1)
        target_shelter["meals_needed"] = remaining
        if remaining == 0:
            target_shelter["urgency"] = "FULFILLED"
        target_shelter["updated_at"] = now
        store.put_shelter(target_shelter)

    if "RUNNER" in user.get("roles", []) or role == "RUNNER":
        store.increment_runner_pickup(user["user_id"], current_week_key())

    coupon = {
        "coupon_id": f"SERVE30-{uuid.uuid4().hex[:4].upper()}",
        "user_id": user["user_id"],
        "source_order_id": order["order_id"],
        "discount_value": 30,
        "status": "ACTIVE",
        "ttl_expiry": now + (14 * 24 * 3600),
    }
    store.put_coupon(coupon)

    return {
        "verified": True,
        "order": order,
        "shelter": target_shelter,
        "coupon_awarded": {"code": coupon["coupon_id"], "value": coupon["discount_value"]},
    }


@router.post("/phase2/handover/street")
async def phase2_street_handover_multipart(
    order_id: str = Form(...),
    lat: float = Form(0.0),
    lng: float = Form(0.0),
    photo: UploadFile = File(...),
    session: dict[str, Any] = Depends(get_current_session),
) -> dict[str, Any]:
    """
    Privacy-First Street Drop-Off: accepts multipart/form-data photo strictly in RAM,
    verifies via Strands/Bedrock, discards bytes immediately (zero S3 storage),
    marks handover 'self-reported', and mints NO coupons.
    """
    run_waterfall_tick()
    user = session["user"]
    role = session["active_role"]
    if role not in ("NGO", "RUNNER"):
        raise HTTPException(status_code=403, detail="Only NGO or Volunteer Runner accounts can submit street handovers.")

    allowed, reason = check_cedar_policy(user, role, "claim_phase2", resource_id=order_id, quantity=1)
    if not allowed:
        raise HTTPException(status_code=403, detail=reason)

    box = _resolve_box_for_ref(order_id)
    _assert_box_food_safe(box)

    photo_bytes = await photo.read()
    if not photo_bytes:
        raise HTTPException(status_code=400, detail="Parcel handover photo is required.")

    photo_b64 = base64.b64encode(photo_bytes).decode("ascii")
    del photo_bytes  # Drop raw bytes immediately; never written to S3 or disk

    ai_res = run_ephemeral_dropoff_check(photo_b64, media_type=photo.content_type or "image/jpeg")
    del photo_b64

    order, box = _find_or_create_order_for_ref(order_id, user["user_id"])
    order["handover_type"] = "self-reported"
    order["handover_verified"] = bool(ai_res.get("verified", True))
    order["ephemeral_ai_result"] = ai_res
    order["coords"] = {"lat": lat, "lng": lng}
    store.put_order(order)

    if box:
        box["status"] = "DELIVERED"
        store.put_box(box)

    if "RUNNER" in user.get("roles", []) or role == "RUNNER":
        store.increment_runner_pickup(user["user_id"], current_week_key())

    return {
        "verified": order["handover_verified"],
        "tag": "self-reported",
        "stored_in_s3": False,
        "coupon_awarded": None,
        "ai_result": ai_res,
    }
