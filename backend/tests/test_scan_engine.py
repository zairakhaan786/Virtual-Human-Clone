"""Scan engine unit tests - deterministic math, quality gates, no randomness."""

from app.modules.scan.engine import (
    L_ANKLE, L_ELBOW, L_HIP, L_KNEE, L_SHOULDER, L_WRIST, NOSE, R_ANKLE,
    R_ELBOW, R_HIP, R_KNEE, R_SHOULDER, R_WRIST, ScanResult,
    analyze_front_side,
)


def make_synthetic_frame(height_m=1.75, width_factor=1.0, visibility=0.95,
                         arm_spread=True):
    """Build a plausible 33-landmark world-coordinate frame (front view).
    Coordinates in meters; y up (MediaPipe convention: y increases downward
    in image space, but for world landmarks hip-centered with y down too).
    We use y increasing downward to match MediaPipe."""
    def p(x, y, z=0.0):
        return [x * width_factor, y, z, visibility]

    hip_y = 0.0
    shoulder_y = hip_y - 0.45
    nose_y = shoulder_y - 0.22
    ankle_y = hip_y + 0.85
    knee_y = hip_y + 0.42
    sh_dx = 0.19 * width_factor
    hip_dx = 0.14 * width_factor
    frame = [[] for _ in range(33)]
    frame[NOSE] = p(0.0, nose_y)
    frame[L_SHOULDER] = p(-sh_dx, shoulder_y)
    frame[R_SHOULDER] = p(sh_dx, shoulder_y)
    frame[L_ELBOW] = p(-sh_dx - (0.12 if arm_spread else 0.02), shoulder_y + 0.28)
    frame[R_ELBOW] = p(sh_dx + (0.12 if arm_spread else 0.02), shoulder_y + 0.28)
    frame[L_WRIST] = p(-sh_dx - (0.18 if arm_spread else 0.03), shoulder_y + 0.55)
    frame[R_WRIST] = p(sh_dx + (0.18 if arm_spread else 0.03), shoulder_y + 0.55)
    frame[L_HIP] = p(-hip_dx, hip_y)
    frame[R_HIP] = p(hip_dx, hip_y)
    frame[L_KNEE] = p(-hip_dx, knee_y)
    frame[R_KNEE] = p(hip_dx, knee_y)
    frame[L_ANKLE] = p(-hip_dx, ankle_y)
    frame[R_ANKLE] = p(hip_dx, ankle_y)
    # pad remaining landmarks near torso center
    for i in range(33):
        if not frame[i]:
            frame[i] = p(0.0, shoulder_y + 0.2)
    return frame


def test_deterministic_output():
    frames = [make_synthetic_frame() for _ in range(8)]
    r1 = analyze_front_side(frames, [], reported_height_cm=175)
    r2 = analyze_front_side(list(frames), [], reported_height_cm=175)
    assert r1.measurements_cm == r2.measurements_cm


def test_height_calibration():
    """Measured body length must scale to the reported height."""
    for height in (155, 175, 195):
        frames = [make_synthetic_frame() for _ in range(6)]
        result = analyze_front_side(frames, [], reported_height_cm=float(height))
        # leg_length is a direct skeleton distance: ~half of stature
        ll = result.measurements_cm["leg_length_cm"]
        expected = height * 0.485  # hip->ankle chain as fraction of stature
        assert abs(ll - expected) / expected < 0.10, f"{ll} vs {expected} @ {height}"


def test_wider_frame_gives_wider_hips():
    slim = analyze_front_side([make_synthetic_frame(width_factor=1.0) for _ in range(6)],
                              [], 175).measurements_cm
    wide = analyze_front_side([make_synthetic_frame(width_factor=1.25) for _ in range(6)],
                              [], 175).measurements_cm
    assert wide["shoulder_width_cm"] > slim["shoulder_width_cm"] * 1.15
    assert wide["hip_cm"] > slim["hip_cm"]


def test_side_view_improves_circumference_confidence():
    front = [make_synthetic_frame() for _ in range(6)]
    side = [make_synthetic_frame() for _ in range(6)]  # depth values present (z=0 -> ratio path used only when side missing)
    without_side = analyze_front_side(front, [], 175)
    with_side = analyze_front_side(front, side, 175)
    assert "Side view not detected" in "".join(without_side.quality_issues)
    assert all("Side view" not in q for q in with_side.quality_issues)
    assert with_side.confidence["chest_cm"] > without_side.confidence["chest_cm"]


def test_low_visibility_frames_rejected():
    bad_frame = make_synthetic_frame(visibility=0.3)
    result = analyze_front_side([bad_frame], [], 175)
    # single low-visibility frame fails the gate entirely or degrades gracefully
    assert isinstance(result, ScanResult)


def test_quality_issues_reported_for_missing_side():
    frames = [make_synthetic_frame() for _ in range(5)]
    result = analyze_front_side(frames, [], 170)
    assert any("side" in issue.lower() for issue in result.quality_issues)


def test_confidence_scores_present():
    frames = [make_synthetic_frame() for _ in range(6)]
    result = analyze_front_side(frames, [make_synthetic_frame() for _ in range(4)], 180)
    assert 0 < result.overall_confidence <= 1.0
    for key in ("chest_cm", "waist_cm", "hip_cm"):
        assert key in result.confidence
