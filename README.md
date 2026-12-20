<div align="center">

# Help&Serve — Save Food. Beat Waste. Feed India.

**India’s Serverless, Two-Phase Surplus Food Rescue Network — Built on AWS**

[![Live App](https://img.shields.io/badge/Live%20PWA-AWS%20Amplify-EA580C?style=for-the-badge&logo=awsamplify&logoColor=white)](https://helpandserve.amplify.app)
[![Backend API](https://img.shields.io/badge/Live%20API-AWS%20SAM%20(ap--southeast--2)-1B4332?style=for-the-badge&logo=amazonaws&logoColor=white)](https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com/health)
[![Tests](https://img.shields.io/badge/Pytest-6%2F6%20Passing-16A34A?style=for-the-badge&logo=pytest&logoColor=white)](backend/tests/test_core.py)
[![License: MIT](https://img.shields.io/badge/License-MIT-2C1A0E?style=for-the-badge)](LICENSE)

[**Try the Live App**](https://helpandserve.amplify.app) · [**API Health Check**](https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com/health) · [**Watch Demo Video**]([PASTE_YOUR_YOUTUBE_LINK_HERE])

</div>

---

## Why Help&Serve Exists: Two Crises Happening on the Same Street

Every winter night across India, as temperatures drop and cities wind down after 9:00 PM, two heartbreaking realities play out just streets apart:

- **The Hunger Crisis:** According to the United Nations **SOFI (State of Food Security and Nutrition in the World)** reports, approximately **172 million people in India (~12% of the population)** suffer from chronic undernourishment, and over **520 million people (~35.5%)** cannot afford a daily healthy meal. On cold winter nights, night shelters, bus stands, and hospital waiting areas routinely run short of warm food.
- **The Food Waste Crisis:** At the exact same moment, according to the **UNEP Food Waste Index Report**, India discards **78.2 million tonnes** of food annually in households alone—and when **food service (bakeries, cafes, restaurants: ~46 million tonnes)** and **retail (~13.7 million tonnes)** are included, total food waste approaches **~138 million tonnes every year**. Every evening at closing time, local bakeries and kitchens throw away trays of fresh, perfectly edible food simply because it cannot be sold the next morning.

> **Our Core Question:** *If fresh, unsold food is being dumped at 9:30 PM while students, daily-wage earners, and night shelters go hungry just streets away—why isn’t there a zero-friction bridge connecting them?*

That is why we built **Help&Serve**.

---

## The Win-Win Economics: Why Two Phases?

Most charity-only apps fail because small bakeries and cafes cannot afford to absorb 100% financial losses every day. Most commercial delivery apps fail because high commissions (25–35%), payment escrow delays, and fake "discounts" hurt both small shops and budget-conscious locals.

**Help&Serve solves both with a zero-escrow, automated two-phase model:**

### Phase I (`7:30 PM – 9:30 PM IST`): 60–80% Off Closing-Hour Surplus — A Win-Win
- **For Local Bakeries & Kitchens (Zero Dead Loss):** Instead of dumping fresh unsold food into the bin at a **100% loss**, FSSAI-verified stores recover **20–40% of their cost** on closing-hour inventory—with **zero platform commissions** and **zero in-app payment escrow** (buyers pay the store directly at the counter via Cash or Store UPI).
- **For Students, Workers & Locals in Financial Crunch:** College students, migrants, and families facing tight budgets get fresh, FSSAI-verified meals and bakery boxes at **60–80% off true locked MRP** (for example, a ₹380 pastry box for ₹114).
- **Anti-Fake-MRP Guarantee:** Store items are selected from an Admin-approved **locked `MenuCatalog`**, and our FastAPI backend mathematically clamps every Phase I price strictly between **60% and 80% off**—making inflated "fake MRPs" impossible.

### Phase II (`After 9:30 PM IST`): Automated ₹0 Free Rescue for Night Shelters
- At **9:30 PM IST (`Asia/Kolkata`)**, **Amazon EventBridge Scheduler** automatically flips all remaining unsold, safe boxes to **₹0 Free Rescue**—while **protecting any active 20-minute buyer reservations** already in progress.
- **Verified NGOs** (unlimited claims) and **AWS Cedar–governed Volunteer Runners** (strictly capped at `≤2 boxes/pickup` and `≤4 runs/week` to prevent abuse) route directly to live Coimbatore night shelter & hunger-hotspot pins:
  - **Peelamedu Night Shelter**
  - **Gandhipuram Bus Stand Hotspot**
  - **CMCH Hospital Waiting Area**
- **Verified Delivery & Incentives:** Entering the shelter caretaker’s **4-digit NGO OTP** atomically decrements the shelter’s live meal need and mints a **₹30 Phase I reward coupon** for the volunteer runner. For ad-hoc street handovers, a privacy-first **RAM-only AI check** runs in Lambda memory with **zero S3 photo storage**.

---

## Live Production Links

| Component | Live Endpoint / Status |
| :--- | :--- |
| **Live Installable PWA (AWS Amplify)** | https://helpandserve.amplify.app |
| **Live Serverless API (AWS SAM · `ap-southeast-2`)** | https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com/health |
| **Public GitHub Repository** | https://github.com/Prajin-K/Help-Serve |
| **Demo Video (< 3 min)** | `[PASTE_YOUR_YOUTUBE_LINK_HERE]` |

> **Instant Judge Access:** Opening [`https://helpandserve.amplify.app`](https://helpandserve.amplify.app) immediately loads the **live Coimbatore Store Directory** (Warm Hearth Bakery & Cafe, Kovai Spice Kitchen, Anand Sweets & Savouries) and the **live Night Shelters Google Map** in read-only mode—no sign-in wall blocking discovery.
>
> **Mobile OTP Testing Note:** Because live Indian telecom SMS requires paid TRAI DLT Entity/Template approval, our backend defaults to **Sandbox OTP mode** (`SMS_DELIVERY_MODE != "live-dlt"`), displaying a clean **Sandbox Verification Code** banner right inside the OTP step while enforcing real DynamoDB OTP hashing, 5-minute TTL, rate limits, and Owner-Only Admin SSM lockdown. Flipping `SMS_DELIVERY_MODE=live-dlt` activates live Indian carrier SMS with zero code changes.

---

## Key Features Across All 4 Roles

### 1. Unified 3-Tab Auth (`User | Store Owner | NGO`) + Hidden Owner Admin
- **User (Buyer):** Clean `+91` 10-digit Mobile OTP login with DPDP Act consent.
- **Store Owner:** Register directly with Store Name, Area, **14-digit FSSAI License Number**, FSSAI Certificate upload (Img/PDF), and Storefront photo—routed to the Owner-Admin verification queue before listing.
- **NGO / Runner:** Register with Organization Name, Operating Area, and **NGO Registration ID (Darpan / 12A / 80G / Society Reg No.) + official proof upload**.
- **Owner-Only Admin (Hidden):** Zero public Admin buttons or role-switchers exist anywhere in the UI. Admin privileges are injected strictly by the backend via **AWS SSM Parameter Store** (`/helpandserve/prod/ADMIN_PHONE_NUMBER`).

### 2. Mediator-Only Counter Pickup (Zero Escrow, No QR Friction)
1. Browse by **Store Directory → Store Menu** with dietary chips (`Pure Veg`, `Eggless`, `Jain Option`), allergen disclosures, and `cooked_at` safety cutoffs (4h hot meals / 12h bakery items).
2. Tap **Reserve for ₹0** → creates an atomic **20-minute hold** in DynamoDB (`ConditionExpression` prevents double-booking).
3. Walk to the counter, **spot-check the open box**, show Pickup Code `#FB-XXXX` to the cashier, and **pay the store directly** (Cash or Store UPI).
4. Unlock **Verified Reviews** only after completed pickup.

### 3. Deterministic Safety vs. Cognitive AI
We deliberately separate **hard safety/financial rules** from **AI reasoning**:
- **Deterministic Core (FastAPI + AWS Cedar + DynamoDB):** 60–80% price clamping, `cooked_at` safety cutoffs, atomic 1-record-per-box reservation locks, Runner quotas (`≤2 boxes/pickup`, `≤4 runs/week`, `trust ≥60`), and Owner-Admin RBAC.
- **Cognitive AI (Strands Agents + Amazon Bedrock):**
  - **VisionGate:** Audits provider packaging photos for cleanliness & seal integrity before publishing.
  - **DisputeAudit:** Compares packed-at-store vs. counter-complaint photos and routes unclear disputes to the **Human-in-the-Loop Admin Review Queue** (never blind auto-strikes).
  - **Help&Serve Care AI:** Role-aware in-app assistant with quick-reply chips.

---

## Serverless AWS + Open-Source Architecture

```text
  [ React + Tailwind PWA (AWS Amplify) ]  &  [ Capacitor Android App ]
                     │  HTTPS + Strict CORS
                     ▼
        [ Amazon API Gateway (HTTP API) ]  ← Throttling + JWT Auth
                     │
                     ▼
     [ AWS Lambda — FastAPI (AWS SAM) ]
       ├── Amazon Cognito + SSM Parameter Store  (Phone OTP & Hidden Owner-Admin Lockdown)
       ├── AWS Cedar (Open Source)               (Runner Quotas & FSSAI Authorization Policies)
       ├── Strands Agents (Open Source) + Bedrock(VisionGate, DisputeAudit & Care AI)
       ├── Amazon DynamoDB                       (Atomic Locks, PITR, TTL, RateLimits, AdminAuditLog)
       └── Amazon S3 (Private, AES256, HTTPS)    (Presigned FSSAI/NGO/Dispute Uploads · 0 S3 for Street Drops)
                     ▲
                     │  Nightly 21:30 IST (Asia/Kolkata)
   [ Amazon EventBridge Scheduler ] ──▶ [ Amazon SQS DLQ + CloudWatch Alarms ]
```

| AWS / Open-Source Service | Role in Help&Serve |
| :--- | :--- |
| **AWS Amplify** | Hosts the live installable React + Tailwind PWA (`helpandserve.amplify.app`) with GitHub auto-deploys. |
| **Amazon API Gateway & AWS Lambda** | Serverless FastAPI compute (`backend/template.yaml`) with stage throttling, strict CORS, and security headers. |
| **Amazon Cognito & SSM Parameter Store** | Mobile OTP auth, JWT role claims, and Owner-Only Admin elevation via `PreTokenGeneration` / `PostConfirmation` triggers reading `/helpandserve/prod/ADMIN_PHONE_NUMBER`. |
| **AWS Cedar (Open Source)** | Deterministic authorization for runner pickup/weekly quotas, FSSAI store verification, and Admin actions (`backend/app/cedar_authz.py`). |
| **Strands Agents (Open Source) + Amazon Bedrock** | Cognitive VisionGate packaging checks, DisputeAudit evidence comparison, and role-aware Care AI (`backend/app/strands_agent.py`). |
| **Amazon EventBridge Scheduler + SQS DLQ** | Automated nightly `21:30 IST` Phase I → Phase II waterfall flip with dead-letter recovery (`backend/app/scheduler.py`). |
| **Amazon DynamoDB** | Atomic `ConditionExpression` box holds, PITR, encryption at rest, TTL cleanup, OTP rate limits, and immutable `AdminAuditLog`. |
| **Amazon S3** | Private AES256 encrypted, HTTPS-only presigned uploads for verified store/NGO/dispute media. |

---

## Security, Privacy & Compliance

- **Zero Secrets / Zero PII in Git:** All admin credentials and keys live in AWS SSM Parameter Store (`SecureString`), never in code or `.env` files. CloudWatch logs mask PII automatically (`backend/app/logging_utils.py`).
- **Strict CORS & OWASP Guardrails:** API Gateway and FastAPI explicitly allow only `https://helpandserve.amplify.app` and Capacitor mobile origins (`capacitor://localhost`, `https://localhost`).
- **Indian DPDP Act & Play Store Readiness:** Built-in Privacy Policy, Terms of Service, explicit signup consent checkbox, and self-service **In-App Account & Data Deletion** (`DELETE /api/me`).
- **Privacy-First Street Rescue:** Street handover photos are analyzed strictly in Lambda RAM and discarded immediately—**zero bytes stored in S3**.

---

## Repository Structure

```text
Help-Serve/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI entrypoint, auth, Phase I/II flows
│   │   ├── routers/
│   │   │   ├── admin_routes.py    # Owner-Only Admin approval & dispute queue
│   │   │   └── pwa_routes.py      # Store directory, reservations, shelters, reviews
│   │   ├── cedar_authz.py         # AWS Cedar deterministic policy engine
│   │   ├── strands_agent.py       # Strands Agents + Amazon Bedrock AI
│   │   ├── cognito_triggers.py    # SSM-backed Owner-Admin JWT trigger
│   │   ├── scheduler.py           # 21:30 IST EventBridge Phase I→II flip handler
│   │   ├── db.py                  # DynamoDB atomic ConditionExpression operations
│   │   ├── notifications.py       # Sandbox OTP / Live DLT SMS & push adapter
│   │   └── security.py            # JWT verification, hashing, rate limits
│   ├── tests/test_core.py         # Automated pytest suite (6/6 passing)
│   └── template.yaml              # Complete AWS SAM Infrastructure-as-Code
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── SplashAuth.jsx     # 3-Tab (User | Store Owner | NGO) Mobile OTP auth
│   │   │   ├── BuyerWorkspace.jsx # Store-first directory, menus, counter pickup
│   │   │   ├── ProviderWorkspace.jsx # Locked MenuCatalog, 60-80% clamp, VisionGate
│   │   │   ├── NgoRunnerWorkspace.jsx# Live Coimbatore map, NGO OTP, RAM-only street drop
│   │   │   ├── PublicSheltersView.jsx# Read-only public Coimbatore shelter map
│   │   │   └── AdminReviewQueue.jsx  # Owner-only FSSAI/NGO & Dispute human review
│   │   └── api/client.js          # Production AWS API Gateway client
│   └── android/                   # Capacitor native Android project (APK / AAB ready)
├── scripts/
│   └── seed_coimbatore_launch.py  # Production Coimbatore stores & shelter launch seed
├── .github/workflows/ci-cd.yml    # GitHub Actions CI/CD + secret scan + pytest
├── PLAY_STORE_LISTING.md          # Google Play & Indus Appstore submission assets
└── amplify.yml                    # AWS Amplify build spec
```

---

## Local Development, Testing & AWS Deployment

### 1. Run Backend & Automated Tests (`pytest`)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
pytest tests/test_core.py -v     # Runs all 6 security, clamping & RBAC tests
uvicorn app.main:app --reload --port 8000
```

### 2. Run Frontend PWA Locally
```bash
cd frontend
npm install
npm run dev                      # Opens at http://localhost:5173
```

### 3. Deploy Serverless Backend to AWS (SAM CLI)
```bash
cd backend
sam validate
sam build
sam deploy --guided
```

### 4. Build Native Android App (Capacitor)
```bash
cd frontend
npm run build
npx cap sync android
npx cap open android             # Build signed .apk or Play Store .aab in Android Studio
```

---

## Tech Stack, Credits & AI Tools Disclosure (Winter Hacks Rule 03)

- **Tech Stack:** React, Tailwind CSS, Capacitor (Android), FastAPI (Python), AWS SAM, AWS Amplify, Amazon Cognito, Amazon API Gateway, AWS Lambda, Amazon DynamoDB, Amazon S3, Amazon EventBridge Scheduler, Amazon SQS, AWS SSM Parameter Store, AWS Cedar, Strands Agents SDK, and Amazon Bedrock.
- **Third-Party Credits:** React, Tailwind CSS, FastAPI, Lucide Icons, Google Maps Embed, and Unsplash food photography.
- **AI Tools Used During Development:** Antigravity (AI coding agent), Google Gemini (architecture review, prompt & motion-studio generation), and ElevenLabs (demo video narration).

---

## Team & License

Built with ❤️ in **Coimbatore, India** for **Winter Hacks 2026 (WeMakeDevs × AWS Builder Center)** by **Prajin K**, **Sangamithra C V**, **Shailesh R K**, and **Hrithick**.

Licensed under the [MIT License](LICENSE).