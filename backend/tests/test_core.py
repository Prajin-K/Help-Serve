"""Core automated tests for Help&Serve deterministic logic, Cedar quotas, and 9:30 PM grace window."""
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.cognito_triggers import create_auth_challenge
from app.config import now_epoch
from app.db import _LOCAL, store
from app.main import app
from app.scheduler import run_waterfall_tick


class HelpServeCoreTests(unittest.TestCase):
    def setUp(self) -> None:
        _LOCAL.reset()
        self.client = TestClient(app)

    def _login(self, phone: str, role: str | None = None) -> str:
        resp = self.client.post("/api/auth/demo-login", json={"phone": phone, "otp": "123456", "role": role})
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()["token"]

    def test_price_lock_and_cooked_at_safety(self) -> None:
        token = self._login("+919000000001", "PROVIDER")
        headers = {"Authorization": f"Bearer {token}"}

        # Overpriced (MRP 450, 20-40% allowed = 90-180)
        bad_price = self.client.post(
            "/api/boxes",
            headers=headers,
            json={"item_id": "menu-1", "price": 300, "dietary_tag": "Eggless", "cooked_hours_ago": 1},
        )
        self.assertEqual(bad_price.status_code, 400)
        self.assertIn("PriceLock", bad_price.json()["detail"])

        # Expired cooked_at (HOT_MEAL max 4h)
        expired = self.client.post(
            "/api/boxes",
            headers=headers,
            json={"item_id": "menu-2", "price": 100, "dietary_tag": "Pure Veg", "cooked_hours_ago": 5},
        )
        self.assertEqual(expired.status_code, 400)
        self.assertIn("Safety Cutoff", expired.json()["detail"])

        # Valid 70% off bakery box
        ok = self.client.post(
            "/api/boxes",
            headers=headers,
            json={"item_id": "menu-1", "price": 135, "dietary_tag": "Eggless", "cooked_hours_ago": 1},
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json()["box"]["discount_pct"], 70)

    def test_atomic_reservation_double_book_and_otp_release(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        provider_token = self._login("+919000000001", "PROVIDER")

        r1 = self.client.post("/api/boxes/box-demo-1/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(r1.status_code, 200, r1.text)
        otp = r1.json()["pickup_otp"]

        # Second concurrent reserve must fail with 409 Conflict
        r2 = self.client.post("/api/boxes/box-demo-1/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(r2.status_code, 409)

        # Provider releases with OTP
        rel = self.client.post(
            "/api/boxes/box-demo-1/release-otp",
            headers={"Authorization": f"Bearer {provider_token}"},
            json={"otp": otp},
        )
        self.assertEqual(rel.status_code, 200, rel.text)
        order_id = rel.json()["order"]["order_id"]

        # Buyer confirms spot-check inspection
        insp = self.client.post(
            f"/api/orders/{order_id}/inspect",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"accepted_disclaimer": True, "rating": 5, "comment": "Warm and fresh!"},
        )
        self.assertEqual(insp.status_code, 200, insp.text)
        self.assertTrue(insp.json()["order"]["inspection_confirmed"])

    def test_cedar_runner_quota_vs_ngo_unlimited(self) -> None:
        runner_token = self._login("+919000000004", "RUNNER")
        ngo_token = self._login("+919000000003", "NGO")

        # Runner asking for 3 parcels (> 2 cap) must be denied by Cedar
        denied = self.client.post(
            "/api/boxes/box-demo-2/claim-phase2",
            headers={"Authorization": f"Bearer {runner_token}"},
            json={"quantity": 3},
        )
        self.assertEqual(denied.status_code, 403)
        self.assertIn("Cedar", denied.json()["detail"])

        # NGO asking for 5 parcels is allowed by Cedar
        ok = self.client.post(
            "/api/boxes/box-demo-2/claim-phase2",
            headers={"Authorization": f"Bearer {ngo_token}"},
            json={"quantity": 5},
        )
        self.assertEqual(ok.status_code, 200, ok.text)

    def test_930pm_grace_window_rule(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        r1 = self.client.post("/api/boxes/box-demo-1/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(r1.status_code, 200)

        # Even if force_flip=True runs, box stays RESERVED until its 20-min window ends
        run_waterfall_tick(now_ts=now_epoch(), force_flip=True)
        box = store.get_box("box-demo-1")
        self.assertEqual(box["status"], "RESERVED")
        self.assertEqual(box["phase"], "PHASE_1")

        # Once 20-min window expires, scheduler flips it to PHASE_2 (Rs 0)
        run_waterfall_tick(now_ts=box["reservation_expires"] + 5, force_flip=True)
        box_after = store.get_box("box-demo-1")
        self.assertEqual(box_after["status"], "AVAILABLE")
        self.assertEqual(box_after["phase"], "PHASE_2")
        self.assertEqual(box_after["price"], 0)

    def test_phone_otp_and_fssai_cedar_gate(self) -> None:
        # 1. Non-demo phone does NOT get Demo OTP 123456
        with patch("app.main.secrets.randbelow", return_value=554321):  # 554321 + 100000 = 654321
            req = self.client.post(
                "/api/auth/request-otp",
                json={"phone": "9876543210", "name": "Spice Route Hotel", "role": "PROVIDER"},
            )
        self.assertEqual(req.status_code, 200, req.text)
        self.assertFalse(req.json()["demo_mode"])
        self.assertNotIn("demo_otp", req.json())

        # Demo OTP 123456 must be rejected for non-demo phone
        bad_ver = self.client.post(
            "/api/auth/verify-otp",
            json={"phone": "9876543210", "otp": "123456", "role": "PROVIDER"},
        )
        self.assertEqual(bad_ver.status_code, 401)

        # Real generated OTP succeeds
        ver = self.client.post(
            "/api/auth/verify-otp",
            json={"phone": "9876543210", "otp": "654321", "role": "PROVIDER"},
        )
        self.assertEqual(ver.status_code, 200, ver.text)
        hotel_token = ver.json()["token"]
        self.assertFalse(ver.json()["user"]["fssai_verified"])

        # 2. Submit 14-digit FSSAI onboarding
        onb = self.client.post(
            "/api/providers/onboard",
            headers={"Authorization": f"Bearer {hotel_token}"},
            json={
                "store_name": "Spice Route Hotel",
                "area": "indiranagar",
                "fssai_number": "21226000999888",
                "initial_item_name": "Veg Biryani Dinner Box",
                "initial_item_category": "HOT_MEAL",
                "initial_item_mrp": 300,
                "initial_item_dietary": "Pure Veg",
            },
        )
        self.assertEqual(onb.status_code, 200, onb.text)
        item_id = onb.json()["menu_item"]["item_id"]
        ticket_id = onb.json()["review_ticket"]["ticket_id"]

        # 3. Listing BEFORE Admin approval must be denied by Cedar
        blocked = self.client.post(
            "/api/boxes",
            headers={"Authorization": f"Bearer {hotel_token}"},
            json={"item_id": item_id, "price": 90, "dietary_tag": "Pure Veg", "cooked_hours_ago": 1},
        )
        self.assertEqual(blocked.status_code, 403)
        self.assertIn("FSSAI", blocked.json()["detail"])

        # 4. Admin approves FSSAI onboarding
        admin_token = self._login("+919000000005", "ADMIN")
        dec = self.client.post(
            f"/api/reviews/{ticket_id}/decide",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"decision": "APPROVED"},
        )
        self.assertEqual(dec.status_code, 200, dec.text)

        # 5. Hotel can now list boxes!
        ok = self.client.post(
            "/api/boxes",
            headers={"Authorization": f"Bearer {hotel_token}"},
            json={"item_id": item_id, "price": 90, "dietary_tag": "Pure Veg", "cooked_hours_ago": 1},
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json()["box"]["status"], "AVAILABLE")

    def test_ai_support_assistant(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        resp = self.client.post(
            "/api/assistant/chat",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"message": "What food boxes are available right now?", "history": []},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        self.assertIn("reply", data)
        self.assertIn("Sourdough", data["reply"])

    def test_pwa_counter_confirm_reject_and_multipart_street_handover(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        ngo_token = self._login("+919000000003", "NGO")
        runner_token = self._login("+919000000004", "RUNNER")

        # Reserve Phase I box -> confirm at counter -> submit review
        res = self.client.post("/api/boxes/box-demo-1/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(res.status_code, 200)

        conf = self.client.post(
            "/api/orders/box-demo-1/confirm",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"disclaimer_accepted": True},
        )
        self.assertEqual(conf.status_code, 200, conf.text)
        self.assertEqual(conf.json()["status"], "PICKED_UP")
        order_id = conf.json()["order"]["order_id"]

        rev = self.client.post(
            "/api/reviews",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"order_id": order_id, "vendor_id": "provider-1", "overall_rating": 5, "comment": "Great!"},
        )
        self.assertEqual(rev.status_code, 200, rev.text)
        self.assertTrue(rev.json()["ok"])

        # Phase II Street Drop via multipart/form-data: RAM-only, no S3, self-reported, NO coupon
        street = self.client.post(
            "/api/phase2/handover/street",
            headers={"Authorization": f"Bearer {runner_token}"},
            data={"order_id": "box-demo-2", "lat": "11.0168", "lng": "76.9558"},
            files={"photo": ("street.jpg", b"fake-jpeg-bytes", "image/jpeg")},
        )
        self.assertEqual(street.status_code, 200, street.text)
        sdata = street.json()
        self.assertTrue(sdata["verified"])
        self.assertEqual(sdata["tag"], "self-reported")
        self.assertFalse(sdata["stored_in_s3"])
        self.assertIsNone(sdata["coupon_awarded"])

        # Phase II NGO OTP handover: invalid OTP must NOT mint coupon
        bad_ngo = self.client.post(
            "/api/phase2/handover/ngo-otp",
            headers={"Authorization": f"Bearer {ngo_token}"},
            json={"order_id": "box-demo-2", "otp": "0000", "coords": {"lat": 11.01, "lng": 76.95}},
        )
        self.assertEqual(bad_ngo.status_code, 400)
        self.assertEqual(len(store.list_coupons("ngo-1")), 0)

        # Phase II NGO OTP handover with valid OTP mints coupon
        ngo = self.client.post(
            "/api/phase2/handover/ngo-otp",
            headers={"Authorization": f"Bearer {ngo_token}"},
            json={"order_id": "box-demo-2", "otp": "4892", "coords": {"lat": 11.01, "lng": 76.95}},
        )
        self.assertEqual(ngo.status_code, 200, ngo.text)
        self.assertIsNotNone(ngo.json()["coupon_awarded"])

    def test_demo_otp_restricted_in_cognito_trigger(self) -> None:
        demo_event = {"request": {"userAttributes": {"phone_number": "+919000000002"}}, "response": {}}
        demo_res = create_auth_challenge(demo_event, None)
        self.assertEqual(demo_res["response"]["privateChallengeParameters"]["answer"], "123456")
        self.assertIn("hint", demo_res["response"]["publicChallengeParameters"])

        real_event = {"request": {"userAttributes": {"phone_number": "+919811112222"}}, "response": {}}
        real_res = create_auth_challenge(real_event, None)
        otp = real_res["response"]["privateChallengeParameters"]["answer"]
        self.assertEqual(len(otp), 6)
        self.assertNotIn("hint", real_res["response"]["publicChallengeParameters"])

    def test_counter_reject_triggers_dispute_audit_and_pending_review(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        res = self.client.post("/api/boxes/box-demo-1/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(res.status_code, 200)

        rej = self.client.post(
            "/api/orders/box-demo-1/reject",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={
                "category": "SPOILED_OR_STALE",
                "description": "Box smelled sour when opened at counter",
                "complaint_photo_s3_key": "complaint_evidence/buyer-1/cmp.jpg",
            },
        )
        self.assertEqual(rej.status_code, 200, rej.text)
        data = rej.json()
        self.assertEqual(data["status"], "TICKET_CREATED")
        self.assertEqual(data["ticket"]["admin_decision"], "PENDING")
        self.assertIn("ai_verdict", data["ticket"])
        self.assertIn("ai_audit", data)

    def test_expired_box_blocks_confirm_and_handover_and_ownership(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        ngo_token = self._login("+919000000003", "NGO")
        runner_token = self._login("+919000000004", "RUNNER")

        # Ownership check: buyer reserves box-demo-1; another buyer cannot confirm it
        res = self.client.post("/api/boxes/box-demo-1/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(res.status_code, 200)

        with patch("app.main.secrets.randbelow", return_value=111111):
            self.client.post("/api/auth/request-otp", json={"phone": "9822223333", "role": "BUYER"})
        other_ver = self.client.post("/api/auth/verify-otp", json={"phone": "9822223333", "otp": "211111", "role": "BUYER"})
        other_token = other_ver.json()["token"]

        wrong_owner = self.client.post(
            "/api/orders/box-demo-1/confirm",
            headers={"Authorization": f"Bearer {other_token}"},
            json={"disclaimer_accepted": True},
        )
        self.assertEqual(wrong_owner.status_code, 403)

        # Expire box-demo-1 & box-demo-2 past food-safety limit
        for bid in ("box-demo-1", "box-demo-2"):
            b = store.get_box(bid)
            b["expires_at"] = now_epoch() - 60
            b["status"] = "EXPIRED"
            store.put_box(b)

        exp_conf = self.client.post(
            "/api/orders/box-demo-1/confirm",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"disclaimer_accepted": True},
        )
        self.assertEqual(exp_conf.status_code, 400)

        exp_ngo = self.client.post(
            "/api/phase2/handover/ngo-otp",
            headers={"Authorization": f"Bearer {ngo_token}"},
            json={"order_id": "box-demo-2", "otp": "4892"},
        )
        self.assertEqual(exp_ngo.status_code, 400)

        exp_street = self.client.post(
            "/api/phase2/handover/street",
            headers={"Authorization": f"Bearer {runner_token}"},
            data={"order_id": "box-demo-2", "lat": "11.0", "lng": "76.9"},
            files={"photo": ("street.jpg", b"jpeg-bytes", "image/jpeg")},
        )
        self.assertEqual(exp_street.status_code, 400)

    def test_vendor_avg_rating_updates_on_verified_reviews(self) -> None:
        buyer_token = self._login("+919000000002", "BUYER")
        r1 = self.client.post(
            "/api/reviews",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"order_id": "ord-1", "vendor_id": "provider-1", "overall_rating": 5, "comment": "Fresh!"},
        )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(store.get_user("provider-1")["avg_rating"], 5.0)

        r2 = self.client.post(
            "/api/reviews",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"order_id": "ord-2", "vendor_id": "provider-1", "overall_rating": 3, "comment": "Okay"},
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(store.get_user("provider-1")["avg_rating"], 4.0)
        self.assertEqual(store.get_user("provider-1")["review_count"], 2)

        vrev = self.client.get("/api/vendors/provider-1/reviews")
        self.assertEqual(vrev.status_code, 200)
        self.assertEqual(vrev.json()["avg_rating"], 4.0)
        self.assertEqual(vrev.json()["review_count"], 2)
        self.assertEqual(len(vrev.json()["reviews"]), 2)

        boxes_res = self.client.get("/api/boxes?phase=PHASE_1").json()["boxes"]
        self.assertEqual(boxes_res[0]["vendor_rating"], 4.0)
        self.assertEqual(boxes_res[0]["vendor_review_count"], 2)

    def test_impact_follow_alerts_mystery_allergens_and_shelters(self) -> None:
        provider_token = self._login("+919000000001", "PROVIDER")
        buyer_token = self._login("+919000000002", "BUYER")
        ngo_token = self._login("+919000000003", "NGO")

        # 1. Mystery box + vendor-declared allergens
        created = self.client.post(
            "/api/boxes",
            headers={"Authorization": f"Bearer {provider_token}"},
            json={
                "item_id": "menu-1",
                "price": 135,
                "dietary_tag": "Eggless",
                "box_type": "MYSTERY",
                "allergens": ["Contains Nuts", "Contains Dairy"],
                "cooked_hours_ago": 1,
            },
        )
        self.assertEqual(created.status_code, 200, created.text)
        cbox = created.json()["box"]
        self.assertEqual(cbox["box_type"], "MYSTERY")
        self.assertEqual(cbox["allergens"], ["Contains Nuts", "Contains Dairy"])

        # 2. Follow store + Flash drop alerts
        fol = self.client.post(
            "/api/vendors/provider-1/follow",
            headers={"Authorization": f"Bearer {buyer_token}"},
        )
        self.assertEqual(fol.status_code, 200)
        self.assertTrue(fol.json()["following"])

        alerts = self.client.get("/api/alerts/drops", headers={"Authorization": f"Bearer {buyer_token}"})
        self.assertEqual(alerts.status_code, 200)
        self.assertGreaterEqual(alerts.json()["count"], 2)

        # 3. Complete a Phase I pickup and verify GET /api/impact + provider impact summary
        self.client.post(f"/api/boxes/{cbox['box_id']}/reserve", headers={"Authorization": f"Bearer {buyer_token}"})
        self.client.post(
            f"/api/orders/{cbox['box_id']}/confirm",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={"disclaimer_accepted": True},
        )
        imp = self.client.get("/api/impact").json()
        self.assertEqual(imp["meals_rescued"], 1)
        self.assertEqual(imp["kg_food_saved"], 0.45)
        self.assertEqual(imp["inr_saved_by_students"], 315)

        pimp = self.client.get("/api/provider/impact-summary", headers={"Authorization": f"Bearer {provider_token}"}).json()
        self.assertEqual(pimp["boxes_rescued"], 1)
        self.assertTrue(pimp["zero_waste_partner"])

        # 4. Shelter capacity update & decrement on NGO OTP handover
        shelters = self.client.get("/api/shelters/needs").json()["shelters"]
        self.assertEqual(len(shelters), 3)

        upd = self.client.post(
            "/api/shelters/shelter-1/need",
            headers={"Authorization": f"Bearer {ngo_token}"},
            json={"meals_needed": 5},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["shelter"]["meals_needed"], 5)

        ngo_drop = self.client.post(
            "/api/phase2/handover/ngo-otp",
            headers={"Authorization": f"Bearer {ngo_token}"},
            json={"order_id": "box-demo-2", "otp": "4892", "shelter_id": "shelter-1"},
        )
        self.assertEqual(ngo_drop.status_code, 200, ngo_drop.text)
        self.assertEqual(ngo_drop.json()["shelter"]["meals_needed"], 4)


if __name__ == "__main__":
    unittest.main()
