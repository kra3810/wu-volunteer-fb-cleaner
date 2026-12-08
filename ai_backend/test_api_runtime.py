import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch
from . import api_runtime as runtime

class RuntimeTests(unittest.TestCase):
    def test_synthesis_copies_only_verified_findings(self):
        body=json.dumps({"parts":[{"answer":"ทีม 7 มาแทนสมาชิก [B1:E1]","refs":["B1:E1"]},{"answer":"ทีม 9 ไม่ระบุรหัส [B2:E2]","refs":["B2:E2"]}]},ensure_ascii=False)
        self.assertEqual(runtime.validate("synthesis","ทีม 7 มาแทนสมาชิก [B1:E1]",body),"ทีม 7 มาแทนสมาชิก [B1:E1]")
        for bad in ("ทีม 7 มาแทนตามรหัสที่ระบุ [B1:E1]","ทีม 7 มาแทนสมาชิก [B2:E2]","ทีม 7 มาแทนสมาชิก [B1:E1]\nทีม 7 มาแทนสมาชิก [B1:E1]"):
            with self.subTest(bad=bad),self.assertRaises(runtime.Failure):
                runtime.validate("synthesis",bad,body)
    def test_certification_retries_transient_error(self):
        with patch.object(runtime,"invoke",AsyncMock(side_effect=[runtime.Failure("http_503"),"ok"])) as invoke,patch.object(runtime.asyncio,"sleep",AsyncMock()):
            self.assertEqual(asyncio.run(runtime.probe(None,"plan","sys","user",900)),"ok")
            self.assertEqual(invoke.await_count,2)
    def test_certification_does_not_retry_quota_or_invalid_output(self):
        for reason in ("quota","plan_invalid_output","http_400"):
            with self.subTest(reason=reason),patch.object(runtime,"invoke",AsyncMock(side_effect=runtime.Failure(reason))) as invoke:
                with self.assertRaises(runtime.Failure):
                    asyncio.run(runtime.probe(None,"plan","sys","user",900))
                self.assertEqual(invoke.await_count,1)
