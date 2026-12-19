"""Production Data & Storage Layer: DynamoDB (PITR + Encrypted) & Private S3."""
from copy import deepcopy
from decimal import Decimal
import hashlib
import math
from typing import Any

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

from .config import (
    ADMIN_AUDIT_TABLE,
    ALLOWED_UPLOAD_CONTENT_TYPES,
    AWS_REGION,
    BOXES_TABLE,
    COUPONS_TABLE,
    LOCAL_MODE,
    MAX_UPLOAD_BYTES,
    MEDIA_BUCKET,
    MENU_TABLE,
    ORDERS_TABLE,
    PRESIGN_EXPIRY_SECONDS,
    RATE_LIMITS_TABLE,
    REVIEWS_TABLE,
    SHELTERS_TABLE,
    USER_POOL_ID,
    USERS_TABLE,
    now_epoch,
)


class ConditionalCheckFailed(Exception):
    """Raised when an atomic DynamoDB ConditionExpression fails."""


def _to_dynamo(obj: Any) -> Any:
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: _to_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_dynamo(v) for v in obj]
    return obj


def _from_dynamo(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, dict):
        return {k: _from_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_from_dynamo(v) for v in obj]
    return obj


def hash_otp(otp: str) -> str:
    return hashlib.sha256(otp.encode("utf-8")).hexdigest()


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


class LocalStore:
    """Clean empty-by-default in-memory store for unit tests (zero hardcoded mock data)."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.users: dict[str, dict[str, Any]] = {}
        self.shelters: dict[str, dict[str, Any]] = {}
        self.menu: list[dict[str, Any]] = []
        self.boxes: dict[str, dict[str, Any]] = {}
        self.orders: dict[str, dict[str, Any]] = {}
        self.coupons: dict[str, dict[str, Any]] = {}
        self.reviews: dict[str, dict[str, Any]] = {}
        self.rate_limits: dict[str, dict[str, Any]] = {}
        self.audit_logs: list[dict[str, Any]] = []


_LOCAL = LocalStore()


class Store:
    def __init__(self) -> None:
        self.local = LOCAL_MODE
        if not self.local:
            self._ddb = boto3.resource("dynamodb", region_name=AWS_REGION)
            self._s3 = boto3.client("s3", region_name=AWS_REGION)
            self._users = self._ddb.Table(USERS_TABLE)
            self._menu = self._ddb.Table(MENU_TABLE)
            self._boxes = self._ddb.Table(BOXES_TABLE)
            self._orders = self._ddb.Table(ORDERS_TABLE)
            self._coupons = self._ddb.Table(COUPONS_TABLE)
            self._reviews = self._ddb.Table(REVIEWS_TABLE)
            self._shelters = self._ddb.Table(SHELTERS_TABLE)
            self._rate_limits = self._ddb.Table(RATE_LIMITS_TABLE)
            self._audit = self._ddb.Table(ADMIN_AUDIT_TABLE)

    # --- Rate Limiting (DynamoDB TTL-backed) ---
    def check_and_increment_rate_limit(self, key: str, limit: int, window_seconds: int) -> bool:
        now = now_epoch()
        if self.local:
            rec = _LOCAL.rate_limits.get(key)
            if not rec or int(rec["ttl_expiry"]) <= now:
                _LOCAL.rate_limits[key] = {"limit_key": key, "count": 1, "ttl_expiry": now + window_seconds}
                return True
            if int(rec["count"]) >= limit:
                return False
            rec["count"] = int(rec["count"]) + 1
            return True

        resp = self._rate_limits.get_item(Key={"limit_key": key})
        rec = resp.get("Item")
        if not rec or int(rec.get("ttl_expiry", 0)) <= now:
            self._rate_limits.put_item(
                Item=_to_dynamo({"limit_key": key, "count": 1, "ttl_expiry": now + window_seconds})
            )
            return True
        if int(rec.get("count", 0)) >= limit:
            return False
        self._rate_limits.update_item(
            Key={"limit_key": key},
            UpdateExpression="SET #c = #c + :inc",
            ExpressionAttributeNames={"#c": "count"},
            ExpressionAttributeValues={":inc": 1},
        )
        return True

    # --- Immutable Admin Audit Log ---
    def write_admin_audit(self, entry: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.audit_logs.append(deepcopy(entry))
            return
        self._audit.put_item(Item=_to_dynamo(entry))

    def list_admin_audits(self) -> list[dict[str, Any]]:
        if self.local:
            return sorted(deepcopy(_LOCAL.audit_logs), key=lambda x: x["timestamp"], reverse=True)
        resp = self._audit.scan()
        return sorted([_from_dynamo(x) for x in resp.get("Items", [])], key=lambda x: x.get("timestamp", 0), reverse=True)

    # --- Users ---
    def get_user(self, user_id: str) -> dict[str, Any] | None:
        if self.local:
            u = _LOCAL.users.get(user_id)
            return deepcopy(u) if u else None
        resp = self._users.get_item(Key={"user_id": user_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def get_user_by_phone(self, phone: str) -> dict[str, Any] | None:
        if self.local:
            for u in _LOCAL.users.values():
                if u.get("phone") == phone and not u.get("deleted"):
                    return deepcopy(u)
            return None
        resp = self._users.scan(FilterExpression=Attr("phone").eq(phone))
        items = [_from_dynamo(i) for i in resp.get("Items", []) if not i.get("deleted")]
        return items[0] if items else None

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        target = email.strip().lower()
        if self.local:
            for u in _LOCAL.users.values():
                if (u.get("email") or "").lower() == target and not u.get("deleted"):
                    return deepcopy(u)
            return None
        resp = self._users.scan(FilterExpression=Attr("email").eq(target))
        items = [_from_dynamo(i) for i in resp.get("Items", []) if not i.get("deleted")]
        return items[0] if items else None

    def put_user(self, user: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.users[user["user_id"]] = deepcopy(user)
            return
        self._users.put_item(Item=_to_dynamo(user))

    def list_users(self) -> list[dict[str, Any]]:
        if self.local:
            return [deepcopy(u) for u in _LOCAL.users.values() if not u.get("deleted")]
        resp = self._users.scan()
        return [_from_dynamo(u) for u in resp.get("Items", []) if not u.get("deleted")]

    def anonymize_and_delete_user(self, user: dict[str, Any]) -> None:
        uid = user["user_id"]
        anon_hash = hashlib.sha256(uid.encode("utf-8")).hexdigest()[:12]
        user["name"] = "Deleted User"
        user["phone"] = f"deleted-{anon_hash}"
        user["email"] = ""
        user["fcm_token"] = ""
        user["followed_vendors"] = []
        user["otp_hash"] = ""
        user["otp_expires"] = 0
        user["status"] = "DELETED"
        user["deleted"] = True
        user["deleted_at"] = now_epoch()
        self.put_user(user)

        if not self.local and USER_POOL_ID and user.get("cognito_username"):
            try:
                cognito = boto3.client("cognito-idp", region_name=AWS_REGION)
                cognito.admin_delete_user(UserPoolId=USER_POOL_ID, Username=user["cognito_username"])
            except Exception:
                pass

    def increment_runner_pickup(self, user_id: str, week_key: str) -> None:
        user = self.get_user(user_id)
        if not user:
            return
        if user.get("week_key") != week_key:
            user["week_key"] = week_key
            user["weekly_pickup_count"] = 1
        else:
            user["weekly_pickup_count"] = int(user.get("weekly_pickup_count", 0)) + 1
        self.put_user(user)

    def adjust_trust(self, user_id: str, delta: int) -> None:
        user = self.get_user(user_id)
        if not user:
            return
        user["trust_score"] = max(0, min(100, int(user.get("trust_score", 80)) + delta))
        self.put_user(user)

    # --- Shelters & Hunger Hotspots ---
    def list_shelters(self) -> list[dict[str, Any]]:
        if self.local:
            return sorted([deepcopy(s) for s in _LOCAL.shelters.values()], key=lambda x: x["shelter_id"])
        resp = self._shelters.scan()
        return sorted([_from_dynamo(x) for x in resp.get("Items", [])], key=lambda x: x["shelter_id"])

    def get_shelter(self, shelter_id: str) -> dict[str, Any] | None:
        if self.local:
            s = _LOCAL.shelters.get(shelter_id)
            return deepcopy(s) if s else None
        resp = self._shelters.get_item(Key={"shelter_id": shelter_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def put_shelter(self, shelter: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.shelters[shelter["shelter_id"]] = deepcopy(shelter)
            return
        self._shelters.put_item(Item=_to_dynamo(shelter))

    def delete_shelter(self, shelter_id: str) -> None:
        if self.local:
            _LOCAL.shelters.pop(shelter_id, None)
            return
        self._shelters.delete_item(Key={"shelter_id": shelter_id})

    # --- MenuCatalog ---
    def list_menu(self, vendor_id: str) -> list[dict[str, Any]]:
        if self.local:
            return [deepcopy(m) for m in _LOCAL.menu if m["vendor_id"] == vendor_id]
        resp = self._menu.query(KeyConditionExpression="vendor_id = :v", ExpressionAttributeValues={":v": vendor_id})
        return [_from_dynamo(x) for x in resp.get("Items", [])]

    def get_menu_item(self, vendor_id: str, item_id: str) -> dict[str, Any] | None:
        if self.local:
            for m in _LOCAL.menu:
                if m["vendor_id"] == vendor_id and m["item_id"] == item_id:
                    return deepcopy(m)
            return None
        resp = self._menu.get_item(Key={"vendor_id": vendor_id, "item_id": item_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def put_menu_item(self, item: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.menu = [m for m in _LOCAL.menu if not (m["vendor_id"] == item["vendor_id"] and m["item_id"] == item["item_id"])]
            _LOCAL.menu.append(deepcopy(item))
            return
        self._menu.put_item(Item=_to_dynamo(item))

    # --- FoodBoxes ---
    def list_boxes(self) -> list[dict[str, Any]]:
        if self.local:
            return sorted([deepcopy(b) for b in _LOCAL.boxes.values()], key=lambda x: x["cooked_at"], reverse=True)
        resp = self._boxes.scan()
        return sorted([_from_dynamo(x) for x in resp.get("Items", [])], key=lambda x: x.get("cooked_at", 0), reverse=True)

    def get_box(self, box_id: str) -> dict[str, Any] | None:
        if self.local:
            b = _LOCAL.boxes.get(box_id)
            return deepcopy(b) if b else None
        resp = self._boxes.get_item(Key={"box_id": box_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def put_box(self, box: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.boxes[box["box_id"]] = deepcopy(box)
            return
        self._boxes.put_item(Item=_to_dynamo(box))

    def reserve_box_atomic(
        self,
        box_id: str,
        buyer_id: str,
        expected_phase: str,
        otp_hash: str,
        now_ts: int,
        expires_ts: int,
    ) -> dict[str, Any]:
        """Atomic 1-record-per-box conditional write preventing concurrent double-booking."""
        if self.local:
            b = _LOCAL.boxes.get(box_id)
            if not b:
                raise ConditionalCheckFailed("Box not found")
            is_avail = b["status"] == "AVAILABLE"
            is_expired_hold = b["status"] == "RESERVED" and int(b.get("reservation_expires", 0)) < now_ts
            if not ((is_avail or is_expired_hold) and b["phase"] == expected_phase and int(b["expires_at"]) > now_ts):
                raise ConditionalCheckFailed("Box is no longer available, expired, or changed phase")
            b["status"] = "RESERVED"
            b["reserved_by"] = buyer_id
            b["reservation_expires"] = expires_ts
            b["pickup_otp_hash"] = otp_hash
            return deepcopy(b)

        try:
            resp = self._boxes.update_item(
                Key={"box_id": box_id},
                UpdateExpression="SET #s = :res, reserved_by = :buyer, reservation_expires = :exp, pickup_otp_hash = :otp",
                ConditionExpression="(#s = :avail OR (#s = :res AND reservation_expires < :now)) AND phase = :phase AND expires_at > :now",
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues=_to_dynamo(
                    {
                        ":res": "RESERVED",
                        ":avail": "AVAILABLE",
                        ":buyer": buyer_id,
                        ":now": now_ts,
                        ":exp": expires_ts,
                        ":otp": otp_hash,
                        ":phase": expected_phase,
                    }
                ),
                ReturnValues="ALL_NEW",
            )
            return _from_dynamo(resp["Attributes"])
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConditionalCheckFailed("Box already claimed, expired, or flipped phase.") from exc
            raise

    # --- Orders ---
    def put_order(self, order: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.orders[order["order_id"]] = deepcopy(order)
            return
        self._orders.put_item(Item=_to_dynamo(order))

    def list_orders(self) -> list[dict[str, Any]]:
        if self.local:
            return sorted([deepcopy(o) for o in _LOCAL.orders.values()], key=lambda x: x["created_at"], reverse=True)
        resp = self._orders.scan()
        return sorted([_from_dynamo(x) for x in resp.get("Items", [])], key=lambda x: x.get("created_at", 0), reverse=True)

    # --- Coupons ---
    def put_coupon(self, coupon: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.coupons[coupon["coupon_id"]] = deepcopy(coupon)
            return
        self._coupons.put_item(Item=_to_dynamo(coupon))

    def list_coupons(self, user_id: str | None = None) -> list[dict[str, Any]]:
        if self.local:
            items = [deepcopy(c) for c in _LOCAL.coupons.values()]
        else:
            items = [_from_dynamo(x) for x in self._coupons.scan().get("Items", [])]
        if user_id:
            items = [c for c in items if c["user_id"] == user_id]
        return items

    # --- Reviews & ReviewTickets ---
    def put_review(self, ticket: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.reviews[ticket["ticket_id"]] = deepcopy(ticket)
            return
        self._reviews.put_item(Item=_to_dynamo(ticket))

    def get_review(self, ticket_id: str) -> dict[str, Any] | None:
        if self.local:
            t = _LOCAL.reviews.get(ticket_id)
            return deepcopy(t) if t else None
        resp = self._reviews.get_item(Key={"ticket_id": ticket_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def list_reviews(self) -> list[dict[str, Any]]:
        if self.local:
            return sorted([deepcopy(r) for r in _LOCAL.reviews.values()], key=lambda x: x["created_at"], reverse=True)
        resp = self._reviews.scan()
        return sorted([_from_dynamo(x) for x in resp.get("Items", [])], key=lambda x: x.get("created_at", 0), reverse=True)

    # --- Hardened S3 Presigned POST (60s expiry, 5MB max, strict image MIME) ---
    def create_presigned_upload(self, s3_key: str, content_type: str = "image/jpeg") -> dict[str, Any]:
        if content_type not in ALLOWED_UPLOAD_CONTENT_TYPES:
            raise ValueError(f"Unsupported image type '{content_type}'. Allowed: {ALLOWED_UPLOAD_CONTENT_TYPES}")
        if self.local or not MEDIA_BUCKET:
            return {
                "upload_url": "",
                "fields": {},
                "s3_key": s3_key,
                "method": "LOCAL",
                "max_bytes": MAX_UPLOAD_BYTES,
                "expires_in": PRESIGN_EXPIRY_SECONDS,
            }
        post = self._s3.generate_presigned_post(
            Bucket=MEDIA_BUCKET,
            Key=s3_key,
            Fields={"Content-Type": content_type},
            Conditions=[
                {"Content-Type": content_type},
                ["content-length-range", 1, MAX_UPLOAD_BYTES],
            ],
            ExpiresIn=PRESIGN_EXPIRY_SECONDS,
        )
        return {
            "upload_url": post["url"],
            "fields": post["fields"],
            "s3_key": s3_key,
            "method": "POST",
            "max_bytes": MAX_UPLOAD_BYTES,
            "expires_in": PRESIGN_EXPIRY_SECONDS,
        }


store = Store()
