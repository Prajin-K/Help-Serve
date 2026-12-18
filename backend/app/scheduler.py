"""EventBridge Scheduler + Scheduled Lambda: 9:30 PM IST Flip & 20-Min Hold Release."""
from typing import Any

from .config import now_epoch, today_930pm_ist_epoch
from .db import store


def run_waterfall_tick(now_ts: int | None = None, force_flip: bool = False) -> dict[str, int]:
    """
    Reconcile box states:
    1. Expire boxes past cooked_at + shelf_life (unless already PICKED_UP/DELIVERED).
    2. Release expired 20-min reservations (respecting the 9:30 PM grace-window rule).
    3. Flip AVAILABLE PHASE_1 boxes to PHASE_2 (Rs 0 Free Rescue) when phase2_at <= now or force_flip=True.
    """
    now = now_ts if now_ts is not None else now_epoch()
    cutoff_930 = today_930pm_ist_epoch()
    summary = {"expired": 0, "released_to_phase1": 0, "flipped_to_phase2": 0}

    for box in store.list_boxes():
        status = box["status"]
        if status in ("PICKED_UP", "DELIVERED", "EXPIRED", "CLOSED"):
            continue

        # 1. Hard food safety expiry
        if int(box["expires_at"]) <= now:
            box["status"] = "EXPIRED"
            store.put_box(box)
            summary["expired"] += 1
            continue

        # 2. Release expired 20-min hold (box reserved before 9:30 PM stays with buyer until 20 min end!)
        if status == "RESERVED" and int(box.get("reservation_expires", 0)) < now:
            box["status"] = "AVAILABLE"
            box["reserved_by"] = None
            box["reservation_expires"] = 0
            box["pickup_otp_hash"] = None

            if force_flip or now >= cutoff_930 or int(box["phase2_at"]) <= now:
                box["phase"] = "PHASE_2"
                box["price"] = 0
                box["discount_pct"] = 100
                summary["flipped_to_phase2"] += 1
            else:
                box["phase"] = "PHASE_1"
                summary["released_to_phase1"] += 1

            store.put_box(box)
            continue

        # 3. Flip AVAILABLE PHASE_1 -> PHASE_2 at 9:30 PM IST (or force_flip)
        if status == "AVAILABLE" and box["phase"] == "PHASE_1":
            if force_flip or int(box["phase2_at"]) <= now:
                box["phase"] = "PHASE_2"
                box["price"] = 0
                box["discount_pct"] = 100
                store.put_box(box)
                summary["flipped_to_phase2"] += 1

    return summary


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    result = run_waterfall_tick()
    return {"statusCode": 200, "reconciled": result}
