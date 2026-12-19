"""Owner-Only Admin Endpoints (/api/admin/*) with Zero-Trust RBAC, Cedar & Audit Logging."""
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..config import now_epoch
from ..db import store
from ..main_deps import record_admin_audit, require_owner_admin
from ..notifications import send_push_notification

router = APIRouter(prefix="/api/admin", tags=["admin"])


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminDecisionRequest(StrictModel):
    decision: str = Field(pattern="^(APPROVED|REJECTED)$")
    note: str = Field(default="", max_length=500)


class ShelterUpsertRequest(StrictModel):
    shelter_id: str | None = None
    name: str = Field(min_length=2, max_length=120)
    area: str = Field(min_length=2, max_length=120)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    meals_needed: int = Field(ge=0, le=1000)
    urgency: str = Field(default="HIGH", pattern="^(HIGH|MEDIUM|FULFILLED)$")


@router.get("/review-queue")
def get_admin_review_queue(session: dict[str, Any] = Depends(require_owner_admin)) -> list[dict[str, Any]]:
    record_admin_audit(session, "VIEW_REVIEW_QUEUE", "reviews", "Owner Admin listed pending review queue")
    return store.list_reviews()


@router.post("/applications/{ticket_id}/decide")
def decide_role_application(
    ticket_id: str,
    req: AdminDecisionRequest,
    session: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    ticket = store.get_review(ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Application ticket not found.")
    if ticket.get("ticket_type") not in ("FSSAI_ONBOARDING", "NGO_ONBOARDING", "PROVIDER_APPLICATION", "NGO_APPLICATION"):
        raise HTTPException(status_code=400, detail="Ticket is not a role onboarding application.")

    ticket["admin_decision"] = req.decision
    if req.note:
        ticket["comment"] = f"{ticket['comment']} | Admin: {req.note}"
    store.put_review(ticket)

    applicant_id = ticket.get("vendor_id", "")
    applicant = store.get_user(applicant_id)
    if applicant:
        if req.decision == "APPROVED":
            granted_role = "PROVIDER" if "PROVIDER" in ticket.get("ticket_type", "") or "FSSAI" in ticket.get("ticket_type", "") else "NGO"
            if granted_role not in applicant.get("roles", []):
                applicant.setdefault("roles", []).append(granted_role)
            applicant["fssai_verified"] = True
            applicant["status"] = "ACTIVE"
        else:
            applicant["fssai_verified"] = False
            applicant["status"] = "REJECTED"
        store.put_user(applicant)
        send_push_notification(
            applicant.get("fcm_token"),
            "Help&Serve Application Update",
            f"Your application was {req.decision.lower()} by Help&Serve Admin.",
        )

    record_admin_audit(session, f"APPLICATION_{req.decision}", ticket_id, f"applicant={applicant_id}")
    return {"ticket": ticket, "applicant": applicant}


@router.post("/reviews/{ticket_id}/decide")
def decide_review_ticket(
    ticket_id: str,
    req: AdminDecisionRequest,
    session: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    ticket = store.get_review(ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Review ticket not found.")

    if ticket.get("ticket_type") in ("FSSAI_ONBOARDING", "NGO_ONBOARDING", "PROVIDER_APPLICATION", "NGO_APPLICATION"):
        return decide_role_application(ticket_id, req, session)

    ticket["admin_decision"] = req.decision
    if req.note:
        ticket["comment"] = f"{ticket['comment']} | Admin: {req.note}"
    store.put_review(ticket)

    if ticket.get("box_id"):
        box = store.get_box(ticket["box_id"])
        if box and box["status"] == "PENDING_REVIEW":
            box["status"] = "AVAILABLE" if req.decision == "APPROVED" else "CLOSED"
            store.put_box(box)

    if req.decision == "REJECTED" and ticket.get("vendor_id"):
        store.adjust_trust(ticket["vendor_id"], -10)

    record_admin_audit(session, f"REVIEW_{req.decision}", ticket_id, req.note)
    return {"ticket": ticket}


@router.post("/shelters")
def upsert_shelter(
    req: ShelterUpsertRequest,
    session: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    sid = req.shelter_id or f"shelter-{uuid.uuid4().hex[:8]}"
    shelter = {
        "shelter_id": sid,
        "name": req.name.strip(),
        "area": req.area.strip(),
        "lat": req.lat,
        "lng": req.lng,
        "meals_needed": req.meals_needed,
        "urgency": "FULFILLED" if req.meals_needed == 0 else req.urgency,
        "updated_at": now_epoch(),
    }
    store.put_shelter(shelter)
    record_admin_audit(session, "UPSERT_SHELTER", sid, shelter["name"])
    return {"shelter": shelter}


@router.delete("/shelters/{shelter_id}")
def remove_shelter(
    shelter_id: str,
    session: dict[str, Any] = Depends(require_owner_admin),
) -> dict[str, Any]:
    if not store.get_shelter(shelter_id):
        raise HTTPException(status_code=404, detail="Shelter not found.")
    store.delete_shelter(shelter_id)
    record_admin_audit(session, "DELETE_SHELTER", shelter_id)
    return {"deleted": True, "shelter_id": shelter_id}


@router.get("/audit-logs")
def get_admin_audit_logs(session: dict[str, Any] = Depends(require_owner_admin)) -> list[dict[str, Any]]:
    return store.list_admin_audits()
