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
        for reason in ("quota","http_400"):
            with self.subTest(reason=reason),patch.object(runtime,"invoke",AsyncMock(side_effect=runtime.Failure(reason))) as invoke:
                with self.assertRaises(runtime.Failure):
                    asyncio.run(runtime.probe(None,"plan","sys","user",900))
                self.assertEqual(invoke.await_count,1)

    def test_schema_rejects_wrong_raw_root_and_extra_tool_keys(self):
        from jsonschema import validate, ValidationError
        validate({"findings":[],"limitations":["no evidence"]},runtime.schema_for("raw"))
        with self.assertRaises(ValidationError):validate([],runtime.schema_for("raw"))
        validate({"calls":[{"kind":"filter","filter":"hidden"}]},runtime.schema_for("plan"))
        with self.assertRaises(ValidationError):validate({"calls":[{"kind":"filter","filter":"hidden","fields":[]}]},runtime.schema_for("plan"))
        validate({"answer":"ok"},runtime.schema_for("review"))
    def test_local_quota_isolated_and_rolls_over(self):
        runtime.usage.clear()
        a=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        b=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        with patch.dict(runtime.LIMITS,{a.model:(2,3),b.model:(2,3)}):
            runtime.quota_reserve(a,0,"day1")
            runtime.quota_reserve(a,1,"day1")
            with self.assertRaisesRegex(runtime.Failure,"local_rpm"):runtime.quota_reserve(a,2,"day1")
            runtime.quota_reserve(b,2,"day1")
            runtime.quota_reserve(a,61,"day1")
            with self.assertRaisesRegex(runtime.Failure,"local_rpd"):runtime.quota_reserve(a,122,"day1")
            runtime.quota_reserve(a,122,"day2")
        runtime.usage.clear()
    def test_probe_corrects_invalid_output_once(self):
        with patch.object(runtime,"invoke",AsyncMock(side_effect=[runtime.Failure("plan_invalid_output"),"ok"])) as invoke:
            self.assertEqual(asyncio.run(runtime.probe(None,"plan","sys","user",900)),"ok")
            self.assertIn("exactly",invoke.await_args.args[2])
            self.assertEqual(invoke.await_count,2)

    def test_runtime_failover_preserves_original_messages_and_stage(self):
        a=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        b=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        payload=runtime.Generate(messages=[{"role":"system","content":"instructions"},{"role":"user","content":"prior tool evidence"}],stage="review")
        runtime.cooldown.clear()
        with patch.object(runtime,"auth",return_value=True),patch.object(runtime,"targets",return_value=[a,b]),patch.object(runtime,"certified",{a.id,b.id}),patch.object(runtime,"invoke",AsyncMock(side_effect=[runtime.Failure("quota",60),'{"answer":"ok"}'])) as call:
            response=asyncio.run(runtime.generate(payload,None))
            self.assertEqual(response.status_code,200)
            self.assertEqual(json.loads(response.body)["model"],b.id)
            self.assertEqual(call.await_args_list[0].args[1:],call.await_args_list[1].args[1:])
        runtime.cooldown.clear()

    def test_new_tool_contract(self):
        for tool in ({"kind":"calculate","scope":"all","numerator":"hidden","denominator":"rows"},{"kind":"compare","scope":"file","topic":"all","hiddenOnly":False}):
            self.assertTrue(runtime.plan_ok({"calls":[tool]}))
        self.assertFalse(runtime.plan_ok({"calls":[{"kind":"calculate","scope":"all","numerator":"active_students","denominator":"rows"}]}))

    def test_raw_accepts_comment_ref_and_restores_whitespace(self):
        payload={"threads":[{"ref":"E1","comments":[{"ref":"E1C1","text":"ทีม 7\n  มาแทนสมาชิก"},{"ref":"E1C2","text":"อีกข้อความ"}]}]}
        report={"findings":[{"title":"มาแทน","detail":"พบการมาแทน","evidence":[{"ref":"E1C1","quote":"ทีม 7 มาแทนสมาชิก"}]}],"limitations":[]}
        result=json.loads(runtime.validate("raw",json.dumps(report),json.dumps(payload)))
        self.assertEqual(result["findings"][0]["evidence"][0],{"ref":"E1","quote":"ทีม 7\n  มาแทนสมาชิก"})
        report["findings"][0]["evidence"][0]["ref"]="E1C2"
        with self.assertRaisesRegex(runtime.Failure,"quote_mismatch"):runtime.validate("raw",json.dumps(report),json.dumps(payload))
    def test_empty_findings_are_a_valid_no_finding_result(self):
        result=json.loads(runtime.validate("raw",'{"findings":[],"limitations":[]}','{"threads":[]}'))
        self.assertTrue(result["limitations"])
    def test_raw_repair_preserves_source_and_does_not_fabricate(self):
        t=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        body='{"allow_identifiers":false,"threads":[]}'
        payload=runtime.Generate(messages=[{"role":"system","content":"sys"},{"role":"user","content":body}],stage="raw")
        runtime.cooldown.clear()
        with patch.object(runtime,"auth",return_value=True),patch.object(runtime,"targets",return_value=[t]),patch.object(runtime,"certified",{t.id}),patch.object(runtime,"invoke",AsyncMock(side_effect=[runtime.Failure("raw_invalid_output_quote_mismatch"),'{"findings":[],"limitations":["no evidence"]}'])) as call:
            response=asyncio.run(runtime.generate(payload,None))
            self.assertEqual(response.status_code,200)
            self.assertEqual(call.await_count,2)
            self.assertEqual(call.await_args.args[3],body)

    def test_synthesis_selection_cannot_invent_candidate(self):
        body=json.dumps({"candidates":[{"id":1,"text":"finding"},{"id":2,"text":"finding 2"}]})
        self.assertEqual(json.loads(runtime.validate("synthesis",'{"selected":[2,1]}',body)),{"selected":[2,1]})
        for bad in ('{"selected":[99]}','{"selected":[1,1]}','{"selected":[true]}'):
            with self.assertRaises(runtime.Failure):runtime.validate("synthesis",bad,body)
    def test_real_identifiers_require_config_and_explicit_approval(self):
        t=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        def payload(approved):
            return runtime.Generate(messages=[{"role":"system","content":"sys"},{"role":"user","content":json.dumps({"allow_identifiers":True,"approved":approved,"threads":[]})}],stage="raw")
        runtime.cooldown.clear()
        with patch.object(runtime,"auth",return_value=True),patch.object(runtime,"targets",return_value=[t]),patch.object(runtime,"certified",{t.id}),patch.object(runtime,"invoke",AsyncMock(return_value='{"findings":[],"limitations":["no evidence"]}')) as invoke:
            with patch.dict(runtime.os.environ,{"WU_AI_PAID_PERSONAL_DATA_ALLOWED":"0"}):
                self.assertEqual(asyncio.run(runtime.generate(payload(True),None)).status_code,403)
            with patch.dict(runtime.os.environ,{"WU_AI_PAID_PERSONAL_DATA_ALLOWED":"1"}):
                self.assertEqual(asyncio.run(runtime.generate(payload(False),None)).status_code,403)
                self.assertEqual(asyncio.run(runtime.generate(payload(True),None)).status_code,200)
            self.assertEqual(invoke.await_count,1)

    def test_failed_model_recertifies_without_retesting_healthy_model(self):
        a=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        b=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        async def test():
            with patch.object(runtime,"targets",return_value=[a,b]),patch.object(runtime,"certified",set()),patch.object(runtime,"certification_state",{}),patch.object(runtime.time,"monotonic",return_value=100) as clock:
                async def certify(t):
                    if t==a and clock.return_value==100:return "FAIL http_503"
                    runtime.certified.add(t.id);return "PASS"
                with patch.object(runtime,"certify",side_effect=certify) as call:
                    await runtime.certification_round()
                    self.assertEqual(runtime.certified,{b.id})
                    self.assertEqual(runtime.certification_status()[a.id]["retry_in_seconds"],120)
                    await runtime.certification_round()
                    self.assertEqual(call.call_count,2)
                    clock.return_value=221
                    await runtime.certification_round()
                    self.assertEqual(runtime.certified,{a.id,b.id})
                    self.assertEqual(call.call_count,3)
                    self.assertEqual(runtime.certification_status()[a.id]["state"],"ready")
        asyncio.run(test())

    def test_certification_backoff_bounded_and_quota_aware(self):
        self.assertEqual(runtime.certification_delay(1,"http_503"),120)
        self.assertEqual(runtime.certification_delay(2,"http_503"),240)
        self.assertEqual(runtime.certification_delay(50,"http_503"),1800)
        self.assertGreaterEqual(runtime.certification_delay(1,"local_rpd"),3600)
        self.assertGreaterEqual(runtime.certification_delay(1,"http_401"),1800)

    def test_plan_invalid_output_repair_is_bounded_and_preserves_question(self):
        t=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        payload=runtime.Generate(messages=[{"role":"system","content":"sys"},{"role":"user","content":"synthetic question"}],stage="plan")
        with patch.object(runtime,"auth",return_value=True),patch.object(runtime,"targets",return_value=[t]),patch.object(runtime,"certified",{t.id}),patch.object(runtime,"cooldown",{}),patch.object(runtime,"invoke",AsyncMock(side_effect=[runtime.Failure("plan_invalid_output"),'{"calls":[{"kind":"search","query":"ทีม2 คะแนน0","filter":"all"}]}'])) as call:
            response=asyncio.run(runtime.generate(payload,None))
            self.assertEqual(response.status_code,200)
            self.assertEqual(call.await_count,2)
            self.assertEqual(call.await_args.args[3],"synthetic question")
            self.assertIn('"kind":"search"',call.await_args.args[2])

    def test_cooldown_status_and_request_rejection_have_consistent_reasons(self):
        a=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        b=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        payload=runtime.Generate(messages=[{"role":"system","content":"test"},{"role":"user","content":"synthetic"}],stage="plan",exclude=[b.id])
        async def check():
            with patch.object(runtime,"auth",return_value=True),patch.object(runtime,"targets",return_value=[a,b]),patch.object(runtime,"certified",{a.id,b.id}),patch.object(runtime,"certification_state",{}),patch.object(runtime,"cooldown",{}),patch.object(runtime,"cooldown_reason",{}),patch.object(runtime,"usage",{}),patch.object(runtime,"invoke",AsyncMock(side_effect=runtime.Failure("http_503",20))) as invoke:
                first=await runtime.generate(payload,None)
                self.assertEqual(json.loads(first.body)["reasons"],["http_503"])
                status=json.loads((await runtime.status(None)).body)
                self.assertEqual(status["models"],[b.id])
                self.assertEqual(status["certification"][a.id]["state"],"cooldown")
                second=json.loads((await runtime.generate(payload,None)).body)
                self.assertEqual(second["reasons"],["cooldown"])
                self.assertGreater(second["retry_after_seconds"],0)
                self.assertEqual(second["attempted"],[])
                self.assertEqual(invoke.await_count,1)
        asyncio.run(check())

    def test_startup_and_changed_instance_never_call_uncertified_provider(self):
        a=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        payload=runtime.Generate(messages=[{"role":"system","content":"test"},{"role":"user","content":"synthetic"}],stage="plan")
        async def check():
            with patch.object(runtime,"auth",return_value=True),patch.object(runtime,"targets",return_value=[a]),patch.object(runtime,"certified",set()),patch.object(runtime,"certification_state",{}),patch.object(runtime,"cooldown",{}),patch.object(runtime,"invoke",AsyncMock()) as invoke:
                result=await runtime.status(None)
                self.assertEqual(result.status_code,503)
                self.assertEqual(json.loads(result.body)["models"],[])
                self.assertEqual(json.loads((await runtime.generate(payload,None)).body)["reasons"],["not_certified"])
                payload.expected_instance="another-instance"
                result=await runtime.generate(payload,None)
                self.assertEqual(result.status_code,409)
                self.assertEqual(json.loads(result.body)["reasons"],["runtime_changed"])
                invoke.assert_not_awaited()
        asyncio.run(check())

    def test_certification_primary_does_not_block_backup(self):
        a=runtime.Target("gemini","gemini-3.5-flash-lite","fake")
        b=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        async def check():
            release=asyncio.Event();backup_done=asyncio.Event()
            async def certify(t):
                if t==a:await release.wait()
                runtime.certified.add(t.id)
                if t==b:backup_done.set()
                return "PASS"
            with patch.object(runtime,"targets",return_value=[a,b]),patch.object(runtime,"certified",set()),patch.object(runtime,"certification_state",{}),patch.object(runtime,"cooldown",{}),patch.object(runtime,"usage",{}),patch.object(runtime,"certify",side_effect=certify):
                task=asyncio.create_task(runtime.certification_round())
                try:
                    await asyncio.wait_for(backup_done.wait(),1)
                    self.assertTrue(runtime.model_availability(b)["available"])
                    self.assertFalse(runtime.model_availability(a)["available"])
                finally:
                    release.set();await task
        asyncio.run(check())

    def test_local_quota_exhaustion_is_not_reported_ready(self):
        a=runtime.Target("gemini","gemini-3.1-flash-lite","fake")
        with patch.object(runtime,"certified",{a.id}),patch.object(runtime,"usage",{}),patch.object(runtime,"cooldown",{}),patch.dict(runtime.LIMITS,{a.model:(1,2)}):
            runtime.quota_reserve(a)
            self.assertEqual(runtime.model_availability(a)["reason"],"local_rpm")
            self.assertFalse(runtime.model_availability(a)["available"])
            self.assertGreater(runtime.model_availability(a)["retry_in_seconds"],0)

    def test_raw_time_budget_is_longer_but_total_request_is_bounded(self):
        self.assertEqual(runtime.attempt_timeout("raw",48),28)
        self.assertEqual(runtime.attempt_timeout("raw",48,repair=True),20)
        self.assertEqual(runtime.attempt_timeout("raw",19),19)
        self.assertEqual(runtime.attempt_timeout("plan",48),15)
        self.assertEqual(runtime.attempt_timeout("review",48,repair=True),12)
        self.assertEqual(runtime.attempt_timeout("raw",-1),0)
        self.assertLess(runtime.REQUEST_DEADLINE+3,55)


    def test_certification_transport_timeout_is_separate_from_interactive_timeout(self):
        self.assertEqual(runtime.provider_timeout("plan",True),30)
        self.assertEqual(runtime.provider_timeout("raw",True),35)
        self.assertEqual(runtime.provider_timeout("plan"),18)
        self.assertEqual(runtime.provider_timeout("raw"),30)
        self.assertEqual(runtime.attempt_timeout("plan",48),15)

    def test_certification_timeout_does_not_immediately_replay_request(self):
        with patch.object(runtime,"invoke",AsyncMock(side_effect=runtime.Failure("timeout",15))) as invoke:
            with self.assertRaisesRegex(runtime.Failure,"timeout"):
                asyncio.run(runtime.probe(None,"plan","sys","user",900,diagnostic=True))
            self.assertEqual(invoke.await_count,1)
