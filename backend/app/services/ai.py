"""Unified AI layer over OpenAI with graceful offline degradation.

If OPENAI_API_KEY is absent or the API fails, every function falls back to a
deterministic rule-based implementation so the platform never breaks.
"""
import logging
from typing import AsyncIterator

from app.core.config import settings

logger = logging.getLogger(__name__)

try:
    from langchain_openai import ChatOpenAI

    def get_chat_model(temperature: float = 0.3, streaming: bool = False):
        if not settings.OPENAI_API_KEY:
            return None
        return ChatOpenAI(
            api_key=settings.OPENAI_API_KEY,
            model=settings.OPENAI_MODEL,
            temperature=temperature,
            streaming=streaming,
        )
except ImportError:
    def get_chat_model(temperature: float = 0.3, streaming: bool = False):
        return None


def ai_enabled() -> bool:
    return bool(settings.OPENAI_API_KEY)


async def stream_llm(system_prompt: str, messages: list[dict]) -> AsyncIterator[str]:
    """Yield response chunks. Falls back to a single deterministic chunk."""
    model = get_chat_model(temperature=0.4, streaming=True)
    if model is None:
        yield fallback_answer(messages)
        return
    try:
        lc_messages = [{"role": "system", "content": system_prompt}] + messages
        async for chunk in model.astream(lc_messages):
            if chunk.content:
                yield str(chunk.content)
    except Exception as e:
        logger.error("LLM stream failed, using fallback: %s", e)
        yield fallback_answer(messages)


async def complete_llm(system_prompt: str, user_prompt: str) -> str:
    """One-shot completion with offline fallback returning None to signal callers
    to use their rule-based path."""
    model = get_chat_model(temperature=0.2)
    if model is None:
        return ""
    try:
        resp = await model.ainvoke(
            [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}]
        )
        return str(resp.content)
    except Exception as e:
        logger.error("LLM completion failed: %s", e)
        return ""


async def explain_image(system_prompt: str, image_b64: str, context: str) -> str:
    """Vision-language analysis of an uploaded medical image. Returns '' when AI
    unavailable - caller applies the extractive fallback."""
    model = get_chat_model(temperature=0.1)
    if model is None:
        return ""
    try:
        resp = await model.ainvoke(
            [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": context},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"},
                        },
                    ],
                },
            ]
        )
        return str(resp.content)
    except Exception as e:
        logger.error("Vision call failed: %s", e)
        return ""


def _detect_offline_intent(query: str) -> str:
    """Lightweight keyword + training_intents.json matching for offline fallback."""
    q = query.lower()
    if any(k in q for k in ("mri", "x-ray", "xray", "ct ", "blood", "glucose", "doctor", "medical", "pain", "health")):
        return "healthcare"
    if any(k in q for k in ("size", "jeans", "chest", "waist", "fit", "measure")):
        return "sizing"
    if any(k in q for k in ("budget", "price", "afford", "cost", "currency", "brand")):
        return "budget"
    if any(k in q for k in ("wear", "outfit", "style", "dress", "fashion", "shirt")):
        return "fashion_advice"
    try:
        from functools import lru_cache
        import json
        from pathlib import Path

        @lru_cache(maxsize=1)
        def _intents() -> list[dict]:
            p = Path(__file__).resolve().parents[2] / "data" / "training_intents.json"
            if not p.exists():
                return []
            with p.open("r", encoding="utf-8") as fh:
                data = json.load(fh)
                return data if isinstance(data, list) else []

        q_words = set(q.split())
        best_cat, best_hits = "general", 0
        for row in _intents()[:300]:
            u_words = set(str(row.get("utterance", "")).lower().split())
            hits = len(q_words & u_words)
            if hits > best_hits:
                best_hits = hits
                best_cat = str(row.get("category", "general"))
        if best_hits >= 2:
            return best_cat
    except Exception:
        pass
    return "general"


def fallback_answer(messages: list[dict]) -> str:
    """Deterministic assistant reply when AI is unavailable."""
    last_user = next(
        (m["content"] for m in reversed(messages) if m.get("role") == "user"),
        "",
    )
    sys_msg = next((m["content"] for m in messages if m.get("role") == "system"), "")
    intent = _detect_offline_intent(last_user)
    context_lines = [
        ln.strip() for ln in sys_msg.splitlines()
        if ln.startswith(("CLONE MEASUREMENTS", "FASHION PROFILE", "MEDICAL RECORD"))
    ]
    summary_hint = f" Stored context on file: {'; '.join(context_lines[:2])}." if context_lines else ""

    if intent == "healthcare":
        return (
            "I'm running in offline mode (no OPENAI_API_KEY configured), so I can't run live LLM "
            f"synthesis for \"{last_user[:100]}\".{summary_hint} Check the Health tab for extracted "
            "lab flags and always review findings with a licensed clinician."
        )
    if intent in ("sizing", "fashion_advice", "budget"):
        return (
            "I'm running in offline mode (no OPENAI_API_KEY configured), so here is a deterministic "
            f"pointer for \"{last_user[:100]}\":{summary_hint} Open Fashion AI to run exact "
            "size predictions, multi-currency brand comparisons, affordability scoring, and 3D Virtual Try-On."
        )
    return (
        "I'm running in offline mode right now (no AI provider configured), so I can't "
        f"fully analyze \"{last_user[:120]}\".{summary_hint} Your data is safely stored and I can still "
        "help with size recommendations, measurement history and record lookups via the "
        "dashboard. Ask your administrator to set OPENAI_API_KEY for full intelligence."
    )
