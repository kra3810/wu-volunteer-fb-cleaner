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

async def diagnose_gemini():
    """Bounded synthetic request: report only fixed safe error categories."""
    import httpx
    import re
    key=os.getenv("GEMINI_API_KEY","").strip()
    if not key:
        log.warning("WU Gemini probe: missing_key")
        return
    def reason(body):
        raw=str(body).lower()
        for needles,label in [
            (("user location is not supported","location is not supported","unsupported country","unsupported region"),"location_not_supported"),
            (("api_key_invalid","api key not valid","invalid api key","api key expired"),"invalid_key"),
            (("api_key_service_blocked","api_key_http_referrer_blocked","api_key_ip_address_blocked","permission_denied"),"key_restricted"),
            (("billing","paid tier","free tier is not available"),"billing_or_tier"),
            (("not found","not supported for generatecontent","model_not_found"),"model_unavailable"),
            (("resource_exhausted","quota","rate limit"),"quota"),
            (("invalid_argument","invalid json payload","invalid argument"),"invalid_request"),
            (("failed_precondition",),"failed_precondition_other"),
        ]:
            if any(n in raw for n in needles): return label
        return "unclassified"
    models=list(dict.fromkeys([os.getenv("WU_AI_AGENT_MODEL") or "gemini-3.5-flash", os.getenv("WU_AI_MODEL") or "gemini-3.5-flash-lite", "gemini-3.5-flash-lite"]))[:3]
    async with httpx.AsyncClient(timeout=12) as client:
        async def check(model,kind):
            if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,100}",model):
                log.warning("WU Gemini probe: invalid_model_setting")
                return
            try:
                if kind=="native":
                    r=await client.post("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",
                        headers={"x-goog-api-key":key},json={"contents":[{"parts":[{"text":"Reply OK"}]}],"generationConfig":{"maxOutputTokens":128}})
                else:
                    r=await client.post(GEMINI_URL+"chat/completions",headers={"Authorization":"Bearer "+key},
                        json={"model":model,"messages":[{"role":"user","content":"Reply OK"}],"max_tokens":128})
                try: body=r.json()
                except ValueError: body={}
                log.warning("WU Gemini probe model=%s endpoint=%s HTTP=%s reason=%s",model,kind,r.status_code,"ok" if r.is_success else reason(body))
            except Exception as e:
                log.warning("WU Gemini probe model=%s endpoint=%s transport=%s",model,kind,type(e).__name__)
        await asyncio.gather(*(check(m,k) for m in models for k in ("native","compat")))
