"""Offline provider routing regression tests; no real API calls."""
import asyncio
import os
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from .gateway import route_chat, external_targets, available_providers, reset_cooldowns, GatewayUnavailable
from .model_failover import reset_quota_cooldowns
from .agent import run_agent

class Quota(Exception):
    status_code=429

class Unavailable(Exception):
    status_code=503

class Invalid(Exception):
    status_code=400

ENV={"GEMINI_API_KEY":"fake-gemini","WU_AI_FALLBACK_MODELS":"gemini-backup",
     "WU_AI_FREE_PROVIDER_OPT_IN":"1","GROQ_API_KEY":"fake-groq","WU_AI_GROQ_MODEL":"openai/gpt-oss-20b",
     "OPENROUTER_API_KEY":"fake-router","WU_AI_OPENROUTER_MODEL":"openrouter/free",
     "CLOUDFLARE_AI_TOKEN":"fake-cf","CLOUDFLARE_ACCOUNT_ID":"a"*32,"WU_AI_CLOUDFLARE_MODEL":"@cf/openai/gpt-oss-20b"}

class GatewayTests(unittest.TestCase):
    def setUp(self):
        self.env=patch.dict(os.environ,ENV,clear=True)
        self.env.start(); reset_cooldowns();reset_quota_cooldowns()

    def tearDown(self):
        self.env.stop(); reset_cooldowns();reset_quota_cooldowns()

    def test_primary(self):
        calls=[]
        async def invoke(t):
            calls.append(t.provider)
            return "answer"
        r=asyncio.run(route_chat("gemini-primary",invoke,allow_external=True))
        self.assertEqual(r,("answer","gemini","gemini-primary",False))
        self.assertEqual(calls,["gemini"])

    def test_quota_fallback_and_cooldown(self):
        calls=[]
        async def invoke(t):
            calls.append((t.provider,t.model))
            if t.provider in ("gemini","groq"):raise Quota()
            return "answer"
        r=asyncio.run(route_chat("gemini-primary",invoke,allow_external=True))
        self.assertEqual(r,("answer","openrouter","openrouter/free",True))
        self.assertEqual([p for p,m in calls],["gemini","gemini","groq","openrouter"])
        calls.clear()
        asyncio.run(route_chat("gemini-primary",invoke,allow_external=True))
        self.assertEqual(calls,[("openrouter","openrouter/free")])

    def test_no_cross_provider_without_consent(self):
        calls=[]
        async def invoke(t):
            calls.append(t.provider);raise Quota()
        with self.assertRaises(Quota):
            asyncio.run(route_chat("gemini-primary",invoke))
        self.assertEqual(calls,["gemini","gemini"])

    def test_transient(self):
        async def invoke(t):
            if t.provider=="gemini":raise Unavailable()
            return "ok"
        self.assertEqual(asyncio.run(route_chat("gemini-primary",invoke,allow_external=True))[1],"groq")

    def test_invalid_not_retried(self):
        calls=[]
        async def invoke(t):
            calls.append(t.provider);raise Invalid()
        with self.assertRaises(Invalid):
            asyncio.run(route_chat("gemini-primary",invoke,allow_external=True))
        self.assertEqual(calls,["gemini"])

    def test_provider_bad_request_switches_model(self):
        from openai import BadRequestError
        import httpx
        calls=[]
        async def invoke(t):
            calls.append(t.model)
            if t.model=="gemini-primary":
                raise BadRequestError("unsupported model request",response=httpx.Response(400,request=httpx.Request("POST","https://example.invalid")),body=None)
            return "ok"
        r=asyncio.run(route_chat("gemini-primary",invoke))
        self.assertEqual(r,("ok","gemini","gemini-backup",True))
        self.assertEqual(calls,["gemini-primary","gemini-backup"])
        calls.clear()
        asyncio.run(route_chat("gemini-primary",invoke))
        self.assertEqual(calls,["gemini-backup"])

    def test_timeout_switches_model(self):
        async def invoke(t):
            if t.model=="gemini-primary":raise TimeoutError()
            return "ok"
        self.assertEqual(asyncio.run(route_chat("gemini-primary",invoke))[2],"gemini-backup")

    def test_service_error_switches_model(self):
        async def invoke(t):
            if t.model=="gemini-primary":raise Unavailable()
            return "ok"
        self.assertEqual(asyncio.run(route_chat("gemini-primary",invoke))[2],"gemini-backup")

    def test_all_exhausted(self):
        async def invoke(t):raise Quota()
        with self.assertRaises(GatewayUnavailable) as ctx:
            asyncio.run(route_chat("gemini-primary",invoke,allow_external=True))
        self.assertEqual(ctx.exception.status_code,429)
        self.assertEqual(ctx.exception.attempted,("gemini","groq","openrouter","cloudflare"))

    def test_explicit_opt_in_and_free_router(self):
        with patch.dict(os.environ,{"WU_AI_FREE_PROVIDER_OPT_IN":"0"}):
            self.assertEqual(available_providers(),["gemini"])
        with patch.dict(os.environ,{"WU_AI_OPENROUTER_MODEL":"paid/model"}):
            self.assertNotIn("openrouter",available_providers())

    def test_agent_integration(self):
        calls=[]
        async def fake_run(agent,*args,**kwargs):
            calls.append(agent.model.model)
            if len(calls)<=2:raise Quota()
            return SimpleNamespace(final_output="ทดสอบผ่าน",new_items=[])
        with patch("ai_backend.agent.Runner.run",side_effect=fake_run):
            r=asyncio.run(run_agent("อธิบายวิธีใช้งาน WU AI",None,[],allow_external=True))
        self.assertEqual(r["provider_used"],"groq")
        self.assertTrue(r["fallback_model"])
        self.assertEqual(r["answer"],"ทดสอบผ่าน")

if __name__=="__main__":
    unittest.main()

