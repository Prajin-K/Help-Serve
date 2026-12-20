"""Production Configuration for Help&Serve (Zero Hardcoded PII or Secrets)."""
import os
from datetime import datetime, time
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")

ENVIRONMENT = os.getenv("ENVIRONMENT", "prod")
LOCAL_MODE = os.getenv("LOCAL_MODE", "false").lower() == "true"
FREE_AUTH_MODE = os.getenv("FREE_AUTH_MODE", "true").lower() == "true"
SMS_PROVIDER = os.getenv("SMS_PROVIDER", "sns")  # sns | msg91 | twilio
SMS_DELIVERY_MODE = os.getenv("SMS_DELIVERY_MODE", "sandbox")  # sandbox | live-dlt
DLT_TEMPLATE_ID = os.getenv("DLT_TEMPLATE_ID", "")
DLT_ENTITY_ID = os.getenv("DLT_ENTITY_ID", "")

AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")
BEDROCK_MODEL_ID = os.getenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0")

# SSM Parameter paths (values stored securely in AWS SSM Parameter Store)
ADMIN_PHONE_SSM_PATH = os.getenv("ADMIN_PHONE_SSM_PATH", "/helpandserve/prod/ADMIN_PHONE_NUMBER")
ADMIN_EMAIL_SSM_PATH = os.getenv("ADMIN_EMAIL_SSM_PATH", "/helpandserve/prod/ADMIN_EMAIL")

USERS_TABLE = os.getenv("USERS_TABLE", "HelpServeUsers")
MENU_TABLE = os.getenv("MENU_TABLE", "HelpServeMenuCatalog")
BOXES_TABLE = os.getenv("BOXES_TABLE", "HelpServeFoodBoxes")
ORDERS_TABLE = os.getenv("ORDERS_TABLE", "HelpServeOrders")
COUPONS_TABLE = os.getenv("COUPONS_TABLE", "HelpServeCoupons")
REVIEWS_TABLE = os.getenv("REVIEWS_TABLE", "HelpServeReviews")
SHELTERS_TABLE = os.getenv("SHELTERS_TABLE", "HelpServeShelters")
RATE_LIMITS_TABLE = os.getenv("RATE_LIMITS_TABLE", "HelpServeRateLimits")
ADMIN_AUDIT_TABLE = os.getenv("ADMIN_AUDIT_TABLE", "HelpServeAdminAuditLog")

MEDIA_BUCKET = os.getenv("MEDIA_BUCKET", "")
USER_POOL_ID = os.getenv("USER_POOL_ID", "")
USER_POOL_CLIENT_ID = os.getenv("USER_POOL_CLIENT_ID", "")
TOKEN_SECRET = os.getenv("TOKEN_SECRET", os.getenv("DEMO_TOKEN_SECRET", "helpandserve-dev-ephemeral-signing-key"))
FCM_SERVER_KEY = os.getenv("FCM_SERVER_KEY", "")

# Business & Safety Constants
RESERVATION_WINDOW_SECONDS = 20 * 60
OTP_EXPIRY_SECONDS = 5 * 60
MAX_OTP_ATTEMPTS = 3
OTP_PER_PHONE_15M_LIMIT = 3
OTP_PER_IP_1H_LIMIT = 10
AI_DAILY_LIMIT = 25
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
PRESIGN_EXPIRY_SECONDS = 60
TTL_ARCHIVE_SECONDS = 48 * 3600

ALLOWED_UPLOAD_CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp", "application/pdf")

SHELF_LIFE_SECONDS = {
    "HOT_MEAL": 4 * 3600,
    "BAKERY": 12 * 3600,
}

# Strict CORS origins (never '*' in production)
_DEFAULT_PROD_ORIGINS = [
    "https://helpandserve.amplify.app",
    "https://localhost",
    "capacitor://localhost",
]
_LOCAL_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]
_ENV_ORIGINS = [o.strip() for o in os.getenv("CORS_ALLOW_ORIGINS", "").split(",") if o.strip()]
CORS_ALLOW_ORIGINS = _ENV_ORIGINS + _DEFAULT_PROD_ORIGINS + (_LOCAL_ORIGINS if ENVIRONMENT != "prod" or LOCAL_MODE else [])
CORS_ALLOW_ORIGIN_REGEX = os.getenv("CORS_ALLOW_ORIGIN_REGEX", r"https://.*\.(amplify\.app|amplifyapp\.com)")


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
