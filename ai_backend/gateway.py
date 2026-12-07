"""Opt-in, bounded provider routing for regular chat only. Raw analysis stays on Gemini."""
from __future__ import annotations
import asyncio
from dataclasses import dataclass, field
import os
import re
import time
import threading
import logging
from .model_failover import model_chain, _retry_after, _remaining, _remember_quota, AllModelsRateLimited

log = logging.getLogger(__name__)
_lock = threading.Lock()
_cooldowns = {}
_last_success = {}
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"

@dataclass(frozen=True)
class Target:
    provider: str
    model: str
    base_url: str
    api_key: str = field(repr=False)

def _env(key):
    return os.getenv(key, "").strip()

def external_targets():
    """Only explicitly opted-in accounts with configured models are eligible.
    Plan limits must be enforced by the provider account; this is not a billing API.
    """
    if _env("WU_AI_FREE_PROVIDER_OPT_IN") != "1":
        return []
    candidates = {}
    groq, model = _env("GROQ_API_KEY"), _env("WU_AI_GROQ_MODEL")
    if groq and model:
        candidates["groq"] = Target("groq", model, "https://api.groq.com/openai/v1", groq)
    router, model = _env("OPENROUTER_API_KEY"), _env("WU_AI_OPENROUTER_MODEL")
    if router and (model.endswith(":free") or model == "openrouter/free"):
        candidates["openrouter"] = Target("openrouter", model, "https://openrouter.ai/api/v1", router)
    cf, account, model = _env("CLOUDFLARE_AI_TOKEN"), _env("CLOUDFLARE_ACCOUNT_ID"), _env("WU_AI_CLOUDFLARE_MODEL")
    if cf and re.fullmatch(r"[a-fA-F0-9]{32}", account) and model.startswith("@cf/"):
        candidates["cloudflare"] = Target("cloudflare", model, f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1", cf)
    order = _env("WU_AI_PROVIDER_ORDER") or "groq,openrouter,cloudflare"
    return [candidates[p] for p in dict.fromkeys(x.strip() for x in order.split(",")) if p in candidates]

def available_providers():
    return (["gemini"] if _env("GEMINI_API_KEY") else []) + [x.provider for x in external_targets()]

def chat_configured(allow_external=False):
    return bool(_env("GEMINI_API_KEY") or (allow_external and external_targets()))

def safe_error_reason(exc):
    """Classify known provider errors without logging any raw response text."""
    if type(exc).__name__=="ProtocolError":return "invalid_tool_plan_or_response"
    body=getattr(exc,"body",None)
    # Inspect locally; return only fixed, non-sensitive labels.
    raw=str(body or "").lower()
    for needles,label in [
        (("api_key_invalid","invalid api key","invalid auth key","incorrect api key","invalid_api_key"),"invalid_key"),
        (("api_key_service_blocked","access_token_type_unsupported","permission_denied"),"key_permission"),
        (("model_not_found","model_decommissioned","model is not supported"),"model_unavailable"),
        (("max_tokens","max_completion_tokens","maxoutputtokens"),"token_parameter"),
        (("reasoning_effort","thinking_level"),"reasoning_parameter"),
        (("invalid json payload","invalid argument","invalid_request_error"),"invalid_request"),
        (("insufficient credit","insufficient_quota","credit limit"),"credit_or_quota"),
    ]:
        if any(x in raw for x in needles):return label
    return "unclassified"

def _retryable(exc):
    # Only provider/API errors, never arbitrary local validation errors.
    if type(exc).__name__ in ("BadRequestError", "NotFoundError") and getattr(exc,"status_code",None) in (400,404):
        return True
    return getattr(exc, "status_code", None) in (408, 429, 500, 502, 503, 504) or isinstance(exc, TimeoutError) or type(exc).__name__ in ("APITimeoutError", "APIConnectionError", "AllModelsRateLimited")

class GatewayUnavailable(Exception):
    status_code = 503
    def __init__(self, attempted, last=None):
        super().__init__("Configured providers unavailable")
        self.attempted = tuple(attempted)
        if getattr(last, "status_code", None) == 429:
            self.status_code = 429

async def route_chat(primary, invoke, *, allow_external=False):
    """Invoke fresh, request-scoped agent per attempt. No concurrent races or raw payloads."""
    attempted = []
    last = None
    external = external_targets() if allow_external else []
    gemini_key = _env("GEMINI_API_KEY")
    deadline = time.monotonic() + (50 if external else 40)
    if gemini_key:
        attempted.append("gemini")
        chain = model_chain(primary)
        gemini_deadline = min(deadline, time.monotonic() + (24 if external else 40))
        for model in chain:
            key = ("gemini", model)
            with _lock:
                cooling = _cooldowns.get(key, 0) > time.monotonic()
            if cooling or _remaining(model):
                continue
            remaining = gemini_deadline - time.monotonic()
            if remaining <= 0:
                break
            try:
                async with asyncio.timeout(min(24, remaining)):
                    result = await invoke(Target("gemini",model,GEMINI_URL,gemini_key))
                return result,"gemini",model,model!=primary
            except Exception as exc:
                if not _retryable(exc):
                    raise
                last = exc
                status = getattr(exc,"status_code",None)
                if status == 429:
                    _remember_quota(model,exc)
                else:
                    delay = 300 if status in (400,401,402,403,404) else 90
                    with _lock:
                        _cooldowns[key] = time.monotonic() + delay
                    log.warning("Gemini model %s unavailable (%s; reason=%s); trying alternative",model,(type(exc).__name__ if type(exc).__name__=="ProtocolError" else status or type(exc).__name__),safe_error_reason(exc))
        if last is None:
            last = AllModelsRateLimited("All configured Gemini models cooling down")
        if not external:
            raise last
    with _lock:
        preferred=_last_success.get("external")
    if preferred:
        external.sort(key=lambda t: (t.provider,t.model)!=preferred)
    for target in external:
        key = (target.provider, target.model)
        with _lock:
            cooling = _cooldowns.get(key, 0) > time.monotonic()
        if cooling:
            continue
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        attempted.append(target.provider)
        try:
            async with asyncio.timeout(min(32, remaining)):
                result = await invoke(target)
            with _lock:
                _last_success["external"]=(target.provider,target.model)
            return result, target.provider, target.model, bool(gemini_key or len(attempted)>1)
        except Exception as exc:
            last = exc
            # Never silently retry arbitrary application errors or bad tool input.
            if not _retryable(exc):
                raise
            delay = _retry_after(exc) if getattr(exc, "status_code", None)==429 else 300 if getattr(exc,"status_code",None) in (400,401,402,403,404) else 60
            with _lock:
                _cooldowns[key] = time.monotonic() + delay
            log.warning("Provider %s unavailable (%s; HTTP %s; reason=%s); cooldown %ss", target.provider, type(exc).__name__, getattr(exc,"status_code",None), safe_error_reason(exc), delay)
    raise GatewayUnavailable(attempted,last)

def reset_cooldowns():
    with _lock:
        _cooldowns.clear()
        _last_success.clear()
