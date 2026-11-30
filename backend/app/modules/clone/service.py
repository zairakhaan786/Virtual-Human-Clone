"""Clone service: derived metrics, snapshots, completeness scoring."""
import uuid

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.clone import BodyMeasurement, BodyType, Clone

MEASUREMENT_FIELDS = [
    "height_cm", "weight_kg", "shoulder_width_cm", "chest_cm", "waist_cm",
    "hip_cm", "arm_length_cm", "leg_length_cm", "inseam_cm", "neck_cm",
    "thigh_cm", "foot_size_eu",
]

COMPLETENESS_FIELDS = [
    "display_name", "gender", "date_of_birth", "height_cm", "weight_kg",
    "shoulder_width_cm", "chest_cm", "waist_cm", "hip_cm", "arm_length_cm",
    "leg_length_cm", "inseam_cm", "neck_cm", "thigh_cm", "foot_size_eu",
    "skin_tone", "hair_color", "face_shape", "eye_color", "posture_notes",
]


async def get_or_create_clone(db: AsyncSession, user_id: uuid.UUID) -> Clone:
    result = await db.execute(select(Clone).where(Clone.user_id == user_id))
    clone = result.scalar_one_or_none()
    if clone is None:
        clone = Clone(user_id=user_id)
        db.add(clone)
        await db.flush()
    return clone


def compute_bmi(height_cm: float | None, weight_kg: float | None) -> float | None:
    if not height_cm or not weight_kg or height_cm <= 0:
        return None
    h = height_cm / 100.0
    return round(weight_kg / (h * h), 1)


def classify_body_type(gender: str | None,
                       shoulder: float | None, waist: float | None,
                       hip: float | None, chest: float | None) -> str:
    """Deterministic rule-based body shape classification from measurements."""
    if not all([shoulder, waist, hip]) or min(shoulder, waist, hip) <= 0:
        return BodyType.unknown.value
    swr = shoulder / hip
    whr = waist / hip
    cwr = chest / hip if chest else None
    if whr >= 0.95:
        return BodyType.apple.value
    if swr >= 1.15:
        return BodyType.inverted_triangle.value
    if swr <= 0.92:
        return BodyType.pear.value
    if cwr is not None and abs(cwr - swr) < 0.08 and whr < 0.85:
        return BodyType.hourglass.value
    if 1.05 <= swr < 1.15 and whr < 0.9:
        return BodyType.hourglass.value
    return BodyType.rectangle.value


def compute_completeness(clone: Clone) -> int:
    filled = sum(
        1 for f in COMPLETENESS_FIELDS if getattr(clone, f) not in (None, "", "unknown")
    )
    return round(100 * filled / len(COMPLETENESS_FIELDS))


def snapshot_from_clone(clone: Clone) -> dict:
    return {f: getattr(clone, f) for f in MEASUREMENT_FIELDS}


async def apply_update(db: AsyncSession, user_id: uuid.UUID,
                       update_data: dict, source: str = "manual") -> tuple[Clone, dict]:
    """Apply a partial update, recompute derived fields, bump version,
    snapshot measurement history and return (clone, changes-delta)."""
    clone = await get_or_create_clone(db, user_id)
    old_snapshot = snapshot_from_clone(clone)
    old_meta = {"gender": clone.gender}

    for field, value in update_data.items():
        setattr(clone, field, value)

    clone.bmi = compute_bmi(clone.height_cm, clone.weight_kg)
    clone.body_type = classify_body_type(
        clone.gender, clone.shoulder_width_cm, clone.waist_cm, clone.hip_cm, clone.chest_cm
    )
    clone.profile_completeness = compute_completeness(clone)
    clone.version += 1

    # Snapshot whenever any measurement field changed
    new_snapshot = snapshot_from_clone(clone)
    changed_measurements = {
        f: v for f, v in new_snapshot.items() if v != old_snapshot.get(f)
    }
    if changed_measurements:
        db.add(BodyMeasurement(clone_id=clone.id, **new_snapshot, source=source))
    changes = {}
    for f, v in changed_measurements.items():
        changes[f] = {"old": old_snapshot.get(f), "new": v}
    if old_meta["gender"] != clone.gender:
        changes["gender"] = {"old": old_meta["gender"], "new": clone.gender}
    return clone, changes


async def measurement_history(db: AsyncSession, user_id: uuid.UUID,
                              limit: int = 100) -> list[BodyMeasurement]:
    clone = await get_or_create_clone(db, user_id)
    result = await db.execute(
        select(BodyMeasurement)
        .where(BodyMeasurement.clone_id == clone.id)
        .order_by(desc(BodyMeasurement.recorded_at))
        .limit(limit)
    )
    return list(result.scalars())


# ------------------------------------------------------------- size engine
SIZE_TABLES = {
    "tops_us": [  # chest circumference cm -> size
        ((71, 86), "XS"), ((86, 94), "S"), ((94, 102), "M"),
        ((102, 112), "L"), ((112, 124), "XL"), ((124, 999), "XXL"),
    ],
    "bottoms_us": [  # waist cm -> size
        ((58, 71), "XS"), ((71, 79), "S"), ((79, 87), "M"),
        ((87, 96), "L"), ((96, 107), "XL"), ((107, 999), "XXL"),
    ],
}


def _lookup(table: list, value: float | None):
    if value is None:
        return None
    for (lo, hi), size in table:
        if lo <= value < hi:
            return size
    return table[-1][1]


def eu_to_us_shoe(eu: float | None):
    if eu is None:
        return None
    us_map = [(36, 4), (37, 5), (38, 5.5), (39, 6.5), (40, 7.5), (41, 8),
              (42, 8.5), (43, 9.5), (44, 10), (45, 11), (46, 11.5), (47, 12.5)]
    best = min(us_map, key=lambda p: abs(p[0] - eu))
    return best[1]


def recommend_sizes(clone: Clone) -> dict:
    chest = clone.chest_cm
    waist = clone.waist_cm
    top = _lookup(SIZE_TABLES["tops_us"], chest)
    bottom = _lookup(SIZE_TABLES["bottoms_us"], waist)
    fit_note = "regular"
    if top and bottom:
        order = ["XS", "S", "M", "L", "XL", "XXL"]
        if abs(order.index(top) - order.index(bottom)) >= 2:
            fit_note = ("consider tall/slim fits for the larger half "
                        "- your top and bottom sizes differ significantly")
    return {
        "top_size": top,
        "bottom_size": bottom,
        "shoe_size_eu": clone.foot_size_eu,
        "shoe_size_us": eu_to_us_shoe(clone.foot_size_eu),
        "fit_advice": fit_note,
        "based_on": {
            "chest_cm": chest, "waist_cm": waist,
            "confidence": "high" if chest and waist else "low - add chest & waist measurements",
        },
    }
