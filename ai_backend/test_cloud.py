"""Cloud tests: public website; no password required and no live AI calls."""
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from .main import app, _recent_api_calls


class CloudDeploymentTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict("os.environ", {
            "WU_AI_DEPLOYMENT": "production",
            "WU_AI_REQUESTS_PER_MIN": "12",
        })
        self.env.start()
        _recent_api_calls.clear()
        self.client = TestClient(app)

    def tearDown(self):
        _recent_api_calls.clear()
        self.client.close()
        self.env.stop()

    def test_health_is_public(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])

    def test_index_is_public_without_password(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("<html lang=", response.text)
        self.assertNotIn("www-authenticate", response.headers)

    def test_assets_are_public_without_password(self):
        self.assertEqual(self.client.get("/ai/sidebar.js").status_code, 200)
        self.assertEqual(self.client.get("/supabase/config.js").status_code, 200)

    def test_chat_no_room_works_without_password(self):
        response = self.client.post(
            "/api/chat", headers={"Origin": "https://testserver"},
            json={"message": "สรุปข้อมูลในห้องนี้"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["needs_context"])

    def test_stray_authorization_is_ignored(self):
        response = self.client.get("/", headers={
            "Authorization": "Basic incorrect"
        })
        self.assertEqual(response.status_code, 200)

    def test_cors_origin_rejected(self):
        response = self.client.post(
            "/api/chat",
            headers={"Origin": "https://other-domain.invalid"},
            json={"message": "สรุปข้อมูลในห้องนี้"}
        )
        self.assertEqual(response.status_code, 403)

    def test_rate_limit_protects_free_gemini_quota(self):
        with patch.dict("os.environ", {"WU_AI_REQUESTS_PER_MIN": "1"}):
            first = self.client.post("/api/chat", json={
                "message": "สรุปข้อมูลในห้องนี้"})
            second = self.client.post("/api/chat", json={
                "message": "สรุปข้อมูลในห้องนี้"})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)
        self.assertEqual(second.headers.get("retry-after"), "60")

    def test_no_authentication_challenge_on_public_api(self):
        response = self.client.post(
            "/api/chat", json={"message": "สรุปข้อมูลในห้องนี้"})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("www-authenticate", response.headers)


if __name__ == "__main__":
    unittest.main()

