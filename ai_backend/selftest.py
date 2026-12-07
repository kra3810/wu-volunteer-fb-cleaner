"""One-off synthetic provider checks, enabled via an explicit deployment setting.
No API route, credentials, customer messages or record data in logs.
"""
import asyncio
import logging
import os
from agents import function_tool
from openai import AsyncOpenAI
from .gateway import Target, GEMINI_URL, external_targets, safe_error_reason
from .model_failover import model_chain
from .portable import run_portable

log=logging.getLogger("uvicorn.error")

async def run_checks():
    @function_tool
    def count_test_rows()->str:
        """Return the number of rows in the synthetic test dataset."""
        return '{"rows":7}'
    primary=os.getenv("WU_AI_AGENT_MODEL") or os.getenv("WU_AI_MODEL") or "gemini-3.5-flash-lite"
    targets=([Target("gemini",m,GEMINI_URL,os.environ["GEMINI_API_KEY"]) for m in model_chain(primary)] if os.getenv("GEMINI_API_KEY") else [])+external_targets()
    async def check(t):
        try:
            async with asyncio.timeout(24):
                async with AsyncOpenAI(api_key=t.api_key,base_url=t.base_url,timeout=12,max_retries=0) as client:
                    r=await run_portable(client,t.model,"Answer in Thai. Call count_test_rows for the exact number.",[count_test_rows],"ชุดทดสอบมีทั้งหมดกี่แถว ตอบเป็นเลข 7 หากเครื่องมือคืนค่า 7",[],has_data=True,provider=t.provider)
                ok="count_test_rows" in r["tools"] and "7" in r["answer"]
                log.info("WU synthetic tool check provider=%s model=%s result=%s",t.provider,t.model,"PASS" if ok else "FAIL")
        except Exception as e:
            log.warning("WU synthetic tool check provider=%s model=%s result=FAIL type=%s status=%s reason=%s",t.provider,t.model,type(e).__name__,getattr(e,"status_code",None),safe_error_reason(e))
    await asyncio.gather(*(check(t) for t in targets))
