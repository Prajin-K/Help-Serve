"""Embedded AWS Cedar Policy Engine for Role, Quota, and Zero-Trust Admin Authorization."""
import json
from typing import Any
from cedarpy import AuthzResult, is_authorized

CEDAR_POLICIES = """
// Verified, active Providers can list surplus food boxes
permit(
    principal,
    action == Action::"list_box",
    resource
) when {
    principal.role == "PROVIDER" &&
    principal.status == "ACTIVE" &&
    principal.verified == true
};

// Active Buyers (trust >= 40) can reserve Phase I boxes
permit(
    principal,
    action == Action::"reserve_phase1",
    resource
) when {
    principal.role == "BUYER" &&
    principal.status == "ACTIVE" &&
    principal.trust_score >= 40
};

// Verified, active NGOs have unlimited Phase II free rescue claims
permit(
    principal,
    action == Action::"claim_phase2",
    resource
) when {
    principal.role == "NGO" &&
    principal.status == "ACTIVE" &&
    principal.verified == true
};

// Volunteer Runners are capped at 1-2 parcels per pickup and <= 4 runs/week, trust >= 60
permit(
    principal,
    action == Action::"claim_phase2",
    resource
) when {
    principal.role == "RUNNER" &&
    principal.status == "ACTIVE" &&
    principal.trust_score >= 60 &&
    principal.weekly_pickup_count < 4 &&
    context.quantity <= 2
};

// Strict Owner-Only Admin actions require ADMIN role + verified owner flag + Admins Cognito group
permit(
    principal,
    action in [Action::"admin_review", Action::"admin_manage"],
    resource
) when {
    principal.role == "ADMIN" &&
    principal.status == "ACTIVE" &&
    principal.is_owner_admin == true
};
"""


def check_cedar_policy(
    user: dict[str, Any],
    active_role: str,
    action: str,
    resource_id: str = "box",
    quantity: int = 1,
    is_verified_owner: bool = False,
) -> tuple[bool, str]:
    """Evaluate embedded AWS Cedar policy against live user attributes."""
    user_id = user["user_id"]
    principal_uid = f'User::"{user_id}"'
    action_uid = f'Action::"{action}"'
    resource_uid = f'Box::"{resource_id}"'

    entities = [
        {
            "uid": {"type": "User", "id": user_id},
            "attrs": {
                "role": active_role,
                "status": user.get("status", "ACTIVE"),
                "verified": bool(user.get("fssai_verified", False)),
                "trust_score": int(user.get("trust_score", 0)),
                "weekly_pickup_count": int(user.get("weekly_pickup_count", 0)),
                "is_owner_admin": bool(is_verified_owner),
            },
            "parents": [],
        },
        {
            "uid": {"type": "Box", "id": resource_id},
            "attrs": {},
            "parents": [],
        },
    ]

    request = {
        "principal": principal_uid,
        "action": action_uid,
        "resource": resource_uid,
        "context": {"quantity": int(quantity)},
    }

    result: AuthzResult = is_authorized(request, CEDAR_POLICIES, json.dumps(entities))
    if result.allowed:
        return True, "Allowed by AWS Cedar policy"

    if active_role == "PROVIDER" and (not bool(user.get("fssai_verified", False)) or user.get("status") != "ACTIVE"):
        return False, "Cedar Policy Denied: Store must complete 14-digit FSSAI verification & Owner Admin approval."
    if active_role == "RUNNER" and int(user.get("weekly_pickup_count", 0)) >= 4:
        return False, "Cedar Quota Exceeded: Volunteer Runners are capped at 4 runs/week."
    if active_role == "RUNNER" and quantity > 2:
        return False, "Cedar Quota Exceeded: Volunteer Runners can claim at most 2 parcels per pickup."
    return False, f"Denied by AWS Cedar policy for role '{active_role}' on action '{action}'."
