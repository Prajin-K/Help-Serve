# Help&Serve — 2-Phase Surplus Food Rescue & Anti-Scam Network

> **Event:** Winter Hacks (Event #03 · Bharat Builds Tour) — WeMakeDevs × AWS Builder Center  
> **Dates:** December 17 – December 20, 2026  
> **Repository:** https://github.com/Prajin-K/Help-Serve  
> **Live AWS API (`ap-southeast-2`):** https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com

## Overview

**Help&Serve** is an AWS-powered, hyper-local surplus food redistribution platform tailored for India. It bridges commercial end-of-day food waste (from bakeries, cafes, and hotels) and last-mile hunger (night shelters and underserved communities) in a single **2-Phase Waterfall** loop — without handling in-app payments or escrow:

1. **Phase I (7:30 PM – 9:30 PM IST):** Verified stores list surplus boxes at a hard **60–80% discount** off locked `MenuCatalog` MRP. Students and locals reserve for 20 minutes with a single-use Pickup OTP, inspect the parcel on the spot, and pay the store directly (Cash / Store UPI).
2. **Phase II (After 9:30 PM IST):** Unclaimed boxes automatically flip to **₹0 Free Rescue** (respecting any active 20-minute buyer reservation grace window). Verified NGOs (unlimited claims) and Volunteer Runners (Cedar-enforced quotas) deliver meals to shelters or street locations.

## AWS & Open-Source Architecture

- **Frontend:** Unified Responsive PWA (**React + Vite + Tailwind CSS**) on **AWS Amplify** with a 4-role switcher (`Provider`, `Buyer`, `NGO & Runner`, `Admin`).
- **Identity & API:** **Amazon Cognito** (Custom Auth phone + Demo OTP `123456` fallback for India DLT SMS) + **Amazon API Gateway (HTTP API)**.
- **Deterministic Compute & Policy:** **FastAPI (`mangum`) on AWS Lambda (512 MB+)** + embedded **AWS Cedar** (`cedarpy`) enforcing Runner quotas (`≤2` parcels/pickup, `≤4` runs/week) and NGO access.
- **Cognitive AI Reasoning:** **Strands Agents SDK** + **Amazon Bedrock (`amazon.nova-lite-v1:0` in `ap-southeast-2`)** for `VisionGate` (pre-listing freshness/packaging check), `DisputeAudit` (counter dispute review), `EphemeralDropoffCheck` (RAM-only street handover audit, zero S3 storage), and **Help&Serve Care AI** customer support.
- **Real-Time Scheduling:** **Amazon EventBridge Scheduler (`Asia/Kolkata`)** + Scheduled Lambda for the 9:30 PM IST Phase II flip and expired 20-min hold release.
- **Data & Storage:** **Amazon DynamoDB** (atomic 1-record-per-box conditional writes) + **Amazon S3** (private presigned uploads).

## Running Locally

### 1. Backend (FastAPI + Local In-Memory Mode)
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Run backend unit tests:
```powershell
$env:PYTHONPATH = "backend"
.\backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

## Deploying Backend to AWS (`ap-southeast-2`)

```powershell
cd backend
.\.venv\Scripts\sam.exe build
.\.venv\Scripts\sam.exe deploy --guided --stack-name help-and-serve --region ap-southeast-2 --capabilities CAPABILITY_IAM
```

## Submission Checklist

- [x] Built during Dec 17 – Dec 20, 2026
- [x] Uses AWS cloud services (Lambda, API Gateway, DynamoDB, S3, Cognito, EventBridge, Bedrock, Amplify) & AWS open-source tools (Strands Agents, AWS Cedar, SAM CLI)
- [x] Working end-to-end core waterfall flow + automated unit tests
- [ ] Demo video recorded (< 3 minutes)
- [ ] Student status verified on AWS Builder Center
