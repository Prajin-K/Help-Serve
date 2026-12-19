# Google Play Store & Indus Appstore Release Listing — Help&Serve

**Package ID:** `in.helpandserve.app`  
**Category:** Food & Drink  
**Content Rating:** Everyone (IARC 3+)  
**Privacy Policy URL:** `https://<your-amplify-domain>/privacy`  
**Account Deletion URL:** `https://<your-amplify-domain>/delete-account`  
**Support Email:** `support@helpandserve.in`

---

## 1. Store Listing Copy

### App Title (29 / 30 chars)
`Help&Serve - Rescue Surplus`

### Short Description (78 / 80 chars)
`Save fresh surplus food at 60–80% off or help feed shelters after 9:30 PM.`

### Full Description (Google Play ≤ 4,000 chars)
**Fresh Surplus Food. 60–80% Off. Zero Waste.**

Help&Serve connects local bakeries, cafes, and restaurants across India with mindful diners before closing time—and ensures every safe, unsold meal reaches local night shelters and hungry communities for ₹0 after 9:30 PM IST.

**Phase I — 60% to 80% Off Daily Drops (Before 9:30 PM IST)**
- **True MRP Protection:** Store menu prices are verified and locked; surplus boxes are strictly clamped to 60–80% off real menu MRP.
- **Zero In-App Payments / Pay at Counter:** Reserve any Transparent Box or Mystery Bag for ₹0 in the app (held atomically for 20 minutes). Open and visually inspect your parcel at the store counter, show your pickup code, and pay the store directly via Cash or the store's UPI.
- **Vendor-Declared Transparency:** View dietary indicators (Pure Veg, Jain Option, Eggless, Non-Veg), allergen chips, and cooked-at timestamps before visiting.

**Phase II — Free Nightly Community Rescue (9:30 PM IST Waterfall)**
- Unclaimed safe boxes automatically transition to ₹0 free rescue at 9:30 PM IST.
- **Verified NGOs & Shelters:** Partner shelters claim surplus meals with OTP handover verification and receive Phase I discount coupons as community rewards.
- **Privacy-First Volunteer Runners:** Quota-protected community volunteers route boxes to nearby hunger hotspots with live GPS navigation. Street drop-off photos are processed solely in ephemeral server memory and never stored in cloud storage.

**Trust, Safety & FSSAI Verification**
- Every partner store submits a verified 14-digit FSSAI Registration ID before listing boxes.
- Strict cooking-time safety cutoffs (4h for hot meals, 12h for bakery items) block stale food automatically.
- Human-in-the-loop dispute review ensures fair outcomes for buyers and stores alike.

Rescue fresh food today. Save money, cut landfill waste, and feed India.

---

## 2. Six Play Store Screenshot Headlines & Subtitles (Phone 9:16 & 7"/10" Tablet)

1. **Headline:** `Fresh Cafe Drops at 60–80% Off`  
   **Subtitle:** `Verified bakeries & kitchens near you with locked true MRP.`
2. **Headline:** `Inspect First. Pay Directly at Counter.`  
   **Subtitle:** `Zero in-app payments—open your box at the counter and pay store UPI or cash.`
3. **Headline:** `FSSAI-Verified Stores & Safety Timers`  
   **Subtitle:** `Vendor-declared Veg, Jain, Eggless tags, allergens & cooked-at cutoffs.`
4. **Headline:** `20-Minute Atomic Hold, Zero Double-Booking`  
   **Subtitle:** `Guaranteed pickup window powered by atomic cloud inventory locks.`
5. **Headline:** `9:30 PM IST Free Shelter Rescue`  
   **Subtitle:** `Unsold safe food flips to ₹0 for verified NGOs and volunteer runners.`
6. **Headline:** `Turn Food Surplus Into Community Impact`  
   **Subtitle:** `Track meals saved, CO₂ avoided & shelter needs in real time.`

---

## 3. Google Play Console Data Safety & Compliance Answers

### Data Safety Form
- **Does your app collect or share required user data?** Yes (Encrypted in transit via HTTPS/TLS).
- **Phone Number / Email:** Collected for Account Management & Fraud Prevention (OTP authentication). Not shared with third parties.
- **Approximate / Precise Location (Optional):** Used strictly during foreground store/shelter discovery and Phase II route navigation.
- **Photos (Optional Camera Upload):**
  - *Store FSSAI/Menu/Packed Box/Counter Complaint Photos:* Uploaded directly via time-limited S3 presigned URLs for safety auditing.
  - *Phase II Street Handover Photos:* Processed ephemerally in RAM only and immediately discarded (not saved on servers or S3).
- **Financial Info:** None collected (`Zero in-app payments`).
- **Account & Data Deletion:** Supported directly inside the app (`Account Settings → Delete Account & Personal Data`, calling `DELETE /api/me`) and via `/delete-account`.

### App Permissions Justification
- `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`: Used to filter nearby surplus stores within 25 km and compute Google Maps rescue routes for volunteer runners.
- `CAMERA` / Media Picker: Used by partner stores to upload FSSAI/packed-box safety checks, by buyers to submit counter dispute evidence, and by runners for ephemeral parcel verification.
- `POST_NOTIFICATIONS`: Sends followed-store flash drops, 5-minute reservation expiry reminders, and Phase II rescue alerts.

---

## 4. Google Play 14-Day Closed Testing & Build Commands

1. **Generate Release Keystore (one-time, keep offline & never commit):**
   ```bash
   keytool -genkey -v -keystore helpandserve-release.keystore -alias helpandserve -keyalg RSA -keysize 2048 -validity 10000
   ```
2. **Build Signed `.aab` (Google Play) and `.apk` (Indus Appstore / Direct):**
   ```bash
   cd frontend
   npm run build
   npx cap sync android
   npm run android:aab
   npm run android:apk
   ```
3. **14-Day Closed Testing Checklist (Personal Play Console Requirement):**
   - Upload signed `.aab` (`frontend/android/app/build/outputs/bundle/release/app-release.aab`) to **Closed Testing**.
   - Opt in 12+ testers via Google Group / email list and maintain active opt-in for 14 consecutive days before applying for Production access.

---

## 5. Indus Appstore (₹0 Indian Launch) Submission Steps

1. Register at **Indus Appstore Developer Console** (`https://developer.indusappstore.com/` — zero registration fee for Indian developers).
2. Create app listing using `in.helpandserve.app`, upload the signed `.apk` (`frontend/android/app/build/outputs/apk/release/app-release.apk`), and paste the copy + 6 screenshots above.
3. Link `https://<your-amplify-domain>/privacy` and submit for rapid review.
