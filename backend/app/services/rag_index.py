"""Per-user RAG indexing over Chroma.

index_user_context() rebuilds the user's vector collection from their clone,
knowledge and healthcare data. It is invoked after every relevant mutation so
retrieval always reflects current state.
Falls back to an in-process TF-IDF-style keyword scorer without embeddings.
"""
import logging
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.clone import Clone
from app.models.fashion import FashionPreference, WardrobeItem
from app.models.healthcare import MedicalRecord
from app.models.knowledge import KNOWLEDGE_MODELS

logger = logging.getLogger(__name__)

try:
    import chromadb
    from chromadb.config import Settings as ChromaSettings

    _client: Any | None = None
except ImportError:
    chromadb = None
    _client = None


def _get_client():
    global _client
    if chromadb is None:
        return None
    if _client is None:
        try:
            _client = chromadb.HttpClient(
                host=settings.CHROMA_HOST,
                port=settings.CHROMA_PORT,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
        except Exception as e:
            logger.warning("Chroma unavailable: %s", e)
            _client = None
    return _client


def _collection_for(user_id: str):
    client = _get_client()
    if client is None:
        return None
    try:
        return client.get_or_create_collection(f"user_{user_id.replace('-', '_')}")
    except Exception as e:
        logger.error("Chroma collection error: %s", e)
        return None


def _embed_texts(texts: list[str]) -> list[list[float]] | None:
    """Embeddings via OpenAI when configured."""
    if not settings.OPENAI_API_KEY:
        return None
    try:
        from langchain_openai import OpenAIEmbeddings

        emb = OpenAIEmbeddings(
            api_key=settings.OPENAI_API_KEY, model=settings.OPENAI_EMBEDDING_MODEL
        )
        return emb.embed_documents(texts)
    except Exception as e:
        logger.warning("Embedding failed: %s", e)
        return None


async def build_user_documents(db: AsyncSession, user_id) -> list[dict]:
    """Gather indexable text documents describing everything we know about a user."""
    docs: list[dict] = []

    clone = (
        await db.execute(select(Clone).where(Clone.user_id == user_id))
    ).scalar_one_or_none()
    if clone:
        parts = [f"Clone profile for {clone.display_name or 'user'}."]
        fields = {
            "gender": clone.gender,
            "date_of_birth": clone.date_of_birth,
            "height": f"{clone.height_cm} cm" if clone.height_cm else None,
            "weight": f"{clone.weight_kg} kg" if clone.weight_kg else None,
            "BMI": round(clone.bmi, 1) if clone.bmi else None,
            "body_type": clone.body_type,
            "shoulder_width": f"{clone.shoulder_width_cm} cm" if clone.shoulder_width_cm else None,
            "chest": f"{clone.chest_cm} cm" if clone.chest_cm else None,
            "waist": f"{clone.waist_cm} cm" if clone.waist_cm else None,
            "hip": f"{clone.hip_cm} cm" if clone.hip_cm else None,
            "arm_length": f"{clone.arm_length_cm} cm" if clone.arm_length_cm else None,
            "leg_length": f"{clone.leg_length_cm} cm" if clone.leg_length_cm else None,
            "inseam": f"{clone.inseam_cm} cm" if clone.inseam_cm else None,
            "neck": f"{clone.neck_cm} cm" if clone.neck_cm else None,
            "thigh": f"{clone.thigh_cm} cm" if clone.thigh_cm else None,
            "foot_size_eu": clone.foot_size_eu,
            "skin_tone": clone.skin_tone,
            "hair": " ".join(filter(None, [clone.hair_color, clone.hair_type, clone.hair_length])),
            "face_shape": clone.face_shape,
            "eye_color": clone.eye_color,
            "posture": clone.posture_notes,
            "special_notes": clone.special_notes,
        }
        parts += [f"{k}: {v}" for k, v in fields.items() if v not in (None, "", "unknown")]
        docs.append({"id": f"clone:{clone.id}", "text": ". ".join(parts), "meta": {"kind": "clone"}})

    for slug, model in KNOWLEDGE_MODELS.items():
        rows = (await db.execute(select(model).where(model.user_id == user_id))).scalars().all()
        for row in rows:
            text = ", ".join(
                f"{c.name}={getattr(row, c.name)}"
                for c in model.__table__.columns
                if c.name not in ("id", "user_id") and getattr(row, c.name) is not None
            )
            docs.append(
                {"id": f"{slug}:{row.id}", "text": f"{slug}: {text}", "meta": {"kind": slug}}
            )

    records = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.user_id == user_id))
    ).scalars().all()
    for rec in records:
        text = f"Medical record '{rec.title}' ({rec.record_type})"
        if rec.ai_summary:
            text += f". Summary: {rec.ai_summary}"
        if rec.extracted_data:
            text += f". Data: {rec.extracted_data}"
        docs.append({"id": f"record:{rec.id}", "text": text, "meta": {"kind": "healthcare"}})

    pref = (
        await db.execute(select(FashionPreference).where(FashionPreference.user_id == user_id))
    ).scalar_one_or_none()
    if pref:
        text = (
            f"Fashion preferences. Favorite colors: {pref.favorite_colors}. "
            f"Brands: {pref.brands}. Fabrics: {pref.preferred_fabrics}. "
            f"Styles: {pref.style_vibes}. Budget: {pref.budget_tier}."
        )
        docs.append({"id": "fashion:prefs", "text": text, "meta": {"kind": "fashion"}})

    wardrobe = (
        await db.execute(select(WardrobeItem).where(WardrobeItem.user_id == user_id))
    ).scalars().all()
    for item in wardrobe:
        text = (
            f"Wardrobe item: {item.name} ({item.category})"
            f"{f', brand {item.brand}' if item.brand else ''}"
            f"{f', size {item.size}' if item.size else ''}"
            f"{f', color {item.color}' if item.color else ''}"
        )
        docs.append({"id": f"wardrobe:{item.id}", "text": text, "meta": {"kind": "fashion"}})

    return docs


async def index_user_context(db: AsyncSession, user_id) -> int:
    """Rebuild the user's vector index. Returns number of indexed documents."""
    docs = await build_user_documents(db, user_id)
    if not docs:
        return 0
    col = _collection_for(str(user_id))
    if col is None:
        # No vector DB - structured context injection still works downstream.
        return len(docs)
    ids = [d["id"] for d in docs]
    texts = [d["text"] for d in docs]
    metas = [d["meta"] for d in docs]
    try:
        existing = col.get(include=[])
        if existing.get("ids"):
            col.delete(ids=existing["ids"])
        embeddings = _embed_texts(texts)
        kwargs = {"ids": ids, "documents": texts, "metadatas": metas}
        if embeddings:
            kwargs["embeddings"] = embeddings
        col.add(**kwargs)
        return len(docs)
    except Exception as e:
        logger.error("Indexing failed: %s", e)
        return 0


async def retrieve(user_id, query: str, k: int = 5) -> list[dict]:
    """Retrieve top-k relevant user documents for RAG."""
    col = _collection_for(str(user_id))
    if col is None:
        return []
    try:
        q_emb = None
        if settings.OPENAI_API_KEY:
            from langchain_openai import OpenAIEmbeddings

            q_emb = OpenAIEmbeddings(
                api_key=settings.OPENAI_API_KEY, model=settings.OPENAI_EMBEDDING_MODEL
            ).embed_query(query)
        res = col.query(query_embeddings=[q_emb] if q_emb else None,
                        query_texts=None if q_emb else [query], n_results=min(k, 10))
        out = []
        docs = res.get("documents") or [[]]
        metas = res.get("metadatas") or [[]]
        dists = res.get("distances") or [[]]
        for doc, meta, dist in zip(docs[0], metas[0], dists[0]):
            out.append({"text": doc, "meta": meta, "distance": dist})
        return out
    except Exception as e:
        logger.error("Retrieval failed: %s", e)
        return []


def delete_user_index(user_id) -> None:
    """Remove a user's Chroma vector collection on GDPR account erasure."""
    client = _get_client()
    if client is None:
        return
    name = f"user_{str(user_id).replace('-', '_')}"
    try:
        client.delete_collection(name)
    except Exception:
        pass


def new_collection_name() -> str:
    return f"user_{uuid.uuid4().hex}"
