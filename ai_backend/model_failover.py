"""Bounded Gemini model failover, only when the API reports quota exhaustion (429).

No database access or paid-provider fallback. Model names are configurable.
"""
from __future__ import annotations

import asyncio
import logging
import math
import os
import re
import threading
import time

log = logging.getLogger(__name__)
DEFAULT_BACKUP_MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite")
_cooldowns: dict[str, float] = {}
_lock = threading.Lock()


class AllModelsRateLimited(Exception):
    """All configured models are temporarily unavailable due to API quota."""
    status_code = 429


def is_quota_error(error: Exception) -> bool:
    return getattr(error, "status_code", None) == 429


def model_chain(primary: str, *, env_var: str = "WU_AI_FALLBACK_MODELS") -> list[str]:
    """Keep the primary unchanged; allow at most two unique backup models."""
    configured = os.getenv(env_var)
    alternatives = (configured.split(",") if configured is not None
                    else DEFAULT_BACKUP_MODELS)
    names: list[str] = []
    for raw in (primary, *alternatives):
        model = raw.strip()
        if model and model not in names and len(model) < 100:
            names.append(model)
        if len(names) == 3:
            break
    return names


def _retry_after(error: Exception) -> int:
    """A 429 may represent TPM, RPM, or RPD. Suppress repeated futile calls."""
    seconds = 90
    response = getattr(error, "response", None)
    headers = getattr(response, "headers", None)
    if headers is not None:
        value = headers.get("retry-after")
        if value is not None:
            try:
                seconds = float(value)
            except (TypeError, ValueError, OverflowError):
                pass
    payload = getattr(error, "body", None)
    if not isinstance(payload, dict) and response is not None:
        try:
            payload = response.json()
        except (ValueError, TypeError, AttributeError):
            payload = None
    if isinstance(payload, dict):
        err = payload.get("error", payload)
        if isinstance(err, dict):
            details = err.get("details", [])
            for detail in details if isinstance(details, list) else []:
                if not isinstance(detail, dict):
                    continue
                delay = detail.get("retryDelay")
                if isinstance(delay, str) and re.fullmatch(r"\d+(?:\.\d+)?s", delay):
                    seconds = max(seconds, float(delay[:-1]))
                violations = detail.get("violations", [])
                for item in violations if isinstance(violations, list) else []:
                    if isinstance(item, dict):
                        quota_id = str(item.get("quotaId", "")).lower()
                        if "perday" in quota_id or "per_day" in quota_id:
                            seconds = max(seconds, 600)
    if not math.isfinite(seconds):
        seconds = 90
    return min(900, max(30, int(seconds)))


def _remaining(model: str) -> int:
    with _lock:
        return max(0, int(_cooldowns.get(model, 0) - time.monotonic() + 0.999))


def _remember_quota(model: str, error: Exception) -> None:
    seconds = _retry_after(error)
    with _lock:
        _cooldowns[model] = max(_cooldowns.get(model, 0), time.monotonic() + seconds)
    log.warning("Gemini quota HTTP 429 on model %s; trying fallback; cooldown %ss", model, seconds)


async def try_models(primary: str, invoke, *, env_var: str = "WU_AI_FALLBACK_MODELS"):
    """Call invoke(model) until success or a non-quota error.

    A quota-denied model is skipped for a bounded period. Never switch on
    HTTP 400/401/403/404/500/503 or arbitrary exceptions.
    Returns (result, model_used, used_backup).
    """
    chain = model_chain(primary, env_var=env_var)
    quota_error = None
    for model in chain:
        if _remaining(model):
            continue
        try:
            result = await invoke(model)
            return result, model, model != primary
        except Exception as exc:
            if not is_quota_error(exc):
                raise
            _remember_quota(model, exc)
            quota_error = exc
    if quota_error is not None:
        raise quota_error
    raise AllModelsRateLimited("All configured Gemini models are in quota cooldown")


def reset_quota_cooldowns():
    """Testing helper; does not affect actual Google project quotas."""
    with _lock:
        _cooldowns.clear()
