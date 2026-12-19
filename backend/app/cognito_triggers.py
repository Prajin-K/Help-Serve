"""Production Cognito Auth Challenge, PreTokenGeneration & PostConfirmation Triggers."""
import secrets

from .config import FREE_AUTH_MODE, LOCAL_MODE
from .logging_utils import get_logger, log_event
from .notifications import send_otp_email, send_otp_sms
from .security import is_owner_admin

logger = get_logger("helpandserve.cognito")


def define_auth_challenge(event, context):
    session = event.get("request", {}).get("session", [])
    response = event["response"]

    if not session:
        response["issueTokens"] = False
        response["failAuthentication"] = False
        response["challengeName"] = "CUSTOM_CHALLENGE"
    elif session[-1].get("challengeName") == "CUSTOM_CHALLENGE" and session[-1].get("challengeResult"):
        response["issueTokens"] = True
        response["failAuthentication"] = False
    elif len(session) >= 3:
        response["issueTokens"] = False
        response["failAuthentication"] = True
    else:
        response["issueTokens"] = False
        response["failAuthentication"] = False
        response["challengeName"] = "CUSTOM_CHALLENGE"
    return event


def create_auth_challenge(event, context):
    attrs = event.get("request", {}).get("userAttributes", {})
    phone = attrs.get("phone_number", "")
    email = attrs.get("email", "")
    otp = f"{secrets.randbelow(900000) + 100000}"

    event["response"]["publicChallengeParameters"] = {
        "channel": "email" if (FREE_AUTH_MODE and email and not phone) else "sms"
    }
    event["response"]["privateChallengeParameters"] = {"answer": otp}
    event["response"]["challengeMetadata"] = "PROD_OTP_CHALLENGE"

    if not LOCAL_MODE:
        if phone:
            send_otp_sms(phone, otp)
        elif FREE_AUTH_MODE and email:
            send_otp_email(email, otp)

    log_event(logger, "cognito_challenge_created", phone=phone, email=email)
    return event


def verify_auth_challenge(event, context):
    expected = event.get("request", {}).get("privateChallengeParameters", {}).get("answer", "")
    provided = event.get("request", {}).get("challengeAnswer", "")
    event["response"]["answerCorrect"] = bool(expected) and str(provided).strip() == str(expected).strip()
    return event


def pre_token_generation(event, context):
    """
    Zero-Trust Single-Owner Admin Injection:
    Reads /helpandserve/prod/ADMIN_PHONE_NUMBER from SSM Parameter Store and injects
    the 'Admins' Cognito group ONLY for the exact verified owner identity.
    """
    attrs = event.get("request", {}).get("userAttributes", {})
    phone = attrs.get("phone_number", "")
    email = attrs.get("email", "")
    existing_groups = list(event.get("request", {}).get("groupConfiguration", {}).get("groupsToOverride", []))
    non_admin_groups = [g for g in existing_groups if g != "Admins"]

    if is_owner_admin(phone=phone, email=email):
        groups = non_admin_groups + ["Admins"]
        log_event(logger, "owner_admin_token_granted", phone=phone)
    else:
        groups = non_admin_groups

    event.setdefault("response", {})
    event["response"]["claimsOverrideDetails"] = {
        "groupOverrideDetails": {
            "groupsToOverride": groups,
        }
    }
    return event


def post_confirmation(event, context):
    """Log confirmation without PII leaks; never elevates non-owner users to Admin."""
    attrs = event.get("request", {}).get("userAttributes", {})
    phone = attrs.get("phone_number", "")
    email = attrs.get("email", "")
    owner = is_owner_admin(phone=phone, email=email)
    log_event(logger, "user_post_confirmation", phone=phone, is_owner=owner)
    return event
