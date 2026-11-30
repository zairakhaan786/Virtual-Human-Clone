"""Server-side MediaPipe extraction. Optional dependency: the client can send
precomputed world landmarks instead (preferred - keeps frames private and fast).
"""
import base64
import logging

logger = logging.getLogger(__name__)

try:
    import cv2

    _mp_available = True
except ImportError as e:
    logger.warning("MediaPipe/OpenCV not installed server-side: %s", e)
    _mp_available = False

_pose = None


def _get_pose():
    global _pose
    if _pose is None:
        import mediapipe as mp

        _pose = mp.solutions.pose.Pose(
            static_image_mode=True,
            model_complexity=2,
            enable_segmentation=False,
            min_detection_confidence=0.5,
        )
    return _pose


def extract_world_landmarks_batch(images_b64: list[str]) -> list[list]:
    """Returns a list of 33x4 landmark arrays ([[x,y,z,visibility], ...])
    in MediaPipe *world* coordinates for each decodable frame."""
    if not _mp_available:
        raise RuntimeError(
            "Server-side mediapipe/opencv is not installed. Send precomputed "
            "landmarks from the client instead.")
    pose = _get_pose()
    out = []
    for b64 in images_b64:
        try:
            payload = b64.split(",", 1)[-1]
            buf = base64.b64decode(payload)
            arr = cv2.imdecode(bytes_to_np(buf), 1)
            if arr is None:
                continue
            res = pose.process(cv2.cvtColor(arr, cv2.COLOR_BGR2RGB))
            if res.pose_world_landmarks:
                out.append([[lm.x, lm.y, lm.z, lm.visibility]
                            for lm in res.pose_world_landmarks.landmark])
        except Exception as e:
            logger.debug("Frame decode/extract failed: %s", e)
    return out


def bytes_to_np(buf: bytes):
    import numpy as np

    return np.frombuffer(buf, dtype=np.uint8)
