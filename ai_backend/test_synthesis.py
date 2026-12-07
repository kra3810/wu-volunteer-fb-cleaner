"""Regression checks for WU AI synthesis and safe chat fallback.

No real student records or live Gemini calls are used.
"""
import asyncio
import json
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

from .agent import reliable_local_fallback
from .main import app
from .raw import mask_personal_data
from .synthesis import SynthesisRequest, approved_refs, synthesis_input
from .test_regression import sample_data


def synthesis_request():
    return {
        "question": "เปรียบเทียบคำตอบจำลองข้ามชุด",
        "approved": True, "allow_identifiers": False,
        "candidate_threads": 4, "processed_threads": 4,
        "truncated_threads": 0, "skipped_threads": 0,
        "batches": [
            {"index": 1, "mode": "agent", "answer": "พบข้อสงสัย [E1] และ [E2]",
             "refs": ["E1", "E2"]},
            {"index": 2, "mode": "agent", "answer": "มีข้อค้นพบอีกกรณี [E1]",
             "refs": ["E1"]},
        ],
    }


def synthetic_snapshot():
    cov = {"highest": 0, "present": 0, "missing": 0, "examples": []}
    group = {"rows": 5, "active": 3, "hidden": 2, "duplicates": 1,
             "incomplete": 0, "valid_ids": 4, "active_students": 2,
             "replies": 0, "categories": {"ใจอาสา": 4, "วินัย": 1},
             "missing": {"id": 0, "name": 0, "surname": 0, "category": 0}}
    f = {"total": 5, "duplicates": 1, "incomplete": 0, "hidden": 2,
         "unique_students": 4, "active": 3, "active_incomplete": 0,
         "valid": 5, "active_students": 2, "teams": cov, "sequences": cov}
    return {
        "scope": "selected_file", "mode": "sequence", "file_count": 1,
        "files": [f], "groups": {"all": group, "active": group},
        "features": sample_data()["features"], "view_features": None,
    }


class MissingContextTests(unittest.TestCase):
    def test_room_summary_does_not_call_gemini(self):
        from unittest.mock import AsyncMock
        for message in ("สรุปข้อมูลในห้องนี้", "ตรวจสอบข้อมูลซ้ำ",
                        "ตรวจสอบเลขทีมและลำดับ"):
            with (patch("ai_backend.main.configured", return_value=True),
                  patch("ai_backend.main.run_agent", new_callable=AsyncMock) as agent):
                response = TestClient(app).post(
                    "/api/chat", json={"message": message, "snapshot": None, "history": []})
            self.assertEqual(response.status_code, 200)
            body = response.json()
            self.assertTrue(body["needs_context"])
            self.assertIn("เลือกห้อง", body["answer"])
            self.assertEqual(body["mode"], "local")
            agent.assert_not_called()

    def test_general_guide_is_not_blocked_at_home(self):
        from unittest.mock import AsyncMock
        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.run_agent", new_callable=AsyncMock) as agent):
            agent.return_value = {"answer": "คู่มือระบบ", "mode": "agent", "tools": ["get_system_guide"]}
            response = TestClient(app).post(
                "/api/chat", json={"message": "วิธีใช้งานเว็บเป็นอย่างไร", "snapshot": None})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["mode"], "agent")
        agent.assert_awaited_once()


class SynthesisTests(unittest.TestCase):
    def test_requires_explicit_approval(self):
        payload = synthesis_request()
        payload.pop("approved")
        with self.assertRaises(ValidationError):
            SynthesisRequest.model_validate(payload)

    def test_rejects_raw_comment_fields(self):
        payload = synthesis_request()
        payload["batches"][0]["comments"] = ["real text"]
        with self.assertRaises(ValidationError):
            SynthesisRequest.model_validate(payload)

    def test_distinct_refs_across_batches(self):
        payload = SynthesisRequest.model_validate(synthesis_request())
        self.assertEqual(approved_refs(payload), {"B1:E1", "B1:E2", "B2:E1"})
        data = synthesis_input(payload)
        self.assertIn("[B1:E1]", data["batches"][0]["findings"])
        self.assertIn("[B2:E1]", data["batches"][1]["findings"])

    def test_masks_ids_from_model_summaries(self):
        payload = synthesis_request()
        payload["batches"][0]["answer"] = "ตรวจ 65000001 [E1] ติดต่อ abc@example.com"
        data = synthesis_input(SynthesisRequest.model_validate(payload))
        text = json.dumps(data, ensure_ascii=False)
        self.assertNotIn("65000001", text)
        self.assertNotIn("abc@example.com", text)
        self.assertIn("[รหัสปกปิด]", text)

    def test_synthesis_outage_keeps_batch_results(self):
        async def provider_fails(_):
            raise TimeoutError()
        with patch("ai_backend.main.synthesize_raw", side_effect=provider_fails):
            response = TestClient(app).post("/api/raw-synthesis", json=synthesis_request())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["mode"], "skipped")
        self.assertFalse(response.json()["answer"])

    def test_synthesis_endpoint_rejects_unauthorized_origin(self):
        r = TestClient(app).post("/api/raw-synthesis", json=synthesis_request(),
                                  headers={"Origin": "http://evil.test"})
        self.assertEqual(r.status_code, 403)


class FallbackTests(unittest.TestCase):
    def test_exact_count_can_be_answered_when_gemini_is_unavailable(self):
        message = "ในประเภทใจอาสา มีนักศึกษาที่ใช้งานจริงไม่ซ้ำกี่คน"
        answer = reliable_local_fallback(message, sample_data())
        self.assertTrue(answer["fallback"])
        self.assertEqual(answer["tools"], ["query_table"])
        self.assertIn("2 คน", answer["answer"])

    def test_semantic_question_cannot_be_invented(self):
        answer = reliable_local_fallback("ทำไมประเภทใจอาสาจึงมีแถวที่ถูกซ่อน",
                                         sample_data())
        self.assertIsNone(answer)

    def test_http_503_uses_local_calculation_only_when_verified(self):
        class ProviderUnavailable(Exception):
            status_code = 503
        async def fail(*args, **kwargs):
            raise ProviderUnavailable()
        payload = {"message": "ในประเภทใจอาสา มีนักศึกษาที่ใช้งานจริงไม่ซ้ำกี่คน",
                   "snapshot": synthetic_snapshot(), "history": []}
        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.run_agent", side_effect=fail)):
            response = TestClient(app).post("/api/chat", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result["mode"], "local")
        self.assertTrue(result["fallback"])
        self.assertIn("2 คน", result["answer"])

    def test_http_503_still_fails_for_unverifiable_question(self):
        class ProviderUnavailable(Exception):
            status_code = 503
        async def fail(*args, **kwargs):
            raise ProviderUnavailable()
        payload = {"message": "วิเคราะห์ว่าคนในไฟล์มาแทนกันจริงหรือไม่",
                   "snapshot": synthetic_snapshot(), "history": []}
        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.run_agent", side_effect=fail)):
            response = TestClient(app).post("/api/chat", json=payload)
        self.assertEqual(response.status_code, 503)
        self.assertIn("Gemini", response.json()["detail"])

    def test_existing_aliases_remain_stable_across_batches(self):
        def masked():
            return {"question": "ตรวจสอบ", "threads": [
                {"comments": [{"text": "[รหัส 12] และ [บุคคล 7]",
                                "author": "[ผู้เขียนปกปิด]"}],
                 "rows": [{"student_id": "[รหัส 12]", "name": "[บุคคล 7]",
                           "surname": ""}], "unmatched_id_candidates": []}
            ]}
        a = mask_personal_data(masked())
        b = mask_personal_data(masked())
        self.assertEqual(a["threads"][0]["rows"][0]["student_id"], "[รหัส 12]")
        self.assertEqual(b["threads"][0]["rows"][0]["name"], "[บุคคล 7]")


if __name__ == "__main__":
    unittest.main()
