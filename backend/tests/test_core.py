"""Core automated tests for Help&Serve deterministic logic, Cedar quotas, and 9:30 PM grace window."""
import unittest
from fastapi.testclient import TestClient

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


if __name__ == "__main__":
    unittest.main()
