"""Synthetic upstream 429 diagnosis; confirms requests still go through Gemini."""
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from .main import app, gemini_quota_diagnostics

class UpstreamLimitError(Exception):
    status_code = 429
    body = {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "details": [
                {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
                 "violations": [
                    {"quotaMetric": "generativelanguage.googleapis.com/generate_content_free_tier_requests",
                     "quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
                     "quotaValue": "0",
                     "quotaDimensions": {"model": "gemini-synthetic-model"}}
                 ]},
                {"@type": "type.googleapis.com/google.rpc.RetryInfo",
                 "retryDelay": "41s"}
            ]
        }
    }

class GeminiErrorDiagnosisTests(unittest.TestCase):
    def test_quota_info_extraction(self):
        detail = gemini_quota_diagnostics(UpstreamLimitError())
        self.assertEqual(detail[0]["limit"], "0")
        self.assertEqual(detail[0]["model"], "gemini-synthetic-model")
        self.assertIn("PerDay", detail[0]["quota_id"])
        self.assertEqual(detail[1]["provider_retry_delay"], "41s")

    def test_429_does_not_silently_disable_ai(self):
        calls = []
        async def blocked_by_google(*_args):
            calls.append(1)
            raise UpstreamLimitError("quota denied")
        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.run_agent", side_effect=blocked_by_google)):
            response = TestClient(app).post(
                "/api/chat", json={"message": "อธิบายความสามารถ WU AI"})
        self.assertEqual(calls, [1], "The AI Agent must actually be invoked")
        self.assertEqual(response.status_code, 429)
        self.assertIn("Gemini API", response.json()["detail"])
        self.assertNotIn("โหมดตรวจข้อมูลพื้นฐาน", response.json()["detail"])

    def test_429_with_no_quota_details_still_reports_429(self):
        class Opaque429(Exception):
            status_code = 429
        async def blocked(*_args):
            raise Opaque429()
        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.run_agent", side_effect=blocked)):
            response = TestClient(app).post(
                "/api/chat", json={"message": "อธิบายความสามารถ WU AI"})
        self.assertEqual(response.status_code, 429)

if __name__ == "__main__":
    unittest.main()
