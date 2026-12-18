"""Amazon Cognito Custom Auth Challenge Triggers (Phone + Demo OTP Fallback)."""
from .config import DEMO_OTP_CODE, DEMO_USERS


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
    otp = DEMO_OTP_CODE if phone in DEMO_USERS else DEMO_OTP_CODE
    event["response"]["publicChallengeParameters"] = {"phone": phone, "hint": "Use Demo OTP 123456"}
    event["response"]["privateChallengeParameters"] = {"answer": otp}
    event["response"]["challengeMetadata"] = "DEMO_OTP_CHALLENGE"
    return event


def verify_auth_challenge(event, context):
    expected = event["request"]["privateChallengeParameters"].get("answer", DEMO_OTP_CODE)
    provided = event["request"].get("challengeAnswer", "")
    event["response"]["answerCorrect"] = str(provided).strip() == str(expected).strip()
    return event
