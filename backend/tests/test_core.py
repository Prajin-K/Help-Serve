import concurrent.futures
import os
import sys
import unittest
from pathlib import Path

os.environ["LOCAL_MODE"] = "true"
os.environ["FREE_AUTH_MODE"] = "true"
os.environ["TEST_ADMIN_PHONE"] = "+919999990001"
os.environ["TEST_ADMIN_EMAIL"] = "owner-test@helpandserve.invalid"

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from app import notifications  # noqa: E402
from app.config import now_epoch  # noqa: E402
from app.db import _LOCAL, store  # noqa: E402
from app.main import app  # noqa: E402


class ProductionHelpServeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        # Clean in-memory store for deterministic isolation between tests
        _LOCAL.reset()

    def _otp_login(self, phone: str = "", email: str = "", name: str = "Test User") -> dict:
        captured = {}
        orig_sms = notifications.send_otp_sms
        orig_email = notifications.send_otp_email

        def fake_sms(to_phone: str, otp: str) -> bool:
            captured["otp"] = otp
            return True

        def fake_email(to_email: str, otp: str) -> bool:
            captured["otp"] = otp
            return True

        notifications.send_otp_sms = fake_sms
        notifications.send_otp_email = fake_email
        # Also patch imported references inside app.main
        import app.main as main_mod
        main_mod.send_otp_sms = fake_sms
        main_mod.send_otp_email = fake_email

        try:
            r1 = self.client.post(
                "/api/auth/request-otp",
                json={
                    "phone": phone,
                    "email": email,
                    "name": name,
                    "area": "RS Puram, Coimbatore",
                    "accepted_dpdp_consent": True,
                },
            )
            self.assertEqual(r1.status_code, 200, r1.text)
            self.assertNotIn("demo_otp", r1.json())
            r2 = self.client.post(
                "/api/auth/verify-otp",
                json={"phone": phone, "email": email, "otp": captured["otp"]},
            )
            self.assertEqual(r2.status_code, 200, r2.text)
            return r2.json()
        finally:
            notifications.send_otp_sms = orig_sms
            notifications.send_otp_email = orig_email
            main_mod.send_otp_sms = orig_sms
            main_mod.send_otp_email = orig_email

    def _create_approved_provider(self, phone: str = "+919111111111") -> tuple[dict, str]:
        owner = self._otp_login(phone="+919999990001", name="Owner Admin")
        owner_admin = self.client.post(
            "/api/auth/switch-role",
            json={"role": "ADMIN"},
            headers={"Authorization": f"Bearer {owner['token']}"},
        ).json()

        prov_auth = self._otp_login(phone=phone, name="Warm Hearth")
        prov_headers = {"Authorization": f"Bearer {prov_auth['token']}"}
        app_res = self.client.post(
            "/api/applications/provider",
            json={
                "store_name": "Warm Hearth Bakery",
                "cuisine": "Bakery & Cafe",
                "address": "12 DB Road",
                "area": "RS Puram, Coimbatore",
                "lat": 11.0085,
                "lng": 76.9512,
                "fssai_number": "21226000194821",
                "initial_item_name": "Croissant Box",
                "initial_item_category": "BAKERY",
                "initial_item_mrp": 400,
                "initial_item_dietary": "Eggless",
            },
            headers=prov_headers,
        )
        self.assertEqual(app_res.status_code, 200, app_res.text)
        ticket_id = app_res.json()["application_ticket"]["ticket_id"]
        item_id = app_res.json()["menu_item"]["item_id"]

        # Owner approves provider
        dec = self.client.post(
            f"/api/admin/applications/{ticket_id}/decide",
            json={"decision": "APPROVED", "note": "FSSAI verified"},
            headers={"Authorization": f"Bearer {owner_admin['token']}"},
        )
        self.assertEqual(dec.status_code, 200, dec.text)

        sw = self.client.post("/api/auth/switch-role", json={"role": "PROVIDER"}, headers=prov_headers)
        self.assertEqual(sw.status_code, 200, sw.text)
        return sw.json(), item_id

    def test_owner_only_admin_rbac_and_audit_log(self):
        non_admin = self._otp_login(phone="+919888888888", name="Regular Buyer")
        buyer_hdr = {"Authorization": f"Bearer {non_admin['token']}"}
        self.assertNotIn("ADMIN", non_admin["user"]["roles"])
        self.assertEqual(non_admin["cognito_groups"], [])

        # Non-admin cannot switch to ADMIN
        r_sw = self.client.post("/api/auth/switch-role", json={"role": "ADMIN"}, headers=buyer_hdr)
        self.assertEqual(r_sw.status_code, 403)

        # Every /api/admin/* route MUST reject non-admin JWT with 403
        self.assertEqual(self.client.get("/api/admin/review-queue", headers=buyer_hdr).status_code, 403)
        self.assertEqual(
            self.client.post("/api/admin/applications/fake/decide", json={"decision": "APPROVED"}, headers=buyer_hdr).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/shelters",
                json={"name": "Test", "area": "CBE", "lat": 11.0, "lng": 77.0, "meals_needed": 10},
                headers=buyer_hdr,
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/admin/audit-logs", headers=buyer_hdr).status_code, 403)

        # Owner identity receives Admins group and succeeds with audit log
        owner = self._otp_login(phone="+919999990001", name="Owner")
        self.assertIn("Admins", owner["cognito_groups"])
        owner_sw = self.client.post(
            "/api/auth/switch-role",
            json={"role": "ADMIN"},
            headers={"Authorization": f"Bearer {owner['token']}"},
        )
        self.assertEqual(owner_sw.status_code, 200)
        admin_hdr = {"Authorization": f"Bearer {owner_sw.json()['token']}"}

        r_sh = self.client.post(
            "/api/admin/shelters",
            json={"name": "RS Puram Night Shelter", "area": "Coimbatore", "lat": 11.01, "lng": 76.95, "meals_needed": 20},
            headers=admin_hdr,
        )
        self.assertEqual(r_sh.status_code, 200, r_sh.text)
        audits = self.client.get("/api/admin/audit-logs", headers=admin_hdr).json()
        self.assertTrue(any(a["action"] == "UPSERT_SHELTER" for a in audits))

    def test_price_clamp_and_cooked_at_safety_cutoffs(self):
        prov, item_id = self._create_approved_provider()
        hdr = {"Authorization": f"Bearer {prov['token']}"}

        # Locked MRP = 400 -> 60-80% off => valid range Rs 80 .. Rs 160
        too_high = self.client.post(
            "/api/boxes",
            json={"item_id": item_id, "price": 161, "dietary_tag": "Eggless", "cooked_hours_ago": 1.0},
            headers=hdr,
        )
        self.assertEqual(too_high.status_code, 400)
        self.assertIn("PriceLock Violation", too_high.json()["detail"])

        too_low = self.client.post(
            "/api/boxes",
            json={"item_id": item_id, "price": 79, "dietary_tag": "Eggless", "cooked_hours_ago": 1.0},
            headers=hdr,
        )
        self.assertEqual(too_low.status_code, 400)

        stale = self.client.post(
            "/api/boxes",
            json={"item_id": item_id, "price": 120, "dietary_tag": "Eggless", "cooked_hours_ago": 13.0},
            headers=hdr,
        )
        self.assertEqual(stale.status_code, 400)
        self.assertIn("Food Safety Cutoff", stale.json()["detail"])

        ok = self.client.post(
            "/api/boxes",
            json={
                "item_id": item_id,
                "price": 120,
                "dietary_tag": "Eggless",
                "box_type": "MYSTERY",
                "allergens": ["Contains Dairy"],
                "cooked_hours_ago": 1.5,
            },
            headers=hdr,
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json()["box"]["box_type"], "MYSTERY")

    def test_concurrent_atomic_reservation_prevents_double_booking(self):
        prov, item_id = self._create_approved_provider("+919222222222")
        box = self.client.post(
            "/api/boxes",
            json={"item_id": item_id, "price": 120, "dietary_tag": "Eggless", "cooked_hours_ago": 1.0},
            headers={"Authorization": f"Bearer {prov['token']}"},
        ).json()["box"]

        b1 = self._otp_login(phone="+919333333331", name="Buyer One")
        b2 = self._otp_login(phone="+919333333332", name="Buyer Two")

        def reserve(tok: str) -> int:
            r = self.client.post(
                f"/api/boxes/{box['box_id']}/reserve",
                headers={"Authorization": f"Bearer {tok}"},
            )
            return r.status_code

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(reserve, [b1["token"], b2["token"]]))
        self.assertEqual(sorted(statuses), [200, 409])

    def test_cedar_runner_quota_fssai_gate_and_ram_only_street_handover(self):
        # Unapproved user cannot list box (FSSAI gate)
        unapproved = self._otp_login(phone="+919444444441", name="Unapproved Store")
        self.assertEqual(
            self.client.get("/api/menu", headers={"Authorization": f"Bearer {unapproved['token']}"}).status_code,
            403,
        )

        # Register volunteer runner & seed a Phase II box
        runner = self._otp_login(phone="+919444444442", name="Runner Raj")
        r_hdr = {"Authorization": f"Bearer {runner['token']}"}
        self.assertEqual(self.client.post("/api/applications/runner", json={}, headers=r_hdr).status_code, 200)
        sw = self.client.post("/api/auth/switch-role", json={"role": "RUNNER"}, headers=r_hdr)
        self.assertEqual(sw.status_code, 200)
        runner_hdr = {"Authorization": f"Bearer {sw.json()['token']}"}

        now = now_epoch()
        store.put_box(
            {
                "box_id": "box-p2-test",
                "vendor_id": "v1",
                "vendor_name": "Kovai Kitchen",
                "area": "Coimbatore",
                "item_name": "Millet Thali",
                "category": "HOT_MEAL",
                "dietary_tag": "Pure Veg",
                "cooked_at": now - 1800,
                "locked_mrp": 300,
                "price": 0,
                "phase": "PHASE_2",
                "status": "AVAILABLE",
                "reserved_by": None,
                "reservation_expires": 0,
                "pickup_otp_hash": None,
                "phase2_at": now - 60,
                "expires_at": now + 7200,
            }
        )

        # Cedar blocks runner claiming > 2 boxes per pickup
        too_many = self.client.post("/api/boxes/box-p2-test/claim-phase2", json={"quantity": 3}, headers=runner_hdr)
        self.assertEqual(too_many.status_code, 403)

        # Claim 1 box legitimately
        claimed = self.client.post("/api/boxes/box-p2-test/claim-phase2", json={"quantity": 1}, headers=runner_hdr)
        self.assertEqual(claimed.status_code, 200, claimed.text)

        # Street handover must accept multipart upload, NOT store in S3, mark self-reported, mint NO coupon
        street = self.client.post(
            "/api/phase2/handover/street",
            data={"order_id": "box-p2-test", "lat": "11.0168", "lng": "76.9558"},
            files={"photo": ("handover.jpg", b"\xff\xd8\xff\xe0testimagebytes", "image/jpeg")},
            headers=runner_hdr,
        )
        self.assertEqual(street.status_code, 200, street.text)
        body = street.json()
        self.assertEqual(body["tag"], "self-reported")
        self.assertFalse(body["stored_in_s3"])
        self.assertIsNone(body["coupon_awarded"])

    def test_otp_rate_limiting_attempt_lock_and_dpdp_deletion(self):
        # 3 failed OTP attempts must lock & require a new OTP
        self.client.post(
            "/api/auth/request-otp",
            json={"email": "dpdp-test@helpandserve.invalid", "name": "Priya", "accepted_dpdp_consent": True},
        )
        for _ in range(3):
            bad = self.client.post(
                "/api/auth/verify-otp",
                json={"email": "dpdp-test@helpandserve.invalid", "otp": "000000"},
            )
            self.assertEqual(bad.status_code, 401)
        locked = self.client.post(
            "/api/auth/verify-otp",
            json={"email": "dpdp-test@helpandserve.invalid", "otp": "123456"},
        )
        self.assertEqual(locked.status_code, 429)

        # DPDP self-service account deletion anonymizes personal info
        session = self._otp_login(phone="+919555555555", name="Delete Me")
        hdr = {"Authorization": f"Bearer {session['token']}"}
        del_res = self.client.delete("/api/me", headers=hdr)
        self.assertEqual(del_res.status_code, 200)
        self.assertTrue(del_res.json()["deleted"])
        deleted_user = store.get_user(session["user"]["user_id"])
        self.assertEqual(deleted_user["status"], "DELETED")
        self.assertEqual(deleted_user["name"], "Deleted User")
        self.assertEqual(deleted_user["email"], "")
        self.assertTrue(deleted_user["phone"].startswith("deleted-"))
        self.assertIsNone(store.get_user_by_phone("+919555555555"))

    def test_10_digit_phone_normalization_and_sns_sandbox_fallback(self):
        import app.main as main_mod
        import app.notifications as notif_mod
        from botocore.exceptions import ClientError

        class FakeSns:
            def publish(self, **kwargs):
                raise ClientError({"Error": {"Code": "OptedOut", "Message": "Sandbox block"}}, "Publish")

        orig_local_main = main_mod.LOCAL_MODE
        orig_local_notif = notif_mod.LOCAL_MODE
        orig_mode_main = main_mod.SMS_DELIVERY_MODE
        orig_mode_notif = notif_mod.SMS_DELIVERY_MODE
        orig_boto = notif_mod.boto3.client

        try:
            main_mod.LOCAL_MODE = False
            notif_mod.LOCAL_MODE = False
            main_mod.SMS_DELIVERY_MODE = "sandbox"
            notif_mod.SMS_DELIVERY_MODE = "sandbox"
            notif_mod.boto3.client = lambda *a, **kw: FakeSns()

            # 10-digit Indian phone number (no +91 prefix) must normalize cleanly & return 200 (never 500)
            r1 = self.client.post(
                "/api/auth/request-otp",
                json={"phone": "9876501234", "name": "Ravi", "accepted_dpdp_consent": True},
            )
            self.assertEqual(r1.status_code, 200, r1.text)
            data = r1.json()
            self.assertEqual(data["delivery_mode"], "sandbox")
            self.assertEqual(len(data["sandbox_otp"]), 6)

            r2 = self.client.post(
                "/api/auth/verify-otp",
                json={"phone": "9876501234", "otp": data["sandbox_otp"]},
            )
            self.assertEqual(r2.status_code, 200, r2.text)
            self.assertEqual(r2.json()["user"]["phone"], "+919876501234")
            self.assertNotIn("ADMIN", r2.json()["user"]["roles"])
        finally:
            main_mod.LOCAL_MODE = orig_local_main
            notif_mod.LOCAL_MODE = orig_local_notif
            main_mod.SMS_DELIVERY_MODE = orig_mode_main
            notif_mod.SMS_DELIVERY_MODE = orig_mode_notif
            notif_mod.boto3.client = orig_boto

    def test_care_ai_guest_access_guardrail_and_rate_limit(self):
        # Unauthenticated guest can ask Help&Serve Care AI
        ok = self.client.post(
            "/api/care-ai/chat",
            json={"message": "How does 60-80% off work?", "history": []},
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertIn("60", ok.json()["reply"])

        # Off-topic coding/trivia question is politely declined
        off_topic = self.client.post(
            "/api/care-ai/chat",
            json={"message": "Write a Python quicksort algorithm for me", "history": []},
        )
        self.assertEqual(off_topic.status_code, 200, off_topic.text)
        self.assertEqual(off_topic.json()["engine"], "care-ai-guardrail")
        self.assertIn("only answer questions about the Help&Serve app", off_topic.json()["reply"])

        # Rate limit still enforced (AI_DAILY_LIMIT = 25)
        for _ in range(23):
            self.client.post("/api/care-ai/chat", json={"message": "How do I pay at the counter?"})
        limited = self.client.post("/api/care-ai/chat", json={"message": "9:30 PM Free Rescue?"})
        self.assertEqual(limited.status_code, 200)
        self.assertEqual(limited.json()["engine"], "rate-limited")


if __name__ == "__main__":
    unittest.main()
