"""Pluggable SMS/Email OTP Delivery & Firebase Cloud Messaging (FCM) Push Adapter."""
import json
import os
import urllib.request
from typing import Any

import boto3

from .config import (
    AWS_REGION,
    DLT_ENTITY_ID,
    DLT_TEMPLATE_ID,
    FCM_SERVER_KEY,
    FREE_AUTH_MODE,
    LOCAL_MODE,
    SMS_DELIVERY_MODE,
    SMS_PROVIDER,
)
from .logging_utils import get_logger, log_event

logger = get_logger("helpandserve.notifications")


def send_otp_sms(phone: str, otp: str) -> dict[str, Any]:
    """
    Send OTP via configured SMS provider (AWS SNS, MSG91, Twilio).
    Never raises HTTP 500 on AWS SNS Sandbox / missing Indian DLT registration:
    returns sandbox_fallback=True when SMS_DELIVERY_MODE != 'live-dlt' and delivery fails.
    """
    if LOCAL_MODE:
        return {"delivered": True, "provider": "local-test-adapter", "sandbox_fallback": False}

    msg = f"Your Help&Serve verification code is {otp}. Valid for 5 minutes."

    try:
        if SMS_PROVIDER == "msg91":
            auth_key = os.getenv("MSG91_AUTH_KEY", "")
            if not auth_key:
                raise RuntimeError("MSG91_AUTH_KEY not configured")
            payload = json.dumps(
                {
                    "template_id": DLT_TEMPLATE_ID,
                    "mobiles": phone.lstrip("+"),
                    "var1": otp,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://control.msg91.com/api/v5/flow/",
                data=payload,
                headers={"authkey": auth_key, "Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                return {"delivered": resp.status < 300, "provider": "msg91", "sandbox_fallback": False}

        if SMS_PROVIDER == "twilio":
            sid = os.getenv("TWILIO_ACCOUNT_SID", "")
            tok = os.getenv("TWILIO_AUTH_TOKEN", "")
            from_num = os.getenv("TWILIO_FROM_NUMBER", "")
            if not (sid and tok and from_num):
                raise RuntimeError("Twilio env vars not configured")
            import base64
            import urllib.parse

            data = urllib.parse.urlencode({"To": phone, "From": from_num, "Body": msg}).encode("utf-8")
            creds = base64.b64encode(f"{sid}:{tok}".encode("utf-8")).decode("ascii")
            req = urllib.request.Request(
                f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                data=data,
                headers={"Authorization": f"Basic {creds}"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                return {"delivered": resp.status < 300, "provider": "twilio", "sandbox_fallback": False}

        # Default: Amazon SNS (with optional DLT attributes for India)
        sns = boto3.client("sns", region_name=AWS_REGION)
        attrs: dict[str, dict[str, str]] = {
            "AWS.SNS.SMS.SMSType": {"DataType": "String", "StringValue": "Transactional"},
        }
        if DLT_ENTITY_ID:
            attrs["AWS.MM.SMS.EntityId"] = {"DataType": "String", "StringValue": DLT_ENTITY_ID}
        if DLT_TEMPLATE_ID:
            attrs["AWS.MM.SMS.TemplateId"] = {"DataType": "String", "StringValue": DLT_TEMPLATE_ID}
        sns.publish(PhoneNumber=phone, Message=msg, MessageAttributes=attrs)
        return {"delivered": True, "provider": "aws-sns", "sandbox_fallback": False}
    except Exception as exc:
        log_event(
            logger,
            "sms_delivery_sandbox_fallback",
            phone=phone,
            provider=SMS_PROVIDER,
            delivery_mode=SMS_DELIVERY_MODE,
            error=type(exc).__name__,
        )
        if SMS_DELIVERY_MODE == "live-dlt":
            raise
        return {
            "delivered": False,
            "provider": SMS_PROVIDER,
            "sandbox_fallback": True,
            "reason": type(exc).__name__,
        }


def send_otp_email(email: str, otp: str) -> dict[str, Any]:
    """Free-tier Email OTP delivery via Amazon SES when FREE_AUTH_MODE=true."""
    if LOCAL_MODE or not FREE_AUTH_MODE:
        return {"delivered": True, "provider": "local-email-adapter"}

    sender = os.getenv("SES_FROM_EMAIL", "")
    if not sender:
        log_event(logger, "email_otp_ses_sender_missing")
        return {"delivered": False, "provider": "ses-unconfigured"}

    ses = boto3.client("ses", region_name=AWS_REGION)
    ses.send_email(
        Source=sender,
        Destination={"ToAddresses": [email]},
        Message={
            "Subject": {"Data": "Help&Serve Verification Code"},
            "Body": {"Text": {"Data": f"Your Help&Serve login code is {otp}. Valid for 5 minutes."}},
        },
    )
    return {"delivered": True, "provider": "aws-ses"}


def send_push_notification(fcm_token: str | None, title: str, body: str, data: dict[str, Any] | None = None) -> bool:
    """Best-effort Firebase Cloud Messaging (FCM) notification dispatch."""
    if not fcm_token or LOCAL_MODE or not FCM_SERVER_KEY:
        return False
    try:
        payload = json.dumps(
            {
                "to": fcm_token,
                "notification": {"title": title, "body": body},
                "data": data or {},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://fcm.googleapis.com/fcm/send",
            data=payload,
            headers={
                "Authorization": f"key={FCM_SERVER_KEY}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status < 300
    except Exception as exc:
        log_event(logger, "fcm_push_failed", error=type(exc).__name__)
        return False
