# Help&Serve — 2-Phase Surplus Food Rescue & Anti-Scam Network

> **Event:** Winter Hacks (Event #03 · Bharat Builds Tour) — WeMakeDevs × AWS Builder Center  
> **Dates:** December 17 – December 20, 2026  
> **Repository:** https://github.com/Prajin-K/Help-Serve  
> **Live AWS API (`ap-southeast-2`):** `https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com`  
> **Android Package ID:** `in.helpandserve.app`

---

## Overview

**Help&Serve** is a production-hardened, AWS-powered hyper-local surplus food redistribution platform for India. It eliminates daily bakery/cafe food waste and delivers nutritious evening meals to night shelters through a deterministic **2-Phase Waterfall** — **strictly as a mediator with zero in-app payments or escrow**:

1. **Phase I (Daily Closing Drops before 9:30 PM IST):**
   - Verified FSSAI stores list surplus meals (**Transparent Box** or **Mystery Bag**) strictly clamped to **60–80% off locked `MenuCatalog` MRP**.
   - Buyers reserve for **₹0** in the app (20-minute atomic DynamoDB inventory hold), visually inspect the open box at the store counter, show their Pickup OTP, and pay the store directly (**Cash or Store UPI**).
2. **Phase II (9:30 PM IST Automatic Free Rescue Waterfall):**
   - **Amazon EventBridge Scheduler (`Asia/Kolkata`)** automatically flips unclaimed safe boxes to **₹0 Free Rescue** while protecting any active 20-minute buyer holds.
   - **Verified NGOs** claim unlimited boxes with shelter OTP verification (minting ₹30 Phase I community coupons).
   - **Volunteer Runners** operate under **AWS Cedar** quotas (max 2 boxes/pickup, max 4 runs/week) with Google Maps route navigation. Street drop-off photos are processed ephemerally in Lambda RAM (**zero S3 storage**) and logged as `"self-reported"` with zero coupon rewards.

---

## Cloud & Security Architecture

```mermaid
flowchart TB
    User["Mobile / Web PWA & Capacitor Android (AWS Amplify)"] --> APIGW["Amazon API Gateway HTTP API (Throttled, Strict CORS)"]
    APIGW --> FastAPI["AWS Lambda FastAPI + Mangum (512MB, HSTS, CSP, PII-Masked Logs)"]
    Cognito["Amazon Cognito Custom OTP Auth + Rate Limits"] --> FastAPI
    PreToken["Cognito PreTokenGeneration Lambda"] --> SSM["AWS SSM Parameter Store (Single-Owner Admin Secret)"]
    PreToken --> Cognito
    FastAPI --> Cedar["AWS Cedar Engine (Quotas, FSSAI & Admin Policy)"]
    FastAPI --> Strands["Strands Agents + Amazon Bedrock Nova Lite (VisionGate, DisputeAudit, Care AI)"]
    FastAPI --> DDB["Amazon DynamoDB (PITR + SSE + TTL + Atomic ConditionExpression)"]
    FastAPI --> S3["Amazon S3 Private Bucket (AES256, HTTPS-Only Presigned POST <=5MB)"]
    EB["Amazon EventBridge Scheduler (21:30 IST cron, Asia/Kolkata)"] --> SchedLambda["Waterfall Scheduler Lambda"]
    EB -.-> DLQ["Amazon SQS Dead-Letter Queue + CloudWatch Alarm"]
    SchedLambda --> DDB
```

### Key Production Security Guarantees
- **Zero-Trust Single-Owner Admin Lockdown:** Only the verified owner identity stored in AWS SSM (`/helpandserve/prod/ADMIN_PHONE_NUMBER`) receives the `Admins` Cognito group via `PreTokenGeneration` Lambda. Every `/api/admin/*` route enforces JWT + group claim + Cedar policy + immutable `AdminAuditLogTable` logging (`403 Forbidden` for all non-admins).
- **Privacy-First & Indian DPDP Act 2023 Compliant:** `/privacy`, `/terms`, `/delete-account`, explicit signup consent, PII-masked JSON CloudWatch logs, and in-app self-service deletion (`DELETE /api/me`).
- **Mobile & PWA Ready:** Installable PWA (`manifest.webmanifest`, Workbox offline fallback) and Capacitor Android project (`frontend/android`, `in.helpandserve.app`, HTTPS-only `network_security_config.xml`, R8/ProGuard enabled).

---

## Judge Quick-Test Guide (Read-Only Browsing & Live Flows)

1. **Open the Hosted PWA URL (AWS Amplify)** or run the frontend locally against our live `ap-southeast-2` API (`https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com`):
   - **Public Read-Only Store Discovery:** Immediately browse our 3 Coimbatore verified launch stores (**Warm Hearth Bakery & Cafe**, **Kovai Spice Kitchen**, **Anand Sweets & Savouries**), search/filter by dietary tags, open each store's menu to view 60–80% discounted surplus boxes, inspect verified buyer reviews, and view 3 live Coimbatore Night Shelter pins on the **Night Shelters** tab — **no login required**.
2. **Interactive Buyer / Partner Testing:**
   - Clicking **Reserve for ₹0**, **Follow**, **Sign In / Join**, or **Partner Applications** prompts real Mobile/Email OTP verification + DPDP consent.
   - Authenticated Buyers default strictly to the `BUYER` role, can submit **Become a Store Partner (14-digit FSSAI)** or **NGO** applications (gated in `PENDING_APPROVAL` until Owner-Admin review), or enable **Volunteer Runner** quotas.
   - Trying `/api/admin/*` from any standard account returns `403 Forbidden`.
3. **Verify Live API Directly (`curl`):**
   ```bash
   curl https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com/health
   curl https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com/api/boxes
   curl https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com/api/shelters/needs
   ```

---

## Local Setup & Environment Configuration

Copy `frontend/.env.example` to `frontend/.env` (or configure your Amplify build environment):

```env
VITE_API_BASE_URL=https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com
```

### 1. Backend Tests & Local API Server
```powershell
cd backend
..\backend\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:LOCAL_MODE="true"
$env:PYTHONPATH="."
.\.venv\Scripts\pytest.exe tests/test_core.py -v
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend PWA & Capacitor Android Build
```powershell
cd frontend
npm.cmd install
npm.cmd run dev          # Local dev at http://localhost:5173
npm.cmd run build        # Production PWA bundle (dist/)
npm.cmd run cap:sync     # Sync web assets into Android project
npm.cmd run android:aab  # Build release Google Play App Bundle
npm.cmd run android:apk  # Build release APK (direct / Indus Appstore)
```

### 3. Deploy Backend to AWS (`ap-southeast-2`)
```powershell
cd backend
sam validate --template-file template.yaml
sam build
sam deploy --stack-name help-and-serve --region ap-southeast-2 --capabilities CAPABILITY_IAM --resolve-s3
```

---

## AI Tools Disclosure (Winter Hacks Rule 03)

In compliance with **Winter Hacks Rule 03**, the following generative AI tools were used during engineering, UI ideation, and demo production:
- **Antigravity:** Agentic engineering assistant used for full-stack refactoring, AWS SAM/IAM hardening, Capacitor Android scaffolding, and automated test generation.
- **Google Gemini:** Used for architecture ideation, UI/icon asset prototyping, and Bedrock/Strands prompt engineering validation.
- **ElevenLabs:** Used for narration voiceover generation in our submission walkthrough video.

*All runtime product safety, pricing locks (60–80%), food-safety cutoffs (4h/12h), Owner-Admin SSM/Cognito RBAC, and AWS Cedar quotas are enforced deterministically on AWS Lambda/DynamoDB.*

---

## Third-Party Credits & License

- **Frameworks & UI:** [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [FastAPI](https://fastapi.tiangolo.com/), [Capacitor](https://capacitorjs.com/)
- **Icons & Photography:** [Lucide Icons](https://lucide.dev/), [Unsplash](https://unsplash.com/) (food & bakery photography)
- **License:** Released under the [MIT License](LICENSE).
