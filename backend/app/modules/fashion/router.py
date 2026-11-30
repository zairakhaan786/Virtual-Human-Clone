"""Fashion Intelligence: style profile, wardrobe, size & outfit recommendations."""
import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import get_db
from app.models.clone import Clone
from app.models.fashion import FashionPreference, WardrobeItem
from app.models.user import User
from app.modules.clone.service import recommend_sizes
from app.modules.fashion.intelligence import (
    build_retail_analytics,
    compare_brands,
    match_rules_for_profile,
    predict_affordability,
    simulate_virtual_try_on,
)
from app.services.ai import complete_llm
from app.services.currency import convert_amount, get_rates

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/fashion", tags=["fashion"])


# ---------------------------------------------------------------- schemas
class PreferenceIn(BaseModel):
    favorite_colors: list[str] | None = None
    disliked_colors: list[str] | None = None
    brands: list[str] | None = None
    preferred_fabrics: list[str] | None = None
    avoid_fabrics: list[str] | None = None
    style_vibes: list[str] | None = None
    budget_tier: str | None = Field(None, pattern="^(budget|mid|premium|luxury)$")
    occasions: list[str] | None = None
    notes: str | None = None


class WardrobeItemIn(BaseModel):
    name: str
    category: str
    brand: str | None = None
    size: str | None = None
    color: str | None = None
    fabric: str | None = None
    fit_rating: int | None = Field(None, ge=1, le=5)
    is_favorite: bool = False
    purchase_url: str | None = None


class OutfitRequest(BaseModel):
    occasion: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    currency: str = "INR"


class AffordabilityRequest(BaseModel):
    monthly_budget_inr: float = Field(gt=0)
    item_price_inr: float = Field(gt=0)
    purchases_per_year: int = Field(default=8, ge=1, le=200)
    avg_order_value_inr: float | None = Field(default=None, gt=0)
    currency: str = "INR"


class TryOnRequest(BaseModel):
    category: str = "tops"
    size: str = "M"
    fit_profile: str = Field(default="regular", pattern="^(slim|regular|relaxed)$")
    color: str = "violet"
    garment_chest_cm: float | None = Field(default=None, gt=40, lt=200)
    garment_waist_cm: float | None = Field(default=None, gt=40, lt=200)
    garment_hip_cm: float | None = Field(default=None, gt=40, lt=200)
    garment_shoulder_cm: float | None = Field(default=None, gt=25, lt=90)
    garment_inseam_cm: float | None = Field(default=None, gt=40, lt=120)


# --------------------------------------------------------------- helpers
async def _get_or_create_prefs(db: AsyncSession, user_id) -> FashionPreference:
    pref = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user_id)
    )).scalar_one_or_none()
    if not pref:
        pref = FashionPreference(user_id=user_id)
        db.add(pref)
        await db.flush()
    return pref


SEASONAL_HINTS = {
    12: "winter", 1: "winter", 2: "winter",
    3: "spring", 4: "spring", 5: "spring",
    6: "summer", 7: "summer", 8: "summer",
    9: "autumn", 10: "autumn", 11: "autumn",
}


async def get_weather(lat: float, lon: float) -> dict:
    """Open-Meteo (keyless). Returns {} on failure - never blocks recommendations."""
    import httpx

    from app.core.config import settings

    try:
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.get(f"{settings.WEATHER_API_BASE}/forecast",
                                    params={"latitude": lat, "longitude": lon,
                                            "current_weather": "true"})
            resp.raise_for_status()
            cw = resp.json().get("current_weather", {})
            return {"temperature_c": cw.get("temperature"), "wind_kmh": cw.get("windspeed")}
    except Exception as e:
        logger.warning("Weather lookup failed: %s", e)
        return {}


def weather_to_layer(temperature_c: float | None) -> tuple[str, list[str]]:
    if temperature_c is None:
        return "any", []
    if temperature_c >= 28:
        return "hot", ["linen", "cotton"]
    if temperature_c >= 20:
        return "warm", ["cotton", "tencel"]
    if temperature_c >= 10:
        return "cool", ["denim", "wool-blend", "knit"]
    return "cold", ["wool", "fleece", "thermals"]


def rule_based_outfits(clone: Clone | None, prefs: FashionPreference | None,
                       season: str, layer: str, fabrics: list[str],
                       occasion: str | None) -> list[dict]:
    """Deterministic styling engine - works with zero AI dependency."""
    body_type = clone.body_type if clone else "unknown"
    fav = [c.lower() for c in (prefs.favorite_colors or [])] if prefs else []
    brand_hint = (prefs.brands[:3] if prefs and prefs.brands else [])
    budget = prefs.budget_tier if prefs else "mid"

    catalog = {
        "casual": {
            "tops": ["relaxed cotton tee", "oversized shirt", "knit polo"],
            "bottoms": ["straight-leg jeans", "chino trousers", "wide-leg pants"],
            "shoes": ["white sneakers", "loafers"],
            "layers": ["denim jacket", "overshirt", "bomber"],
        },
        "formal": {
            "tops": ["crisp dress shirt", "silk blouse"],
            "bottoms": ["tailored trousers", "pencil skirt"],
            "shoes": ["oxfords", "block heels"],
            "layers": ["blazer", "structured coat"],
        },
        "sporty": {
            "tops": ["performance tee", "cropped tank"],
            "bottoms": ["joggers", "training shorts"],
            "shoes": ["running shoes"],
            "layers": ["zip hoodie", "track jacket"],
        },
    }
    occ = occasion if occasion in catalog else "casual"
    c = catalog[occ]

    def style_item(item_type: str, options: list[str]) -> dict:
        pick = options[0]
        fabric = next((f for f in fabrics), "breathable cotton")
        return {
            "item": f"{pick} in {fav[0] if fav else 'a neutral tone'} ({fabric})",
            "type": item_type,
        }

    outfits = []
    for variant in range(2):
        pieces = [
            style_item("top", c["tops"][variant % len(c["tops"]):] or c["tops"]),
            style_item("bottom", c["bottoms"][variant % len(c["bottoms"]):] or c["bottoms"]),
            style_item("shoes", c["shoes"]),
        ]
        if layer in ("cool", "cold"):
            pieces.append(style_item("layer", c["layers"]))
        outfits.append({
            "name": f"{occ.title()} look {variant + 1}",
            "pieces": pieces,
            "season": season,
            "weather_layer": layer,
            "body_type_tip": _body_type_tip(body_type),
            "brand_suggestions": brand_hint,
            "budget_tier": budget or "mid",
        })
    return outfits


def _body_type_tip(body_type: str) -> str:
    tips = {
        "hourglass": "Cinched waists and wrap styles flatter your balanced proportions.",
        "pear": "A-line silhouettes and structured shoulders balance your frame.",
        "apple": "V-necks and straight-cut layers create a lengthening line.",
        "rectangle": "Belted waistlines and textured fabrics add dimension.",
        "inverted_triangle": "Wide-leg bottoms balance broader shoulders.",
        "unknown": "Add your measurements to unlock body-type specific styling.",
    }
    return tips.get(body_type, tips["unknown"])


# -------------------------------------------------------------- endpoints
@router.get("/preferences")
async def get_preferences(user: User = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)):
    return await _get_or_create_prefs(db, user.id)


@router.put("/preferences")
async def update_preferences(payload: PreferenceIn,
                             user: User = Depends(get_current_user),
                             db: AsyncSession = Depends(get_db)):
    pref = await _get_or_create_prefs(db, user.id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(pref, field, value)
    await db.commit()
    return pref


@router.get("/wardrobe")
async def list_wardrobe(user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(
        select(WardrobeItem).where(WardrobeItem.user_id == user.id)
        .order_by(WardrobeItem.created_at.desc())
    )).scalars().all()
    return list(rows)


@router.post("/wardrobe", status_code=201)
async def add_wardrobe_item(payload: WardrobeItemIn,
                            user: User = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)):
    item = WardrobeItem(user_id=user.id, **payload.model_dump())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/wardrobe/{item_id}", status_code=204)
async def delete_wardrobe_item(item_id: uuid.UUID, user: User = Depends(get_current_user),
                               db: AsyncSession = Depends(get_db)):
    item = (await db.execute(select(WardrobeItem).where(
        WardrobeItem.id == item_id, WardrobeItem.user_id == user.id))).scalar_one_or_none()
    if not item:
        raise HTTPException(404, "Item not found")
    await db.delete(item)
    await db.commit()


@router.get("/sizes")
async def my_sizes(user: User = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)):
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))
             ).scalar_one_or_none()
    if not clone or not (clone.chest_cm or clone.waist_cm):
        raise HTTPException(400, "Add chest/waist measurements to your clone first")
    return recommend_sizes(clone)


@router.post("/outfit-recommendation")
async def outfit_recommendation(payload: OutfitRequest,
                                user: User = Depends(get_current_user),
                                db: AsyncSession = Depends(get_db)):
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))
             ).scalar_one_or_none()
    prefs = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user.id))
    ).scalar_one_or_none()

    weather = {}
    if payload.latitude is not None and payload.longitude is not None:
        weather = await get_weather(payload.latitude, payload.longitude)

    month = datetime.utcnow().month
    season = SEASONAL_HINTS[month]
    layer, fabrics = weather_to_layer(weather.get("temperature_c"))

    outfits = rule_based_outfits(clone, prefs, season, layer, fabrics, payload.occasion)
    rate_info = await get_rates()
    tier_est_inr = {"budget": 1999.0, "mid": 3999.0, "premium": 7490.0, "luxury": 14990.0}
    tier_key = (prefs.budget_tier if prefs and prefs.budget_tier else "mid").lower()
    base_est_inr = tier_est_inr.get(tier_key, 3999.0)
    rule_matches = match_rules_for_profile(clone.body_type if clone else None, season, limit=4)

    for idx, outfit in enumerate(outfits):
        est_inr = base_est_inr + idx * 450.0
        conv = convert_amount(est_inr, payload.currency, rate_info["rates"])
        outfit["estimated_price_inr"] = est_inr
        outfit["estimated_price"] = conv["converted_amount"]
        outfit["currency"] = conv["target_currency"]
        outfit["symbol"] = conv["symbol"]
        if idx < len(rule_matches) and rule_matches[idx].get("key_item"):
            outfit["rule_key_item"] = rule_matches[idx]["key_item"]

    # Optional AI polish on top of the deterministic engine
    enhanced_note = ""
    if clone and (clone.chest_cm or clone.waist_cm):
        sizes = recommend_sizes(clone)
        enhanced_note = (
            f"Your recommended sizes: top {sizes['top_size']}, bottom {sizes['bottom_size']}."
        )

    return {
        "outfits": outfits,
        "weather": weather or None,
        "season": season,
        "size_advice": enhanced_note,
        "currency": payload.currency.upper(),
        "rule_matches": rule_matches,
        "engine": "rules+profile",
    }


@router.post("/styling-consultation")
async def styling_consultation(payload: OutfitRequest,
                               user: User = Depends(get_current_user),
                               db: AsyncSession = Depends(get_db)):
    """AI-generated narrative styling advice (requires OPENAI_API_KEY)."""
    base = await outfit_recommendation(payload, user, db)
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))
             ).scalar_one_or_none()
    prefs = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user.id))
    ).scalar_one_or_none()
    prompt = (
        f"Body type: {clone.body_type if clone else 'unknown'}. "
        f"Measurements: chest {getattr(clone, 'chest_cm', None)}, "
        f"waist {getattr(clone, 'waist_cm', None)}. "
        f"Favorite colors: {prefs.favorite_colors if prefs else []}. "
        f"Brands: {prefs.brands if prefs else []}. Budget: {prefs.budget_tier if prefs else 'mid'}. "
        f"Season: {base['season']}. Weather: {base['weather']}. "
        "Give a short personalized styling note (max 120 words) with practical tips."
    )
    note = await complete_llm(
        "You are an expert personal stylist. Be specific, warm and practical.", prompt)
    base["ai_styling_note"] = note or None
    return base


@router.get("/currency/rates")
async def currency_rates():
    """Supported currency exchange rates relative to INR base."""
    return await get_rates()


@router.get("/currency/convert")
async def currency_convert(
    amount_inr: float = Query(..., ge=0),
    target: str = Query("INR"),
):
    rate_info = await get_rates()
    return convert_amount(amount_inr, target, rate_info["rates"])


@router.get("/brands/compare")
async def brand_comparison(
    category: str | None = Query(None),
    currency: str = Query("INR"),
    max_budget_inr: float | None = Query(None, gt=0),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))).scalar_one_or_none()
    prefs = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user.id)
    )).scalar_one_or_none()
    rate_info = await get_rates()
    return compare_brands(
        clone=clone,
        prefs=prefs,
        category=category,
        currency=currency,
        max_budget_inr=max_budget_inr,
        rates=rate_info["rates"],
    )


@router.post("/affordability")
async def affordability_check(
    payload: AffordabilityRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    wardrobe_items = (await db.execute(
        select(WardrobeItem).where(WardrobeItem.user_id == user.id)
    )).scalars().all()
    rate_info = await get_rates()
    return predict_affordability(
        monthly_budget_inr=payload.monthly_budget_inr,
        item_price_inr=payload.item_price_inr,
        purchases_per_year=payload.purchases_per_year,
        avg_order_value_inr=payload.avg_order_value_inr,
        currency=payload.currency,
        rates=rate_info["rates"],
        wardrobe_count=len(wardrobe_items),
    )


@router.get("/analytics")
async def retail_analytics(
    currency: str = Query("INR"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))).scalar_one_or_none()
    prefs = (await db.execute(
        select(FashionPreference).where(FashionPreference.user_id == user.id)
    )).scalar_one_or_none()
    wardrobe_items = list((await db.execute(
        select(WardrobeItem).where(WardrobeItem.user_id == user.id)
    )).scalars().all())
    rate_info = await get_rates()
    return build_retail_analytics(
        wardrobe_items=wardrobe_items,
        prefs=prefs,
        clone=clone,
        currency=currency,
        rates=rate_info["rates"],
    )


@router.post("/try-on")
async def virtual_try_on(
    payload: TryOnRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    clone = (await db.execute(select(Clone).where(Clone.user_id == user.id))).scalar_one_or_none()
    return simulate_virtual_try_on(clone, payload.model_dump())
