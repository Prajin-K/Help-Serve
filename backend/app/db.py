"""Data & Storage Layer: DynamoDB (AWS) + In-Memory Store (Local Dev/Test)."""
from copy import deepcopy
from decimal import Decimal
import hashlib
from typing import Any

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

from .config import (
    AWS_REGION,
    BOXES_TABLE,
    COUPONS_TABLE,
    DEMO_USERS,
    LOCAL_MODE,
    MEDIA_BUCKET,
    MENU_TABLE,
    ORDERS_TABLE,
    REVIEWS_TABLE,
    SHELF_LIFE_SECONDS,
    TTL_ARCHIVE_SECONDS,
    USERS_TABLE,
    now_epoch,
    today_930pm_ist_epoch,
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


# ---------------------------------------------------------------------------
# Seeded MenuCatalog & Demo Data
# ---------------------------------------------------------------------------
SEED_MENU = [
    {
        "vendor_id": "provider-1",
        "item_id": "menu-1",
        "item_name": "Artisan Sourdough & Croissant Box",
        "category": "BAKERY",
        "locked_mrp": 450,
        "dietary_tag": "Eggless",
        "image_url": "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-1/bakery-menu.jpg",
    },
    {
        "vendor_id": "provider-1",
        "item_id": "menu-2",
        "item_name": "Assorted Eggless Pastry Box",
        "category": "BAKERY",
        "locked_mrp": 330,
        "dietary_tag": "Eggless",
        "image_url": "https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-1/pastry-menu.jpg",
    },
    {
        "vendor_id": "provider-1",
        "item_id": "menu-3",
        "item_name": "Jain Winter Millet Khichdi & Sabzi Box",
        "category": "HOT_MEAL",
        "locked_mrp": 280,
        "dietary_tag": "Jain",
        "image_url": "https://images.unsplash.com/photo-1596797038530-2c107229654b?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-1/jain-menu.jpg",
    },
    {
        "vendor_id": "provider-2",
        "item_id": "menu-4",
        "item_name": "Hot Paneer Tikka & Dal Makhani Thali",
        "category": "HOT_MEAL",
        "locked_mrp": 320,
        "dietary_tag": "Pure Veg",
        "image_url": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-2/thali-menu.jpg",
    },
    {
        "vendor_id": "provider-2",
        "item_id": "menu-5",
        "item_name": "Jain Winter Millet Khichdi & Sabzi Box",
        "category": "HOT_MEAL",
        "locked_mrp": 280,
        "dietary_tag": "Jain",
        "image_url": "https://images.unsplash.com/photo-1596797038530-2c107229654b?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-2/khichdi-menu.jpg",
    },
    {
        "vendor_id": "provider-3",
        "item_id": "menu-6",
        "item_name": "Evening Samosa & Kachori Platter",
        "category": "HOT_MEAL",
        "locked_mrp": 240,
        "dietary_tag": "Pure Veg",
        "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-3/snacks-menu.jpg",
    },
    {
        "vendor_id": "provider-3",
        "item_id": "menu-7",
        "item_name": "Festive Dry-Fruit Mithai Box",
        "category": "BAKERY",
        "locked_mrp": 400,
        "dietary_tag": "Eggless",
        "image_url": "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&q=80",
        "menu_scan_s3_key": "menus/provider-3/mithai-menu.jpg",
    },
]


def _initial_seed_boxes() -> list[dict[str, Any]]:
    now = now_epoch()
    p2 = today_930pm_ist_epoch()
    if p2 <= now:
        p2 = now + 3600  # Keep Phase I demo boxes active if started after 9:30 PM
    return [
        {
            "box_id": "box-demo-1",
            "vendor_id": "provider-1",
            "vendor_name": "Warm Hearth Bakery & Cafe",
            "area": "RS Puram, Coimbatore",
            "item_id": "menu-1",
            "item_name": "Artisan Sourdough & Croissant Box",
            "category": "BAKERY",
            "dietary_tag": "Eggless",
            "box_type": "MYSTERY",
            "allergens": ["Contains Dairy", "Gluten"],
            "image_url": "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80",
            "cooked_at": now - 900,
            "locked_mrp": 450,
            "price": 135,  # 70% off
            "discount_pct": 70,
            "phase": "PHASE_1",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": p2,
            "expires_at": (now - 900) + SHELF_LIFE_SECONDS["BAKERY"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Fresh sealed bakery box."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
        {
            "box_id": "box-demo-p1-2",
            "vendor_id": "provider-1",
            "vendor_name": "Warm Hearth Bakery & Cafe",
            "area": "RS Puram, Coimbatore",
            "item_id": "menu-2",
            "item_name": "Assorted Eggless Pastry Box",
            "category": "BAKERY",
            "dietary_tag": "Eggless",
            "box_type": "TRANSPARENT",
            "allergens": ["Contains Dairy", "Gluten"],
            "image_url": "https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&q=80",
            "cooked_at": now - 1500,
            "locked_mrp": 330,
            "price": 99,
            "discount_pct": 70,
            "phase": "PHASE_1",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": p2,
            "expires_at": (now - 1500) + SHELF_LIFE_SECONDS["BAKERY"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Fresh sealed pastry box."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
        {
            "box_id": "box-demo-p1-3",
            "vendor_id": "provider-2",
            "vendor_name": "Kovai Spice Kitchen",
            "area": "Peelamedu, Coimbatore",
            "item_id": "menu-4",
            "item_name": "Hot Paneer Tikka & Dal Makhani Thali",
            "category": "HOT_MEAL",
            "dietary_tag": "Pure Veg",
            "box_type": "TRANSPARENT",
            "allergens": ["Contains Dairy"],
            "image_url": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80",
            "cooked_at": now - 1800,
            "locked_mrp": 320,
            "price": 96,
            "discount_pct": 70,
            "phase": "PHASE_1",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": p2,
            "expires_at": (now - 1800) + SHELF_LIFE_SECONDS["HOT_MEAL"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Sealed hot meal thali."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
        {
            "box_id": "box-demo-p1-4",
            "vendor_id": "provider-2",
            "vendor_name": "Kovai Spice Kitchen",
            "area": "Peelamedu, Coimbatore",
            "item_id": "menu-5",
            "item_name": "Jain Winter Millet Khichdi & Sabzi Box",
            "category": "HOT_MEAL",
            "dietary_tag": "Jain",
            "box_type": "TRANSPARENT",
            "allergens": [],
            "image_url": "https://images.unsplash.com/photo-1596797038530-2c107229654b?w=600&q=80",
            "cooked_at": now - 2100,
            "locked_mrp": 280,
            "price": 84,
            "discount_pct": 70,
            "phase": "PHASE_1",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": p2,
            "expires_at": (now - 2100) + SHELF_LIFE_SECONDS["HOT_MEAL"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Fresh warm Jain khichdi pack."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
        {
            "box_id": "box-demo-p1-5",
            "vendor_id": "provider-3",
            "vendor_name": "Anand Sweets & Savouries",
            "area": "Gandhipuram, Coimbatore",
            "item_id": "menu-6",
            "item_name": "Evening Samosa & Kachori Platter",
            "category": "HOT_MEAL",
            "dietary_tag": "Pure Veg",
            "box_type": "TRANSPARENT",
            "allergens": ["Gluten"],
            "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80",
            "cooked_at": now - 2400,
            "locked_mrp": 240,
            "price": 72,
            "discount_pct": 70,
            "phase": "PHASE_1",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": p2,
            "expires_at": (now - 2400) + SHELF_LIFE_SECONDS["HOT_MEAL"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Crisp evening snack box."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
        {
            "box_id": "box-demo-p1-6",
            "vendor_id": "provider-3",
            "vendor_name": "Anand Sweets & Savouries",
            "area": "Gandhipuram, Coimbatore",
            "item_id": "menu-7",
            "item_name": "Festive Dry-Fruit Mithai Box",
            "category": "BAKERY",
            "dietary_tag": "Eggless",
            "box_type": "MYSTERY",
            "allergens": ["Contains Nuts", "Contains Dairy"],
            "image_url": "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&q=80",
            "cooked_at": now - 2700,
            "locked_mrp": 400,
            "price": 160,
            "discount_pct": 60,
            "phase": "PHASE_1",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": p2,
            "expires_at": (now - 2700) + SHELF_LIFE_SECONDS["BAKERY"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Assorted festive mithai box."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
        {
            "box_id": "box-demo-2",
            "vendor_id": "provider-2",
            "vendor_name": "Kovai Spice Kitchen",
            "area": "Peelamedu, Coimbatore",
            "item_id": "menu-4",
            "item_name": "Hot Paneer Tikka & Dal Makhani Thali",
            "category": "HOT_MEAL",
            "dietary_tag": "Pure Veg",
            "box_type": "TRANSPARENT",
            "allergens": ["Contains Dairy"],
            "image_url": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80",
            "cooked_at": now - 1800,
            "locked_mrp": 320,
            "price": 0,
            "discount_pct": 100,
            "phase": "PHASE_2",
            "status": "AVAILABLE",
            "reserved_by": None,
            "reservation_expires": 0,
            "pickup_otp_hash": None,
            "phase2_at": now - 60,
            "expires_at": (now - 1800) + SHELF_LIFE_SECONDS["HOT_MEAL"],
            "packed_photo_s3_key": "",
            "ai_check": {"passed": True, "flagged": False, "summary": "Sealed hot meal container."},
            "ttl_cleanup": now + TTL_ARCHIVE_SECONDS,
        },
    ]


def _initial_seed_shelters() -> list[dict[str, Any]]:
    now = now_epoch()
    return [
        {
            "user_id": "shelter-1",
            "entity_type": "SHELTER",
            "shelter_id": "shelter-1",
            "name": "Peelamedu Night Shelter",
            "area": "Peelamedu, Coimbatore",
            "lat": 11.0245,
            "lng": 77.0028,
            "meals_needed": 18,
            "urgency": "HIGH",
            "updated_at": now,
        },
        {
            "user_id": "shelter-2",
            "entity_type": "SHELTER",
            "shelter_id": "shelter-2",
            "name": "Gandhipuram Bus Stand Hotspot",
            "area": "Gandhipuram, Coimbatore",
            "lat": 11.0183,
            "lng": 76.9674,
            "meals_needed": 12,
            "urgency": "HIGH",
            "updated_at": now,
        },
        {
            "user_id": "shelter-3",
            "entity_type": "SHELTER",
            "shelter_id": "shelter-3",
            "name": "CMCH Hospital Waiting Area",
            "area": "Gopalapuram, Coimbatore",
            "lat": 10.9965,
            "lng": 76.9708,
            "meals_needed": 6,
            "urgency": "MEDIUM",
            "updated_at": now,
        },
    ]


class LocalStore:
    """Thread-safe-enough single-process in-memory store mirroring DynamoDB semantics."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.users: dict[str, dict[str, Any]] = {u["user_id"]: deepcopy(u) for u in DEMO_USERS.values()}
        self.shelters: dict[str, dict[str, Any]] = {s["shelter_id"]: s for s in _initial_seed_shelters()}
        self.menu: list[dict[str, Any]] = deepcopy(SEED_MENU)
        self.boxes: dict[str, dict[str, Any]] = {b["box_id"]: b for b in _initial_seed_boxes()}
        self.orders: dict[str, dict[str, Any]] = {}
        self.coupons: dict[str, dict[str, Any]] = {}
        self.reviews: dict[str, dict[str, Any]] = {}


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

    # --- Seed helper for AWS DynamoDB ---
    def ensure_seed_data(self) -> dict[str, int]:
        if self.local:
            return {"users": len(_LOCAL.users), "menu": len(_LOCAL.menu), "boxes": len(_LOCAL.boxes)}
        for u in DEMO_USERS.values():
            try:
                self._users.put_item(
                    Item=_to_dynamo(u),
                    ConditionExpression="attribute_not_exists(user_id)",
                )
            except ClientError:
                pass
        for m in SEED_MENU:
            try:
                self._menu.put_item(
                    Item=_to_dynamo(m),
                    ConditionExpression="attribute_not_exists(item_id)",
                )
            except ClientError:
                pass
        for b in _initial_seed_boxes():
            try:
                self._boxes.put_item(
                    Item=_to_dynamo(b),
                    ConditionExpression="attribute_not_exists(box_id)",
                )
            except ClientError:
                pass
        for s in _initial_seed_shelters():
            try:
                self._users.put_item(
                    Item=_to_dynamo(s),
                    ConditionExpression="attribute_not_exists(user_id)",
                )
            except ClientError:
                pass
        return {"users": len(DEMO_USERS), "menu": len(SEED_MENU), "boxes": len(_initial_seed_boxes()), "shelters": 3}

    # --- Shelters & Hunger Hotspots ---
    def list_shelters(self) -> list[dict[str, Any]]:
        if self.local:
            return sorted([deepcopy(s) for s in _LOCAL.shelters.values()], key=lambda x: x["shelter_id"])
        resp = self._users.scan(FilterExpression=Attr("entity_type").eq("SHELTER"))
        items = [_from_dynamo(x) for x in resp.get("Items", [])]
        if not items:
            items = _initial_seed_shelters()
            for s in items:
                self.put_shelter(s)
        return sorted(items, key=lambda x: x["shelter_id"])

    def get_shelter(self, shelter_id: str) -> dict[str, Any] | None:
        if self.local:
            s = _LOCAL.shelters.get(shelter_id)
            return deepcopy(s) if s else None
        resp = self._users.get_item(Key={"user_id": shelter_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item and item.get("entity_type") == "SHELTER" else None

    def put_shelter(self, shelter: dict[str, Any]) -> None:
        data = deepcopy(shelter)
        data["user_id"] = data["shelter_id"]
        data["entity_type"] = "SHELTER"
        if self.local:
            _LOCAL.shelters[data["shelter_id"]] = data
            return
        self._users.put_item(Item=_to_dynamo(data))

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
                if u["phone"] == phone:
                    return deepcopy(u)
            return None
        resp = self._users.scan(FilterExpression=Attr("phone").eq(phone))
        items = resp.get("Items", [])
        return _from_dynamo(items[0]) if items else None

    def put_user(self, user: dict[str, Any]) -> None:
        if self.local:
            _LOCAL.users[user["user_id"]] = deepcopy(user)
            return
        self._users.put_item(Item=_to_dynamo(user))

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

    # --- S3 Presigned URLs ---
    def create_presigned_upload(self, s3_key: str, content_type: str = "image/jpeg") -> dict[str, str]:
        if self.local or not MEDIA_BUCKET:
            return {"upload_url": "", "s3_key": s3_key, "mode": "local-inline"}
        url = self._s3.generate_presigned_url(
            ClientMethod="put_object",
            Params={"Bucket": MEDIA_BUCKET, "Key": s3_key, "ContentType": content_type},
            ExpiresIn=600,
        )
        return {"upload_url": url, "s3_key": s3_key, "mode": "s3-presigned"}


store = Store()
