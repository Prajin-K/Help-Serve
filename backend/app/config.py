import os
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")

LOCAL_MODE = os.getenv("LOCAL_MODE", "true").lower() == "true"
AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")
BEDROCK_MODEL_ID = os.getenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0")

USERS_TABLE = os.getenv("USERS_TABLE", "HelpServeUsers")
MENU_TABLE = os.getenv("MENU_TABLE", "HelpServeMenuCatalog")
BOXES_TABLE = os.getenv("BOXES_TABLE", "HelpServeFoodBoxes")
ORDERS_TABLE = os.getenv("ORDERS_TABLE", "HelpServeOrders")
COUPONS_TABLE = os.getenv("COUPONS_TABLE", "HelpServeCoupons")
REVIEWS_TABLE = os.getenv("REVIEWS_TABLE", "HelpServeReviews")
MEDIA_BUCKET = os.getenv("MEDIA_BUCKET", "")

DEMO_OTP_CODE = "123456"
RESERVATION_WINDOW_SECONDS = 20 * 60  # 20 minutes
TTL_ARCHIVE_SECONDS = 48 * 3600       # 48h background cleanup only

# Category shelf-life limits (seconds)
SHELF_LIFE_SECONDS = {
    "HOT_MEAL": 4 * 3600,
    "BAKERY": 12 * 3600,
}

# Pre-seeded test phone numbers for the 4-role switcher (Demo OTP: 123456)
DEMO_USERS = {
    "+919000000001": {
        "user_id": "provider-1",
        "name": "Warm Hearth Bakery & Cafe",
        "phone": "+919000000001",
        "roles": ["PROVIDER"],
        "area": "RS Puram, Coimbatore",
        "cuisine": "Bakery & Cafe",
        "store_image_url": "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80",
        "lat": 11.0086,
        "lng": 76.9499,
        "fssai_or_ngo_license": "FSSAI-21226000194821",
        "fssai_verified": True,
        "trust_score": 96,
        "avg_rating": 4.8,
        "review_count": 124,
        "weekly_pickup_count": 0,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
    "+919000000006": {
        "user_id": "provider-2",
        "name": "Kovai Spice Kitchen",
        "phone": "+919000000006",
        "roles": ["PROVIDER"],
        "area": "Peelamedu, Coimbatore",
        "cuisine": "South & North Indian",
        "store_image_url": "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&q=80",
        "lat": 11.0283,
        "lng": 77.0273,
        "fssai_or_ngo_license": "FSSAI-21226000284910",
        "fssai_verified": True,
        "trust_score": 95,
        "avg_rating": 4.7,
        "review_count": 89,
        "weekly_pickup_count": 0,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
    "+919000000007": {
        "user_id": "provider-3",
        "name": "Anand Sweets & Savouries",
        "phone": "+919000000007",
        "roles": ["PROVIDER"],
        "area": "Gandhipuram, Coimbatore",
        "cuisine": "Mithai & Snacks",
        "store_image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80",
        "lat": 11.0183,
        "lng": 76.9674,
        "fssai_or_ngo_license": "FSSAI-21226000375104",
        "fssai_verified": True,
        "trust_score": 98,
        "avg_rating": 4.9,
        "review_count": 210,
        "weekly_pickup_count": 0,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
    "+919000000002": {
        "user_id": "buyer-1",
        "name": "Aarav (Student)",
        "phone": "+919000000002",
        "roles": ["BUYER"],
        "area": "Peelamedu, Coimbatore",
        "fssai_or_ngo_license": "",
        "fssai_verified": False,
        "trust_score": 92,
        "avg_rating": 4.9,
        "followed_vendors": [],
        "weekly_pickup_count": 1,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
    "+919000000003": {
        "user_id": "ngo-1",
        "name": "Asha Night Shelter NGO",
        "phone": "+919000000003",
        "roles": ["NGO", "RUNNER"],
        "area": "Peelamedu, Coimbatore",
        "fssai_or_ngo_license": "NGO-TN-CBE-88412",
        "fssai_verified": True,
        "trust_score": 98,
        "avg_rating": 4.9,
        "weekly_pickup_count": 2,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
    "+919000000004": {
        "user_id": "runner-1",
        "name": "Diya (Volunteer Runner)",
        "phone": "+919000000004",
        "roles": ["RUNNER"],
        "area": "Peelamedu, Coimbatore",
        "fssai_or_ngo_license": "",
        "fssai_verified": True,
        "trust_score": 88,
        "avg_rating": 4.7,
        "weekly_pickup_count": 2,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
    "+919000000005": {
        "user_id": "admin-1",
        "name": "Help&Serve Moderator",
        "phone": "+919000000005",
        "roles": ["ADMIN"],
        "area": "Peelamedu, Coimbatore",
        "fssai_or_ngo_license": "",
        "fssai_verified": True,
        "trust_score": 100,
        "avg_rating": 5.0,
        "weekly_pickup_count": 0,
        "week_key": "2026-W51",
        "status": "ACTIVE",
    },
}


def now_ist() -> datetime:
    return datetime.now(IST)


def now_epoch() -> int:
    return int(now_ist().timestamp())


def today_930pm_ist_epoch(ref: datetime | None = None) -> int:
    dt = ref or now_ist()
    target = datetime.combine(dt.date(), time(21, 30, 0), tzinfo=IST)
    return int(target.timestamp())


def current_week_key(ref: datetime | None = None) -> str:
    dt = ref or now_ist()
    iso = dt.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"
