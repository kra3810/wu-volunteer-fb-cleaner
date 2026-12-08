"""Local development API. No database credentials or write tools."""
from pathlib import Path
import time
from collections import deque
from urllib.parse import urlsplit
import asyncio
import logging
import hmac
import os
from typing import Literal
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from .gateway import available_providers, chat_configured, GatewayUnavailable
from .agent import run_agent, local_answer, reliable_local_fallback, needs_room_data, configured, hidden_reason_intent
from .query import FeatureRow, hidden_answer
from .raw import RawRequest, analyze_raw, check_raw_locally
from .synthesis import SynthesisRequest, synthesize_raw

ROOT = Path(__file__).resolve().parents[1]
from contextlib import asynccontextmanager
from .api_runtime import router as runtime_router, startup as runtime_startup, wait_for_initial_ready, certification_status

@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(runtime_startup())
    try:
        await wait_for_initial_ready(task)
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

app = FastAPI(title="WU AI Assistant", docs_url=None, redoc_url=None, lifespan=lifespan)
app.include_router(runtime_router)
# Production serves frontend and API from one HTTPS origin: cross-origin
# access is deliberately disabled. Local development still uses port 8080/8081.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[] if os.environ.get("WU_AI_DEPLOYMENT") == "production" else [
        "http://localhost:8080", "http://127.0.0.1:8080",
        "http://localhost:8081", "http://127.0.0.1:8081",
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def synthetic_provider_checks():
    if os.getenv("WU_AI_SELF_TEST")=="2":
        try:
            until=int(os.getenv("WU_AI_DIAGNOSTIC_UNTIL","0"))
        except ValueError:
            until=0
        if time.time()<until:
            from .selftest import diagnose_gemini
            await diagnose_gemini()
    elif os.getenv("WU_AI_SELF_TEST")=="1":
        from .selftest import run_checks
        await run_checks()


def gemini_quota_diagnostics(exc):
    """Read only quota identifiers, limits and models; never log provider body."""
    body = getattr(exc, "body", None)
    if not isinstance(body, dict):
        response = getattr(exc, "response", None)
        if response is not None:
            try:
                body = response.json()
            except (ValueError, TypeError):
                body = None
    if not isinstance(body, dict):
        return []
    error = body.get("error", body)
    if not isinstance(error, dict):
        return []
    details = error.get("details", [])
    if not isinstance(details, list):
        return []
    result = []
    for detail in details[:8]:
        if not isinstance(detail, dict):
            continue
        for row in detail.get("violations", [])[:8]:
            if not isinstance(row, dict):
                continue
            identifier = str(row.get("quotaId", ""))[:100]
            metric = str(row.get("quotaMetric", ""))[-100:]
            amount = str(row.get("quotaValue", row.get("quota_limit_value", "")))[:30]
            model = str((row.get("quotaDimensions") or {}).get("model", ""))[:70]
            if identifier or metric:
                result.append({"quota_id": identifier, "metric": metric,
                               "limit": amount, "model": model})
        delay = detail.get("retryDelay")
        if isinstance(delay, str) and len(delay) <= 24:
            result.append({"provider_retry_delay": delay})
    return result[:12]


def cloud_mode():
    return os.environ.get("WU_AI_DEPLOYMENT") == "production"


_recent_api_calls = deque()
_api_rate_lock = asyncio.Lock()


async def cloud_request_allowed():
    """Bound paid Gemini requests per instance without any extra datastore."""
    try:
        limit = max(1, min(120, int(os.environ.get("WU_AI_REQUESTS_PER_MIN", "12"))))
    except ValueError:
        limit = 12
    now = time.monotonic()
    async with _api_rate_lock:
        while _recent_api_calls and _recent_api_calls[0] <= now - 60:
            _recent_api_calls.popleft()
        if len(_recent_api_calls) >= limit:
            return False
        _recent_api_calls.append(now)
        return True


def edge_auth_error(request: Request):
    """Optional production-only trusted gateway; never accept a browser-supplied secret."""
    if os.getenv("WU_AI_REQUIRE_EDGE_SECRET") != "1":
        return None
    secret = os.getenv("WU_AI_EDGE_SECRET", "")
    if len(secret) < 32:
        return JSONResponse({"detail":"Trusted gateway is not configured"}, status_code=503)
    supplied = request.headers.get("X-WU-Edge-Secret", "")
    if not hmac.compare_digest(supplied.encode("utf-8"), secret.encode("utf-8")):
        return JSONResponse({"detail":"Trusted gateway required"}, status_code=403)
    return None


@app.middleware("http")
async def cloud_response_headers_and_rate_limit(request: Request, call_next):
    """No website password or login. Limit costly AI calls in cloud mode."""
    if not cloud_mode():
        return await call_next(request)
    if request.method == "POST" and request.url.path.startswith("/api/"):
        denied = edge_auth_error(request)
        if denied is not None:
            return denied
        if not await cloud_request_allowed():
            return JSONResponse(
                {"detail": "มีคำขอ AI มากเกินไป กรุณาลองใหม่ในอีกสักครู่"},
                status_code=429, headers={"Retry-After": "60"})
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    if request.headers.get("x-forwarded-proto") == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response


def validate_api_request(request: Request):
    origin = request.headers.get("origin")
    if cloud_mode():
        # Browser requests from another origin are rejected.
        # This is not authentication; the service is public.
        if origin:
            parsed = urlsplit(origin)
            if parsed.scheme != "https" or parsed.netloc.lower() != (
                request.headers.get("host", "").lower()):
                raise HTTPException(403, "Cross-origin requests are not allowed")
        return
    if request.client and request.client.host not in {"127.0.0.1", "::1", "testclient"}:
        raise HTTPException(403, "Local development only")
    if origin and origin not in {
        "http://localhost:8080", "http://127.0.0.1:8080",
        "http://localhost:8081", "http://127.0.0.1:8081",
    }:
        raise HTTPException(403, "Origin not allowed")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")

class Coverage(Strict):
    highest: int = Field(ge=0, le=1000000)
    present: int = Field(ge=0, le=1000000)
    missing: int = Field(ge=0, le=1000000)
    examples: list[int] = Field(max_length=30)

class FileStats(Strict):
    total: int = Field(ge=0)
    duplicates: int = Field(ge=0)
    incomplete: int = Field(ge=0)
    hidden: int = Field(ge=0)
    unique_students: int = Field(ge=0)
    active: int = Field(ge=0)
    active_incomplete: int = Field(ge=0)
    valid: int = Field(ge=0)
    active_students: int = Field(ge=0)
    teams: Coverage
    sequences: Coverage

class GroupStats(Strict):
    rows: int = Field(ge=0)
    active: int = Field(ge=0)
    hidden: int = Field(ge=0)
    duplicates: int = Field(ge=0)
    incomplete: int = Field(ge=0)
    valid_ids: int = Field(ge=0)
    active_students: int = Field(ge=0)
    replies: int = Field(ge=0)
    categories: dict[Literal["ภาวะผู้นำ","ใจอาสา","ชั่วโมงทุน","กตัญญู","วินัย","แก้คะแนนรู้วินัย","แก้ความประพฤติ","รักชาติ","ไม่ได้ระบุ","อื่นๆ"], int]
    missing: dict[Literal["id","name","surname","category"], int]

class ViewStats(GroupStats):
    filtered: bool

class Observations(Strict):
    substitutes: int = Field(ge=0)
    missings: int = Field(ge=0)
    withoutImage: int = Field(ge=0)
    multiCategories: int = Field(ge=0)

class Audit(Strict):
    teams: Coverage
    sequences: Coverage
    duplicate_sequence_count: int = Field(ge=0)
    duplicate_sequence_examples: list[int] = Field(max_length=30)
    active_invalid_ids: int = Field(ge=0)
    active_incomplete: int = Field(ge=0)
    active_without_sequence: int = Field(ge=0)

class Snapshot(Strict):
    scope: Literal["selected_file","all_files"]
    mode: Literal["review","sequence"]
    file_count: int = Field(ge=1)
    files: list[FileStats] = Field(min_length=1,max_length=100)
    truncated: bool = False
    groups: dict[Literal["all","hidden","duplicate","incomplete","active"], GroupStats] = Field(default_factory=dict)
    view: ViewStats | None = None
    observations: Observations | None = None
    audit: list[Audit] | None = Field(default=None,max_length=100)
    features: list[FeatureRow] | None = Field(default=None,max_length=10000)
    view_features: list[FeatureRow] | None = Field(default=None,max_length=10000)

class Message(Strict):
    role: Literal["user","assistant"]
    content: str = Field(min_length=1,max_length=4000)

class ChatRequest(Strict):
    message: str = Field(min_length=1,max_length=4000)
    snapshot: Snapshot | None = None
    history: list[Message] = Field(default_factory=list,max_length=8)
    allow_provider_fallback: bool = False

@app.get("/api/health")
async def health():
    return {"ok":True,"mode":"agent" if available_providers() else "local","providers":available_providers(),"runtime_ready":any(x["available"] for x in certification_status().values())}

@app.post("/api/chat")
async def chat(payload: ChatRequest, request: Request):
    validate_api_request(request)
    data = payload.snapshot.model_dump() if payload.snapshot else None
    # Avoid spending Gemini quota on data requests without an opened room/file.
    if data is None and needs_room_data(payload.message):
        return {"answer": "ยังไม่ได้เลือกห้องหรือไฟล์ข้อมูลครับ กรุณาเปิดห้อง เลือกไฟล์ที่ต้องการ แล้วส่งคำถามอีกครั้ง",
                "tools": [], "mode": "local", "needs_context": True}
    history=[m.model_dump() for m in payload.history]
    reason=hidden_reason_intent(payload.message,history)
    scope="view" if any(x in payload.message for x in ("ตารางนี้","ที่แสดง","ที่กรอง","ตอนนี้")) else "all"
    if not (configured() or chat_configured(payload.allow_provider_fallback)):
        if reason:return {"answer":hidden_answer(data,scope),"tools":["investigate_hidden_rows"],"mode":"local"}
        return local_answer(payload.message,data)
    try:
        async with asyncio.timeout(15 if reason and not payload.allow_provider_fallback else 45):
            if payload.allow_provider_fallback:
                return await run_agent(payload.message,data,history,allow_external=True)
            return await run_agent(payload.message,data,history)
    except Exception as exc:
        status=getattr(exc,"status_code",None)
        logger.warning("Agent request failed (%s; HTTP %s)",type(exc).__name__,status)
        if isinstance(exc,GatewayUnavailable):
            raise HTTPException(exc.status_code,"ผู้ให้บริการ AI ที่อนุญาตยังไม่พร้อมใช้งาน กรุณาลองใหม่") from exc
        if payload.allow_provider_fallback and any(p!="gemini" for p in available_providers()):
            # Avoid mislabeling an error from an alternative provider as Gemini.
            raise HTTPException(429 if status==429 else 503,"AI ไม่สามารถประมวลผลผ่านผู้ให้บริการที่ตั้งไว้ได้") from exc
        if status == 429:
            diagnostics = gemini_quota_diagnostics(exc)
            if diagnostics:
                logger.warning("Gemini quota metadata (no personal data): %s", diagnostics)
            else:
                logger.warning("Gemini 429 did not include quota metadata; check AI Studio Rate Limits for the actual project/model.")
            # Surface the real upstream failure; never replace a requested AI
            # answer with calculations that did not use the model.
            raise HTTPException(
                429, "Gemini API ปฏิเสธคำขอ (429 RESOURCE_EXHAUSTED): ต้องตรวจโควตาของโปรเจกต์และโมเดลใน Google AI Studio",
            ) from exc
        if reason:
            return {"answer":hidden_answer(data,scope),"tools":["investigate_hidden_rows"],"mode":"local","fallback":True}
        transient=status in (429,500,502,503,504) or isinstance(exc,TimeoutError) or "Timeout" in type(exc).__name__
        if transient:
            fallback=reliable_local_fallback(payload.message,data)
            if fallback:
                return fallback
        if status==429:detail="Gemini จำกัดจำนวนคำขอหรือโควตา กรุณาลองใหม่ภายหลัง"
        elif status in (401,403):detail="Gemini ไม่อนุญาตให้ใช้ API Key หรือโมเดลนี้"
        elif status==404:detail="Gemini ไม่พบโมเดลที่กำหนด"
        elif status==400:detail="Gemini ปฏิเสธรูปแบบคำขอ (HTTP 400)"
        elif isinstance(exc,TimeoutError) or "Timeout" in type(exc).__name__:detail="Gemini ตอบกลับช้าเกินกำหนด"
        elif status and status>=500:detail="Gemini ขัดข้องชั่วคราว"
        else:detail="Agent ประมวลผลไม่สำเร็จ ("+type(exc).__name__+")"
        raise HTTPException(503,detail)

@app.post("/api/raw-synthesis")
async def raw_synthesis(payload: SynthesisRequest, request: Request):
    """Explicitly approved post-processing of *summaries only*, never source rows."""
    validate_api_request(request)
    if not configured():
        return {"mode": "skipped", "answer": "", "refs": [],
                "reason": "Gemini ไม่พร้อมใช้งาน จึงแสดงเฉพาะผลรายชุด"}
    try:
        async with asyncio.timeout(37):
            return await synthesize_raw(payload)
    except Exception as exc:
        logger.warning("Synthesis unavailable (%s; HTTP %s)",
                       type(exc).__name__, getattr(exc, "status_code", None))
        return {"mode": "skipped", "answer": "", "refs": [],
                "reason": "สรุปผลข้ามชุดไม่สำเร็จ แต่ผลตรวจรายชุดยังอยู่ครบ"}


@app.post("/api/raw-analysis")
async def raw_analysis(payload: RawRequest, request: Request):
    validate_api_request(request)
    if payload.local_only:
        return check_raw_locally(payload,"Gemini ไม่พร้อมใช้งานจากชุดก่อนหน้า")
    if not configured():
        return check_raw_locally(payload,"ยังไม่ได้ตั้ง API Key สำหรับวิเคราะห์ต้นฉบับ")
    try:
        async with asyncio.timeout(42):
            return await analyze_raw(payload)
    except Exception as exc:
        status=getattr(exc,"status_code",None)
        logger.warning("Raw analysis failed (%s; HTTP %s)",type(exc).__name__,status)
        if status==429:
            # The AI model router has already tried each available Free Tier
            # model. Do not report a local structural check as AI analysis.
            raise HTTPException(
                429, "Gemini ทุกโมเดลที่กำหนดติดข้อจำกัดโควตา กรุณาลองใหม่เมื่อโควตาฟื้น",
            ) from exc
        elif status in (401,403):
            detail="Gemini ไม่อนุญาต API Key นี้ กรุณาตรวจสอบสิทธิ์การใช้งาน"
        elif status==404:
            detail="ไม่พบโมเดล Gemini ที่ตั้งไว้ กรุณาตรวจสอบ WU_AI_MODEL"
        elif status==400:
            detail="Gemini ปฏิเสธรูปแบบคำขอ กรุณาตรวจสอบรุ่นโมเดลหรือข้อมูลที่ส่ง"
        elif status and status>=500:
            detail="บริการ Gemini ขัดข้องชั่วคราว กรุณาลองวิเคราะห์ต่อ"
        elif isinstance(exc,TimeoutError) or "Timeout" in type(exc).__name__:
            detail="Gemini วิเคราะห์เกินเวลาที่กำหนด กรุณาลองวิเคราะห์ต่อ"
        elif isinstance(exc,ValueError) and str(exc)=="empty model response":
            detail="Gemini ไม่ส่งคำตอบกลับมา กรุณาลองวิเคราะห์ต่อ"
        else:
            detail="ระบบวิเคราะห์ต้นฉบับขัดข้อง ("+type(exc).__name__+") กรุณาลองวิเคราะห์ต่อ"
        # Preserve an honest, read-only structural result if Gemini is unavailable.
        # Internal code errors still surface as failures rather than being masked.
        if status is not None or isinstance(exc,TimeoutError) or "Timeout" in type(exc).__name__ or (isinstance(exc,ValueError) and str(exc)=="empty model response"):
            return check_raw_locally(payload,detail)
        raise HTTPException(503,detail) from exc

# Serve only explicitly public assets; no .env, source tree or Git files.
@app.get("/")
@app.get("/index.html")
def index():
    return FileResponse(ROOT / "index.html")

@app.get("/supabase/config.js")
def config():
    return FileResponse(ROOT / "supabase/config.js",media_type="application/javascript")

@app.get("/supabase/legacy-adapter.js")
def adapter():
    return FileResponse(ROOT / "supabase/legacy-adapter.js",media_type="application/javascript")

app.mount("/asset",StaticFiles(directory=ROOT/"asset"),name="asset")
app.mount("/ai",StaticFiles(directory=ROOT/"ai"),name="ai")
