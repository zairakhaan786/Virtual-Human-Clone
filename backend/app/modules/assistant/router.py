"""AI assistant: RAG over user's indexed data + structured context injection,
SSE streaming, persisted conversations."""
import json
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db, get_session_factory
from app.models.clone import Clone
from app.models.fashion import FashionPreference, WardrobeItem
from app.models.healthcare import MedicalRecord
from app.models.knowledge import KNOWLEDGE_MODELS
from app.models.timeline import ChatMessage, Conversation
from app.models.user import User
from app.services.ai import ai_enabled, fallback_answer, stream_llm
from app.services.rag_index import retrieve

router = APIRouter(prefix="/assistant", tags=["assistant"])

SUGGESTED_PROMPTS = [
    "What jeans size should I buy?",
    "Explain my latest MRI in simple terms.",
    "Compare my last two blood reports.",
    "Has my weight changed recently?",
    "What should I wear today?",
    "Summarize my health trends this month.",
]


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: uuid.UUID | None = None


def _structured_context(clone: Clone | None,
                        knowledge_rows: dict[str, list],
                        records: list[MedicalRecord],
                        prefs: FashionPreference | None = None,
                        wardrobe: list[WardrobeItem] | None = None) -> str:
    lines = []
    if clone:
        m = {
            "height": clone.height_cm, "weight": clone.weight_kg, "BMI": clone.bmi,
            "body_type": clone.body_type, "chest": clone.chest_cm,
            "waist": clone.waist_cm, "hip": clone.hip_cm,
            "shoulder": clone.shoulder_width_cm, "inseam": clone.inseam_cm,
            "foot_size_eu": clone.foot_size_eu, "skin_tone": clone.skin_tone,
        }
        facts = [f"{k}: {v}" for k, v in m.items() if v not in (None, "", "unknown")]
        if facts:
            lines.append("CLONE MEASUREMENTS - " + ", ".join(facts))
    if prefs:
        pref_parts = [
            f"budget_tier={prefs.budget_tier}" if prefs.budget_tier else None,
            f"favorite_colors={prefs.favorite_colors}" if prefs.favorite_colors else None,
            f"brands={prefs.brands}" if prefs.brands else None,
            f"style_vibes={prefs.style_vibes}" if prefs.style_vibes else None,
        ]
        pref_parts = [p for p in pref_parts if p]
        if pref_parts:
            lines.append("FASHION PROFILE - " + ", ".join(pref_parts))
    if wardrobe:
        items_str = ", ".join(
            f"{w.name} ({w.category}{f', {w.brand}' if w.brand else ''}{f', size {w.size}' if w.size else ''})"
            for w in wardrobe[:12]
        )
        lines.append(f"WARDROBE ITEMS ({len(wardrobe)}) - {items_str}")
    for slug, rows in knowledge_rows.items():
        for row in rows[:20]:
            summary = ", ".join(
                f"{c.name}={getattr(row, c.name)}"
                for c in row.__table__.columns
                if c.name not in ("id", "user_id", "created_at", "notes")
                and getattr(row, c.name) not in (None, "")
            )
            lines.append(f"{slug.upper()} - {summary}")
    for rec in records[:5]:
        if rec.ai_summary:
            lines.append(f"MEDICAL RECORD '{rec.title}' ({rec.record_type}): "
                         f"{rec.ai_summary[:400]}")
    return "\n".join(lines)


async def _load_context(db: AsyncSession, user_id) -> tuple[str, Clone | None]:
    clone = (await db.execute(select(Clone).where(Clone.user_id == user_id))
             ).scalar_one_or_none()
    prefs = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user_id)
    )).scalar_one_or_none()
    wardrobe = list((await db.execute(
        select(WardrobeItem).where(WardrobeItem.user_id == user_id)
        .order_by(desc(WardrobeItem.created_at)).limit(12)
    )).scalars())
    knowledge_rows = {}
    for slug, model in KNOWLEDGE_MODELS.items():
        rows = (await db.execute(
            select(model).where(model.user_id == user_id)
            .order_by(desc(model.created_at)).limit(20)
        )).scalars().all()
        if rows:
            knowledge_rows[slug] = list(rows)
    records = list((await db.execute(
        select(MedicalRecord).where(MedicalRecord.user_id == user_id)
        .order_by(desc(MedicalRecord.created_at)).limit(5)
    )).scalars())
    return _structured_context(clone, knowledge_rows, records, prefs, wardrobe), clone


SYSTEM_PROMPT = """You are the Virtual Human Clone Assistant - a personal AI that knows \
the user's body measurements, health data and style preferences. Answer using THEIR \
actual stored data below. Be concise, warm and specific. Use their real numbers when \
relevant. For medical topics, always add a short note recommending a doctor. \
Never invent data that is not present; say what's missing instead.

USER DATA:
{context}

RETRIEVED CONTEXT:
{retrieved}"""


@router.post("/chat")
async def chat(payload: ChatRequest, user: User = Depends(get_current_user),
               db: AsyncSession = Depends(get_db),
               session_factory=Depends(get_session_factory)):
    started = time.time()
    context, _clone = await _load_context(db, user.id)

    # conversation persistence
    if payload.conversation_id:
        conv = (await db.execute(
            select(Conversation).where(Conversation.id == payload.conversation_id,
                                       Conversation.user_id == user.id)
        )).scalar_one_or_none()
        if not conv:
            raise HTTPException(404, "Conversation not found")
    else:
        conv = Conversation(user_id=user.id,
                            title=payload.message[:60])
        db.add(conv)
        await db.flush()

    history = list((await db.execute(
        select(ChatMessage).where(ChatMessage.conversation_id == conv.id)
        .order_by(ChatMessage.created_at.asc()).limit(40)
    )).scalars())

    retrieved_docs = await retrieve(user.id, payload.message, k=4)
    retrieved_text = "\n".join(d["text"][:300] for d in retrieved_docs) or "(none)"
    sources = [{"kind": d["meta"].get("kind"), "excerpt": d["text"][:120]}
               for d in retrieved_docs]

    messages = (
        [{"role": "system", "content":
          SYSTEM_PROMPT.format(context=context or "(no data yet)", retrieved=retrieved_text)}]
        + [{"role": m.role, "content": m.content} for m in history]
        + [{"role": "user", "content": payload.message}]
    )

    # persist the user message BEFORE streaming (request session is alive here)
    db.add(ChatMessage(conversation_id=conv.id, role="user", content=payload.message))
    conv_id, conv_title = conv.id, conv.title
    await db.commit()

    async def generate():
        full_reply_parts = []
        try:
            async for chunk in stream_llm("", messages):
                full_reply_parts.append(chunk)
                yield f"data: {json.dumps({'delta': chunk})}\n\n"
        except Exception as e:
            error_msg = f"stream interrupted: {e}"
            yield f"data: {json.dumps({'error': error_msg})}\n\n"
        full_reply = "".join(full_reply_parts) or fallback_answer(messages)
        latency_ms = (time.time() - started) * 1000
        # the request-scoped session is closed by now - use a fresh one
        try:
            async with session_factory() as s:
                s.add(ChatMessage(conversation_id=conv_id, role="assistant",
                                  content=full_reply, sources=sources,
                                  latency_ms=latency_ms))
                if conv_title == "New conversation":
                    existing = await s.get(Conversation, conv_id)
                    if existing:
                        existing.title = full_reply[:60]
                await s.commit()
        except Exception as e:
            import logging

            logging.getLogger(__name__).warning("Failed to persist reply: %s", e)
        yield ("data: " + json.dumps({
            "done": True,
            "conversation_id": str(conv_id),
            "sources": sources,
            "latency_ms": round(latency_ms),
            "ai_enabled": ai_enabled(),
        }) + "\n\n")

    return StreamingResponse(generate(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache",
                                      "X-Accel-Buffering": "no"})


@router.get("/conversations")
async def list_conversations(user: User = Depends(get_current_user),
                             db: AsyncSession = Depends(get_db)):
    convs = (await db.execute(
        select(Conversation).where(Conversation.user_id == user.id)
        .order_by(desc(Conversation.updated_at)).limit(50)
    )).scalars().all()
    return [{"id": str(c.id), "title": c.title, "updated_at": str(c.updated_at)}
            for c in convs]


@router.get("/conversations/{conversation_id}/messages")
async def get_messages(conversation_id: uuid.UUID,
                       user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    conv = (await db.execute(
        select(Conversation).where(Conversation.id == conversation_id,
                                   Conversation.user_id == user.id)
    )).scalar_one_or_none()
    if not conv:
        raise HTTPException(404, "Conversation not found")
    msgs = (await db.execute(
        select(ChatMessage).where(ChatMessage.conversation_id == conv.id)
        .order_by(ChatMessage.created_at.asc())
    )).scalars().all()
    return [{"role": m.role, "content": m.content, "sources": m.sources,
             "created_at": str(m.created_at)} for m in msgs]


@router.get("/prompts")
async def prompts():
    return {"prompts": SUGGESTED_PROMPTS}
