import asyncio
import os
import unittest
from unittest.mock import patch
from .model_failover import try_models, reset_quota_cooldowns

class EvidenceRetryTests(unittest.TestCase):
    def setUp(self):
        reset_quota_cooldowns()
    def test_transient_switches_only_with_opt_in(self):
        class ServiceError(Exception):
            status_code=503
        calls=[]
        async def invoke(model):
            calls.append(model)
            if model=="primary":raise ServiceError()
            return "verified"
        with patch.dict(os.environ,{"WU_AI_FALLBACK_MODELS":"backup"}):
            self.assertEqual(asyncio.run(try_models("primary",invoke,retry_transient=True)),("verified","backup",True))
        self.assertEqual(calls,["primary","backup"])
    def test_bad_request_is_not_retried(self):
        class RequestError(Exception):
            status_code=400
        calls=[]
        async def invoke(model):
            calls.append(model)
            raise RequestError()
        with patch.dict(os.environ,{"WU_AI_FALLBACK_MODELS":"backup"}):
            with self.assertRaises(RequestError):
                asyncio.run(try_models("primary",invoke,retry_transient=True))
        self.assertEqual(calls,["primary"])
