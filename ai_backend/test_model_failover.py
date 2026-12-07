"""Gemini quota-based model switching with synthetic provider errors only.

No real API keys, student data, database access, or paid requests in tests.
"""
import asyncio
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from . import model_failover as switcher
from .agent import run_agent
from .raw import RawRequest, analyze_raw
from .synthesis import SynthesisRequest, synthesize_raw
from .test_regression import raw_payload
from .test_synthesis import synthesis_request


class QuotaError(Exception):
    status_code = 429


class BadRequest(Exception):
    status_code = 400


def completion(text):
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=text))]
    )


class MockGeminiClient:
    def __init__(self, make_response):
        self.chat = SimpleNamespace(completions=SimpleNamespace(
            create=self._create))
        self.make_response = make_response
        self.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False

    async def _create(self, *, model, **_):
        self.calls.append(model)
        return self.make_response(model)


class ModelFailoverTests(unittest.TestCase):
    def setUp(self):
        switcher.reset_quota_cooldowns()
        self.patched_env = patch.dict(os.environ, {
            "WU_AI_AGENT_MODEL": "gemini-3.5-flash",
            "WU_AI_MODEL": "gemini-3.5-flash-lite",
            "WU_AI_FALLBACK_MODELS": "gemini-3.5-flash-lite,gemini-3.1-flash-lite",
            "GEMINI_API_KEY": "synthetic-test-only-not-a-real-secret",
        })
        self.patched_env.start()

    def tearDown(self):
        switcher.reset_quota_cooldowns()
        self.patched_env.stop()

    def test_primary_untouched_while_healthy(self):
        visited = []
        async def run(model):
            visited.append(model)
            return "Gemini"
        answer, model, fallback = asyncio.run(switcher.try_models(
            "gemini-3.5-flash", run))
        self.assertEqual(answer, "Gemini")
        self.assertEqual(model, "gemini-3.5-flash")
        self.assertFalse(fallback)
        self.assertEqual(visited, ["gemini-3.5-flash"])

    def test_model_failover_after_429_and_reuses_backup_during_cooldown(self):
        visited = []
        async def run(model):
            visited.append(model)
            if model == "gemini-3.5-flash":
                raise QuotaError()
            return "real model response"
        first = asyncio.run(switcher.try_models("gemini-3.5-flash", run))
        second = asyncio.run(switcher.try_models("gemini-3.5-flash", run))
        self.assertEqual(first, ("real model response", "gemini-3.5-flash-lite", True))
        self.assertEqual(second, first)
        self.assertEqual(visited, [
            "gemini-3.5-flash", "gemini-3.5-flash-lite",
            "gemini-3.5-flash-lite"])

    def test_second_backup_if_both_primary_and_first_backup_full(self):
        calls = []
        async def run(model):
            calls.append(model)
            if model != "gemini-3.1-flash-lite":
                raise QuotaError()
            return "third model"
        answer, model, backup = asyncio.run(switcher.try_models(
            "gemini-3.5-flash", run))
        self.assertEqual((model, backup), ("gemini-3.1-flash-lite", True))
        self.assertEqual(answer, "third model")
        self.assertEqual(len(calls), 3)

    def test_non_quota_error_does_not_switch(self):
        visited = []
        async def fail(model):
            visited.append(model)
            raise BadRequest()
        with self.assertRaises(BadRequest):
            asyncio.run(switcher.try_models("gemini-3.5-flash", fail))
        self.assertEqual(visited, ["gemini-3.5-flash"])

    def test_all_quota_errors_fail_clearly_without_local_answer(self):
        async def fail(_):
            raise QuotaError()
        with self.assertRaises(QuotaError):
            asyncio.run(switcher.try_models("gemini-3.5-flash", fail))
        with self.assertRaises(switcher.AllModelsRateLimited) as captured:
            asyncio.run(switcher.try_models("gemini-3.5-flash", fail))
        self.assertEqual(captured.exception.status_code, 429)

    def test_deduplicates_and_limits_model_list(self):
        with patch.dict(os.environ, {"WU_AI_FALLBACK_MODELS": (
            "gemini-3.5-flash,gemini-3.5-flash-lite,"
            "gemini-3.5-flash-lite,gemini-3.1-flash-lite,extra")}):
            self.assertEqual(switcher.model_chain("gemini-3.5-flash"), [
                "gemini-3.5-flash", "gemini-3.5-flash-lite",
                "gemini-3.1-flash-lite"])

    def test_raw_endpoint_reports_429_when_every_model_is_out(self):
        from fastapi.testclient import TestClient
        from .main import app
        async def all_models_limited(*_args):
            raise switcher.AllModelsRateLimited("Synthetic free quota exhaustion")
        with (patch("ai_backend.main.configured", return_value=True),
              patch("ai_backend.main.analyze_raw", side_effect=all_models_limited)):
            response = TestClient(app).post(
                "/api/raw-analysis", json=raw_payload())
        self.assertEqual(response.status_code, 429)
        self.assertIn("โควตา", response.json()["detail"])

    def test_retry_after_or_daily_quota_holdoff(self):
        err = QuotaError()
        err.response = SimpleNamespace(headers={"retry-after": "44"})
        self.assertEqual(switcher._retry_after(err), 44)
        err.body = {"error": {"details": [{"violations": [
            {"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}
        self.assertGreaterEqual(switcher._retry_after(err), 600)

    def test_real_agent_code_retries_tool_capable_model(self):
        visited = []
        async def model_run(agent, _history, **_kw):
            model = agent.model.model
            visited.append(model)
            if model == "gemini-3.5-flash":
                raise QuotaError()
            return SimpleNamespace(final_output="คำตอบจาก Gemini สำรอง",
                                   new_items=[])
        with patch("ai_backend.agent.Runner.run", side_effect=model_run):
            answer = asyncio.run(run_agent("อธิบายวิธีใช้งาน WU AI", None, []))
        self.assertEqual(answer["mode"], "agent")
        self.assertTrue(answer["fallback_model"])
        self.assertEqual(answer["model_used"], "gemini-3.5-flash-lite")
        self.assertEqual(answer["answer"], "คำตอบจาก Gemini สำรอง")
        self.assertEqual(visited, ["gemini-3.5-flash", "gemini-3.5-flash-lite"])

    def test_raw_analysis_uses_backup_without_skipping_consent(self):
        client = MockGeminiClient(
            lambda model: (_ for _ in ()).throw(QuotaError())
            if model == "gemini-3.5-flash-lite"
            else completion("ข้อมูลจำลอง [E1]"))
        request = RawRequest.model_validate(raw_payload())
        with patch("ai_backend.raw.AsyncOpenAI", return_value=client):
            response = asyncio.run(analyze_raw(request))
        self.assertTrue(response["fallback_model"])
        self.assertEqual(response["model_used"], "gemini-3.1-flash-lite")
        self.assertEqual(response["refs"], ["E1"])
        self.assertEqual(client.calls, [
            "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])

    def test_synthesis_uses_backup_and_preserves_citation_check(self):
        client = MockGeminiClient(
            lambda model: (_ for _ in ()).throw(QuotaError())
            if model == "gemini-3.5-flash-lite"
            else completion("ยืนยันจากตัวอย่าง [B1:E1]"))
        request = SynthesisRequest.model_validate(synthesis_request())
        with patch("ai_backend.synthesis.AsyncOpenAI", return_value=client):
            response = asyncio.run(synthesize_raw(request))
        self.assertEqual(response["mode"], "agent")
        self.assertEqual(response["refs"], ["B1:E1"])
        self.assertTrue(response["fallback_model"])
        self.assertEqual(client.calls, [
            "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])


if __name__ == "__main__":
    unittest.main()
