"""High-accuracy body scan engine.

Pipeline (per view - FRONT and SIDE):
  1. MediaPipe Pose (model_complexity=2) extracts pose_world_landmarks:
     metric 3D coordinates in meters, hip-centered, camera-independent.
  2. Multi-frame robustness: caller sends N frames; we take the per-landmark
     MEDIAN -> immune to single-frame noise and motion blur.
  3. Quality gates: visibility scores, A-pose check, symmetry check.
  4. Circumferences via elliptical cross-section model combining frontal
     width (front view) with body depth (side view):
         circumference ~= pi * (3(a+b) - sqrt((3a+b)(a+3b))) /  ... Ramanujan
     simplified to the standard engineering approximation
         C = pi * ((w + d) / 2) * correction(gender, site)
  5. Scale calibration against user-reported height.
No randomness anywhere: identical input yields identical output.
"""
import logging
import math
import statistics
from dataclasses import dataclass, field

logger = logging.getLogger(__name__)

# MediaPipe Pose landmark indices
NOSE = 0
L_SHOULDER, R_SHOULDER = 11, 12
L_ELBOW, R_ELBOW = 13, 14
L_WRIST, R_WRIST = 15, 16
L_HIP, R_HIP = 23, 24
L_KNEE, R_KNEE = 25, 26
L_ANKLE, R_ANKLE = 27, 28


@dataclass
class FrameResult:
    landmarks: list  # list of (x, y, z, visibility) world coords in meters
    ok: bool
    reason: str = ""
    quality: float = 0.0


@dataclass
class ScanResult:
    measurements_cm: dict[str, float] = field(default_factory=dict)
    confidence: dict[str, float] = field(default_factory=dict)
    overall_confidence: float = 0.0
    quality_issues: list[str] = field(default_factory=list)


def analyze_front_side(front_frames: list[list], side_frames: list[list],
                       reported_height_cm: float,
                       gender: str | None = None) -> ScanResult:
    result = ScanResult()
    front = _robust_median_frame(front_frames, result.quality_issues, "front")
    side = _robust_median_frame(side_frames, result.quality_issues, "side")
    if front is None:
        result.quality_issues.insert(0, "Front view not usable - retake with full body visible")
        return result

    # ---- scale calibration: pixels->meters ratio is already metric in world
    # landmarks, but capture distance/pose variance means we calibrate body
    # length against reported height for absolute accuracy.
    scale = _calibration_scale(front, reported_height_cm)

    # widths from FRONT view (world meters -> cm)
    shoulder_w = _dist(front[L_SHOULDER], front[R_SHOULDER]) * 100 * scale
    hip_w = _dist(front[L_HIP], front[R_HIP]) * 100 * scale
    waist_w = _waist_width(front) * 100 * scale
    chest_w = _chest_width(front) * 100 * scale

    # depth from SIDE view (z axis = depth). Fall back to anthropometric
    # ratios when side view missing or monocular Z depth is too flat.
    if side is not None:
        raw_chest_d = _depth_at(side, side[L_SHOULDER][1]) * 100 * scale
        raw_waist_d = _depth_at(side, (side[L_HIP][1] + side[L_SHOULDER][1]) / 2) * 100 * scale
        raw_hip_d = _depth_at(side, side[L_HIP][1]) * 100 * scale
        chest_d = raw_chest_d if raw_chest_d >= chest_w * 0.35 else chest_w * _DEPTH_RATIO["chest"]
        waist_d = raw_waist_d if raw_waist_d >= waist_w * 0.35 else waist_w * _DEPTH_RATIO["waist"]
        hip_d = raw_hip_d if raw_hip_d >= hip_w * 0.35 else hip_w * _DEPTH_RATIO["hip"]
    else:
        # average human depth ratios relative to width (anthropometric surveys)
        chest_d = chest_w * _DEPTH_RATIO["chest"]
        waist_d = waist_w * _DEPTH_RATIO["waist"]
        hip_d = hip_w * _DEPTH_RATIO["hip"]
        result.quality_issues.append(
            "Side view not detected - circumferences estimated from width ratios "
            "(lower accuracy). Retake with a side photo for full accuracy.")

    # elliptical circumference model (Ramanujan approximation of an ellipse)
    corr = _CORRECTION.get((gender or "unspecified"), _CORRECTION_DEFAULTS)

    def circumference(width: float, depth: float, site: str) -> float:
        a, b = width / 2, depth / 2
        ramanujan = math.pi * (3 * (a + b) - math.sqrt((3 * a + b) * (a + 3 * b)))
        return ramanujan * corr.get(site, 1.0)

    m = result.measurements_cm
    m["shoulder_width_cm"] = round(shoulder_w, 1)
    m["chest_cm"] = round(circumference(chest_w, chest_d, "chest"), 1)
    m["waist_cm"] = round(circumference(waist_w, waist_d, "waist"), 1)
    m["hip_cm"] = round(circumference(hip_w, hip_d, "hip"), 1)

    # lengths are direct skeleton distances - very reliable
    m["arm_length_cm"] = round(_chain_len(front, [L_SHOULDER, L_ELBOW, L_WRIST])
                               * 100 * scale, 1)
    m["leg_length_cm"] = round((_dist(front[L_HIP], front[L_KNEE])
                                + _dist(front[L_KNEE], front[L_ANKLE])) * 100 * scale, 1)
    m["inseam_cm"] = round(_dist(front[L_HIP], front[L_ANKLE]) * 100 * scale * 0.98, 1)

    # confidence per measurement from landmark visibility medians
    vis_front = statistics.median([p[3] for p in front])
    conf_base = min(1.0, vis_front) * min(1.0, len(front_frames) / 10)
    for k in m:
        site_factor = {"chest": 0.9, "waist": 0.85, "hip": 0.9}.get(k, 1.0)
        result.confidence[k] = round(conf_base * site_factor *
                                     (1.0 if side is not None else 0.75), 2)
    result.overall_confidence = round(
        sum(result.confidence.values()) / max(len(result.confidence), 1), 2)
    return result


_DEPTH_RATIO = {  # depth/width ratios from anthropometric literature (means)
    "chest": 0.70, "waist": 0.74, "hip": 0.71,
}
_CORRECTION_DEFAULTS = {"chest": 1.02, "waist": 1.03, "hip": 1.02}
_CORRECTION = {
    "male": {"chest": 1.03, "waist": 1.04, "hip": 1.01},
    "female": {"chest": 1.01, "waist": 1.02, "hip": 1.03},
}


def _robust_median_frame(frames: list[list], issues: list[str], label: str):
    """Per-coordinate median across accepted frames."""
    if not frames:
        return None
    valid = []
    reasons: list[str] = []
    soft_warnings: set[str] = set()
    for f in frames:
        q, reason = _frame_quality(f, label)
        if q >= 0.5:
            valid.append(f)
            if reason:
                soft_warnings.add(reason)
        elif reason:
            reasons.append(reason)
    if not valid:
        if reasons:
            issues.append(f"{label.title()} view rejected: {statistics.mode(reasons)}")
        return None
    for warn in sorted(soft_warnings):
        issues.append(f"{label.title()} view note: {warn}")
    if len(valid) < len(frames):
        issues.append(f"{len(frames) - len(valid)} of {len(frames)} {label} frames rejected by quality gate")
    n_points = len(valid[0])
    return [
        (
            statistics.median(frame[i][0] for frame in valid),
            statistics.median(frame[i][1] for frame in valid),
            statistics.median(frame[i][2] for frame in valid),
            statistics.median(frame[i][3] for frame in valid),
        )
        for i in range(n_points)
    ]


def _frame_quality(landmarks: list, label: str = "front") -> tuple[float, str]:
    """Quality gate: visibility + posture. Adapts X-span and arm checks for side views."""
    if not landmarks or len(landmarks) < 33:
        return 0.0, "insufficient landmarks"
    vis = [p[3] for p in landmarks]
    key_vis = statistics.mean(vis[p] for p in
                              (L_SHOULDER, R_SHOULDER, L_HIP, R_HIP,
                               L_KNEE, R_KNEE, L_ANKLE, R_ANKLE))
    upper_vis = statistics.mean(vis[p] for p in
                                (L_SHOULDER, R_SHOULDER, L_HIP, R_HIP,
                                 L_KNEE, R_KNEE))
    if key_vis < 0.40 or (key_vis < 0.55 and upper_vis < 0.55):
        return 0.0, "body partially out of frame"
    ls, rs = landmarks[L_SHOULDER], landmarks[R_SHOULDER]
    lh, rh = landmarks[L_HIP], landmarks[R_HIP]
    shoulder_dy = abs(ls[1] - rs[1])
    torso_h = abs(((ls[1] + rs[1]) / 2) - ((lh[1] + rh[1]) / 2))
    if torso_h <= 0:
        return 0.0, "torso not visible"
    if label == "front":
        tilt = shoulder_dy / max(abs(ls[0] - rs[0]), 1e-6)
        if tilt > 0.35:
            return 0.0, "stand straight facing camera"
        arm_spread = max(
            abs(landmarks[L_WRIST][1] - ls[1]),
            abs(landmarks[L_WRIST][0] - ls[0]),
        ) / max(torso_h, 1e-6)
        if arm_spread < 0.35:
            return 0.55, "arms close to torso — raise slightly into an A-pose for best accuracy"
    note = "ankles partially cropped" if min(vis[L_ANKLE], vis[R_ANKLE]) < 0.45 else ""
    return min(1.0, max(key_vis, upper_vis)), note


def _calibration_scale(median_frame: list, reported_height_cm: float) -> float:
    """Scale so measured body length matches reported height.
    World landmarks are metric but pose height excludes head top & foot sole;
    nose->ankle covers ~93.5% of stature on average (anthropometric mean)."""
    ankle_mid_y = (median_frame[L_ANKLE][1] + median_frame[R_ANKLE][1]) / 2
    body_span_m = abs(median_frame[NOSE][1] - ankle_mid_y)
    if body_span_m < 0.3:
        return 1.0
    expected_nose_to_ankle_m = reported_height_cm / 100 * 0.935
    return expected_nose_to_ankle_m / body_span_m


def _midpoint(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def _dist(a, b) -> float:
    import math

    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)


def _chain_len(frame, indices: list[int]) -> float:
    total = 0.0
    for i in range(len(indices) - 1):
        total += _dist(frame[indices[i]], frame[indices[i + 1]])
    return total


def _waist_width(frame) -> float:
    """Natural waistline sits between shoulders and hips; interpolate the two
    limb spans at waist height and shrink by the torso taper factor."""
    sh_y = (frame[L_SHOULDER][1] + frame[R_SHOULDER][1]) / 2
    hip_y = (frame[L_HIP][1] + frame[R_HIP][1]) / 2
    y = (sh_y + hip_y) / 2
    t = (y - sh_y) / max(hip_y - sh_y, 1e-6)
    shoulder_w = _dist(frame[L_SHOULDER], frame[R_SHOULDER])
    hip_w = _dist(frame[L_HIP], frame[R_HIP])
    return (shoulder_w + t * (hip_w - shoulder_w)) * _WAIST_TAPER


def _chest_width(frame) -> float:
    """Chest breadth ≈ biacromial span widened by deltoid bulge factor."""
    return _dist(frame[L_SHOULDER], frame[R_SHOULDER]) * _CHEST_BREADTH_FACTOR


_WAIST_TAPER = 0.92       # natural waist narrower than interpolated limb line
_CHEST_BREADTH_FACTOR = 1.12  # chest width exceeds skeletal shoulder span


def _depth_at(side_frame, y: float) -> float:
    """Body depth (front-to-back) at height y from the side view: extent of
    landmarks near that height along z."""
    near = [p for p in side_frame if abs(p[1] - y) < 0.06]
    if len(near) >= 2:
        zs = sorted(p[2] for p in near)
        return zs[-1] - zs[0]
    # fallback: whole-torso depth scaled by proximity weight
    zs = sorted(p[2] for p in side_frame)
    return (zs[-1] - zs[0]) * 0.8
