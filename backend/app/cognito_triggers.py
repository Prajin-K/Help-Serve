"""Amazon Cognito Custom Auth Challenge Triggers (Phone + Demo OTP for Test Numbers Only)."""
import secrets
import boto3

from .config import AWS_REGION, DEMO_OTP_CODE, DEMO_USERS, LOCAL_MODE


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
    phone = event["request"]["userAttributes"].get("phone_number", "")
    if phone in DEMO_USERS:
        otp = DEMO_OTP_CODE
        event["response"]["publicChallengeParameters"] = {
            "phone": phone,
            "hint": "Use Demo OTP 123456",
        }
        event["response"]["challengeMetadata"] = "DEMO_OTP_CHALLENGE"
    else:
        otp = f"{secrets.randbelow(900000) + 100000}"
        event["response"]["publicChallengeParameters"] = {"phone": phone}
        event["response"]["challengeMetadata"] = "SMS_OTP_CHALLENGE"
        if not LOCAL_MODE:
            sns = boto3.client("sns", region_name=AWS_REGION)
            sns.publish(
                PhoneNumber=phone,
                Message=f"Your Help&Serve verification code is {otp}. Valid for 10 minutes.",
            )

    event["response"]["privateChallengeParameters"] = {"answer": otp}
    return event


def verify_auth_challenge(event, context):
    expected = event["request"]["privateChallengeParameters"].get("answer", "")
    provided = event["request"].get("challengeAnswer", "")
    event["response"]["answerCorrect"] = bool(expected) and str(provided).strip() == str(expected).strip()
    return event
