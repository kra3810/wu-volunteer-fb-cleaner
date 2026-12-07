"""Regression tests for WU AI aggregate counts and approved raw evidence.
Run from repository root: python -m unittest ai_backend.test_regression
All cases use synthetic records. No Gemini calls or database writes.
"""
import asyncio
import json
import unittest
from unittest.mock import patch
import os

from fastapi.testclient import TestClient
from pydantic import ValidationError

from .agent import agent_model_name, local_answer, run_agent, structured_count_intent
from .main import app
from .query import Condition, hidden_answer, query_records
from .raw import RawRequest, check_raw_locally, mask_personal_data


def sample_data():
    def row(ref, category, *, hidden=False, duplicate=False):
        return dict(student_ref=ref, category=category, hidden=hidden,
                    duplicate=duplicate, active=not hidden and not duplicate,
                    valid=True, incomplete=False, reply=False,
                    missing_id=False, missing_name=False, missing_surname=False,
                    missing_category=False, team=1, sequence=1)
    rows = [
        row(1, "ใจอาสา"),
        row(1, "วินัย"),
        row(2, "ใจอาสา", hidden=True),
        row(3, "ใจอาสา", hidden=True, duplicate=True),
        row(4, "ใจอาสา"),
    ]
    return {"view": None, "features": rows, "view_features": None,
            "groups": {}, "files": [], "scope": "selected_file", "truncated": False}


def raw_payload():
    return {
        "question": "เปรียบเทียบข้อมูลจำลอง",
        "topic": "all", "scope": "file", "scanned_threads": 1,
        "candidate_threads": 1, "partial": False, "approved": True,
        "threads": [{
            "ref": "E1",
            "comments": [{"ref": "E1C1", "text": "ข้อความจำลองหมายเลข 1",
                          "author": "ผู้ทดสอบ", "reply": False}],
            "rows": [{"source_ref": "E1C1", "student_id": "65000001",
                      "name": "ทดสอบ", "surname": "สมมติ",
                      "category": "ใจอาสา", "sequence": "1", "team": "1",
                      "hidden": False, "duplicate": False}],
            "total_comments": 1, "total_rows": 1,
            "unmatched_id_candidates": [],
        }],
    }


class AgentConfigTests(unittest.TestCase):
    def test_agent_defaults_to_tool_compatible_model(self):
        with patch.dict(os.environ, {"WU_AI_AGENT_MODEL": "", "WU_AI_MODEL": ""}):
            self.assertEqual(agent_model_name(), "gemini-3.5-flash")

    def test_agent_model_override_does_not_change_raw_default(self):
        with patch.dict(os.environ, {"WU_AI_AGENT_MODEL": "gemini-test-model", "WU_AI_MODEL": "legacy-model"}):
            self.assertEqual(agent_model_name(), "gemini-test-model")


class CountTests(unittest.TestCase):
    def test_rows_and_distinct_students_are_different(self):
        data = sample_data()
        conditions = [Condition(field="active", operator="eq", value="true")]
        result = query_records(data, "all", conditions, "none")
        self.assertEqual(result["rows"], 3)
        self.assertEqual(result["distinct_valid_students"], 2)

    def test_exact_category_person_count(self):
        question = "ในประเภทใจอาสา มีนักศึกษาที่ใช้งานจริงไม่ซ้ำกี่คน"
        result = structured_count_intent(question, sample_data())
        self.assertIn("2 คน", result["answer"])
        self.assertEqual(result["tools"], ["query_table"])

    def test_duplicate_and_hidden_are_not_the_same(self):
        result = structured_count_intent("ประเภทใจอาสา มีแถวที่ไม่ซ้ำกี่แถว", sample_data())
        self.assertIn("3 แถว", result["answer"])
        self.assertIn("อาจรวมแถวที่ซ่อน", result["answer"])

    def test_ambiguous_category_is_not_guessed(self):
        result = structured_count_intent("ประเภทใจอาสาหรือวินัยมีกี่คน", sample_data())
        self.assertIsNone(result)

    def test_filtered_view_count_uses_view_features(self):
        data = sample_data()
        data["view"] = {"filtered": True}
        data["view_features"] = data["features"][:1]
        result = structured_count_intent("ประเภทใจอาสามีกี่รายการ", data)
        self.assertIn("1 แถว", result["answer"])
        self.assertIn("ตารางที่แสดง", result["answer"])

    def test_explicit_all_overrides_filtered_view(self):
        data = sample_data()
        data["view"] = {"filtered": True}
        data["view_features"] = data["features"][:1]
        result = structured_count_intent("ประเภทใจอาสาทั้งหมดมีกี่รายการ", data)
        self.assertIn("4 แถว", result["answer"])

    def test_direct_count_bypasses_gemini(self):
        answer = asyncio.run(run_agent(
            "ในประเภทใจอาสา มีนักศึกษาที่ใช้งานจริงไม่ซ้ำกี่คน",
            sample_data(), [],
        ))
        self.assertEqual(answer["mode"], "agent")
        self.assertEqual(answer["tools"], ["query_table"])
        self.assertIn("2 คน", answer["answer"])
        self.assertIn("2 คน", local_answer(
            "ในประเภทใจอาสา มีนักศึกษาที่ใช้งานจริงไม่ซ้ำกี่คน",
            sample_data(),
        )["answer"])

    def test_hidden_explanation_does_not_expose_function_names(self):
        data = sample_data()
        answer = hidden_answer(data)
        self.assertNotIn("evaluateDuplicates", answer)
        self.assertNotIn("assignSequenceNumbers", answer)


class RawTests(unittest.TestCase):
    def test_explicit_approval_required(self):
        payload = raw_payload()
        payload.pop("approved")
        with self.assertRaises(ValidationError):
            RawRequest.model_validate(payload)

    def test_local_result_is_not_semantic_ai(self):
        payload = RawRequest.model_validate(raw_payload())
        result = check_raw_locally(payload, "ทดสอบระบบสำรอง")
        self.assertEqual(result["mode"], "local")
        self.assertEqual(result["refs"], ["E1"])
        self.assertIn("ไม่ใช่การตีความโดย Gemini", result["answer"])
        self.assertNotIn("65000001", result["answer"])
        self.assertNotIn("ข้อความจำลองหมายเลข 1", result["answer"])

    def test_model_masking_clears_student_identifiers(self):
        payload=raw_payload()
        payload["question"]="ตรวจรหัส 65000001 และ ทดสอบ"
        payload["threads"][0]["comments"][0]["text"]="ทดสอบ 65000001 โทร 0812345678 email jane@example.com"
        payload["threads"][0]["unmatched_id_candidates"]=["65000002"]
        masked=mask_personal_data(RawRequest.model_validate(payload).model_dump())
        text=json.dumps(masked,ensure_ascii=False)
        for private in ("65000001","65000002","0812345678","jane@example.com"):
            self.assertNotIn(private,text)
        self.assertEqual(masked["threads"][0]["unmatched_id_candidates"],[])
        self.assertIn("[รหัส 1]",text)
        self.assertEqual(masked["threads"][0]["comments"][0]["author"],"[ผู้เขียนปกปิด]")

    def test_provider_unavailable_returns_labeled_fallback(self):
        class ProviderUnavailable(Exception):
            status_code = 503

        async def failed(_):
            raise ProviderUnavailable()

        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.analyze_raw", side_effect=failed)):
            response = TestClient(app).post("/api/raw-analysis", json=raw_payload())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["mode"], "local")
        self.assertIn("Gemini", response.json()["answer"])


if __name__ == "__main__":
    unittest.main()
