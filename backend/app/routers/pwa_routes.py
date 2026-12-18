"""Clean PWA-compatible FastAPI endpoints for counter confirm/reject, reviews, and Phase II handovers."""
import base64
import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..cedar_authz import check_cedar_policy
from ..config import DEMO_OTP_CODE, DEMO_USERS, LOCAL_MODE, current_week_key, now_epoch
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
        description=req.description,
        category=req.category or "FOOD_QUALITY_DISPUTE",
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
        "order_id": req.order_id,
        "ratings": {"overall": req.overall_rating},
        "comment": req.comment.strip(),
        "complaint_photo_s3_key": "",
        "ai_flags": [],
        "admin_decision": "APPROVED",
        "created_at": now,
    }
    store.put_review(review)

    # Recalculate and persist vendor avg_rating across all verified RATING reviews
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
        store.put_user(vendor)

    return {"ok": True, "review": review, "vendor_avg_rating": vendor.get("avg_rating") if vendor else None}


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
    store.put_order(order)

    if box:
        box["status"] = "DELIVERED"
        store.put_box(box)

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
