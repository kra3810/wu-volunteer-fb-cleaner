import asyncio
import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from agents import function_tool
from .portable import run_portable,parse_plan,ProtocolError

class PortableTests(unittest.TestCase):
    def test_tool_cycle(self):
        calls=[]
        @function_tool
        def count_rows(scope:str)->str:
            """Return the exact row count."""
            calls.append(scope)
            return json.dumps({"rows":7})
        def response(text):
            return SimpleNamespace(model="test/model",choices=[SimpleNamespace(message=SimpleNamespace(content=text))])
        create=AsyncMock(side_effect=[response('{"calls":[{"name":"count_rows","arguments":{"scope":"all"}}]}'),response("7 แถว")])
        client=SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
        r=asyncio.run(run_portable(client,"test/model","Read only",[count_rows],"นับแถว",[],has_data=True,provider="groq"))
        self.assertEqual(calls,["all"]);self.assertEqual(r["tools"],["count_rows"]);self.assertEqual(r["answer"],"7 แถว")
        self.assertNotIn("tools",create.call_args.kwargs)
        self.assertIn('7',create.call_args.kwargs["messages"][-1]["content"])
    def test_rejects_unknown_and_invalid(self):
        @function_tool
        def safe(x:int)->str:
            return str(x)
        for value in ['{"calls":[{"name":"delete","arguments":{}}]}','{"calls":[{"name":"safe","arguments":{"x":"1"}}]}','{"calls":[{"name":"safe","arguments":{"x":1,"extra":true}}]}','{"calls":[],"answer":"invented"}']:
            with self.assertRaises(ProtocolError):
                parse_plan(value,{"safe":safe})

    def test_diagnostics_never_return_provider_body(self):
        from .gateway import safe_error_reason
        error=SimpleNamespace(body={"error":{"message":"invalid auth key SECRET_VALUE"}})
        self.assertEqual(safe_error_reason(error),"invalid_key")
        self.assertEqual(safe_error_reason(SimpleNamespace(body={"message":"SECRET_VALUE"})),"unclassified")
