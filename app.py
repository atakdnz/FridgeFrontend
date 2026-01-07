from __future__ import annotations

import base64
import io
import os
import subprocess
import tempfile
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Tuple

import cv2
import numpy as np
from flask import Flask, jsonify, render_template, request
from PIL import Image

app = Flask(__name__)

MODEL_DIR = Path("models")
ALLOWED_MODEL_EXTS = {".pt", ".onnx", ".tflite", ".engine", ".bin", ".pth"}

# Media type detection
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tiff"}
VIDEO_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v", ".wmv"}


def get_media_type(filename: str) -> str:
    """Determine if file is an image, video, or unknown."""
    ext = Path(filename).suffix.lower()
    if ext in IMAGE_EXTENSIONS:
        return "image"
    elif ext in VIDEO_EXTENSIONS:
        return "video"
    return "unknown"


def _ensure_model_dir() -> None:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)


def list_models() -> List[str]:
    """Return available model filenames inside MODEL_DIR."""
    _ensure_model_dir()
    return sorted(
        [
            p.name
            for p in MODEL_DIR.iterdir()
            if p.is_file() and p.suffix.lower() in ALLOWED_MODEL_EXTS
        ]
    )


@lru_cache(maxsize=4)
def load_model(model_name: str):
    """Load and cache a model by filename."""
    from ultralytics import YOLO  # type: ignore

    model_path = MODEL_DIR / model_name
    if not model_path.exists():
        raise FileNotFoundError(f"Model file not found: {model_path}")
    return YOLO(str(model_path))


def pil_image_from_bytes(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data)).convert("RGB")
    return img


def image_to_base64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("utf-8")


@app.route("/")
def index():
    models = list_models()
    return render_template("index.html", models=models)


@app.route("/models")
def models_endpoint():
    return jsonify({"models": list_models()})


@app.route("/predict", methods=["POST"])
def predict():
    if "image" not in request.files:
        return jsonify({"error": "Missing image file"}), 400

    model_name = request.form.get("model_name")
    if not model_name:
        return jsonify({"error": "Missing model_name"}), 400

    conf_raw = request.form.get("conf", type=float)
    conf = 0.25 if conf_raw is None else max(0.0, min(1.0, conf_raw))

    file = request.files["image"]
    image_bytes = file.read()
    if not image_bytes:
        return jsonify({"error": "Empty image data"}), 400

    try:
        img = pil_image_from_bytes(image_bytes)
    except Exception:
        return jsonify({"error": "Could not read image"}), 400

    try:
        model = load_model(model_name)
    except Exception as exc:  # pragma: no cover - depends on runtime
        return jsonify({"error": f"Failed to load model: {exc}"}), 500

    try:
        results = model.predict(source=img, conf=conf, verbose=False)
    except Exception as exc:  # pragma: no cover - depends on runtime
        return jsonify({"error": f"Inference failed: {exc}"}), 500

    if not results:
        return jsonify({"error": "No results returned"}), 500

    result = results[0]
    annotated = result.plot()  # BGR numpy array
    annotated_img = Image.fromarray(annotated[:, :, ::-1])  # convert BGR -> RGB

    # Build metadata for boxes/masks (client could expand on this later)
    detections: List[Dict] = []
    if getattr(result, "boxes", None) is not None and result.boxes is not None:
        names = result.names or {}
        for b in result.boxes:
            detections.append(
                {
                    "cls": int(b.cls[0]) if b.cls is not None else None,
                    "name": names.get(int(b.cls[0]), "") if b.cls is not None else "",
                    "conf": float(b.conf[0]) if b.conf is not None else None,
                    "xyxy": b.xyxy[0].tolist(),
                }
            )

    payload = {
        "annotated_image": image_to_base64(annotated_img),
        "original_image": image_to_base64(img),
        "detections": detections,
        "model": model_name,
        "conf": conf,
        "media_type": "image",
    }
    return jsonify(payload)


def process_video_frames(
    video_path: str, model, conf: float, max_frames: int = 500
) -> Tuple[str, Dict]:
    """
    Process video frame-by-frame with YOLO model.
    Returns path to annotated video and detection statistics.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError("Could not open video file")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    # Limit frames if video is too long
    frames_to_process = min(total_frames, max_frames)

    # Create temp output file
    output_path = os.path.join(tempfile.gettempdir(), f"annotated_{uuid.uuid4().hex}.mp4")
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))

    all_detections: List[Dict] = []
    frame_detections: List[int] = []  # count per frame
    frame_idx = 0

    try:
        while frame_idx < frames_to_process:
            ret, frame = cap.read()
            if not ret:
                break

            # Run inference on frame (BGR format, which YOLO expects)
            results = model.predict(source=frame, conf=conf, verbose=False)

            if results:
                result = results[0]
                annotated_frame = result.plot()  # BGR numpy array

                # Collect detections
                frame_det_count = 0
                if getattr(result, "boxes", None) is not None and result.boxes is not None:
                    names = result.names or {}
                    for b in result.boxes:
                        all_detections.append(
                            {
                                "frame": frame_idx,
                                "cls": int(b.cls[0]) if b.cls is not None else None,
                                "name": names.get(int(b.cls[0]), "") if b.cls is not None else "",
                                "conf": float(b.conf[0]) if b.conf is not None else None,
                            }
                        )
                        frame_det_count += 1
                frame_detections.append(frame_det_count)
                out.write(annotated_frame)
            else:
                out.write(frame)
                frame_detections.append(0)

            frame_idx += 1
    finally:
        cap.release()
        out.release()

    # Calculate aggregate statistics
    class_counts: Dict[str, int] = {}
    for det in all_detections:
        name = det["name"] or f"Class {det['cls']}"
        class_counts[name] = class_counts.get(name, 0) + 1

    stats = {
        "total_frames": frame_idx,
        "original_frames": total_frames,
        "fps": fps,
        "duration": frame_idx / fps if fps > 0 else 0,
        "total_detections": len(all_detections),
        "class_counts": class_counts,
        "frames_with_detections": sum(1 for c in frame_detections if c > 0),
    }

    return output_path, stats


def reencode_video_h264(input_path: str) -> str:
    """
    Re-encode video to H.264/AAC in MP4 container for browser compatibility.
    Returns path to the re-encoded video.
    """
    output_path = os.path.join(
        tempfile.gettempdir(), f"h264_{uuid.uuid4().hex}.mp4"
    )
    
    cmd = [
        "ffmpeg", "-y",  # overwrite output
        "-i", input_path,
        "-c:v", "libx264",  # H.264 video codec
        "-preset", "fast",  # faster encoding
        "-crf", "23",  # quality (lower = better, 23 is default)
        "-c:a", "aac",  # AAC audio codec
        "-movflags", "+faststart",  # enable streaming
        "-pix_fmt", "yuv420p",  # ensure compatibility
        output_path
    ]
    
    try:
        subprocess.run(cmd, check=True, capture_output=True)
    except subprocess.CalledProcessError as e:
        # If ffmpeg fails, return original path
        print(f"ffmpeg re-encoding failed: {e.stderr.decode() if e.stderr else e}")
        return input_path
    
    return output_path


def video_to_base64(video_path: str) -> str:
    """Read video file and encode to base64."""
    with open(video_path, "rb") as f:
        return base64.b64encode(f.read()).decode("utf-8")


@app.route("/predict_video", methods=["POST"])
def predict_video():
    if "video" not in request.files:
        return jsonify({"error": "Missing video file"}), 400

    model_name = request.form.get("model_name")
    if not model_name:
        return jsonify({"error": "Missing model_name"}), 400

    conf_raw = request.form.get("conf", type=float)
    conf = 0.25 if conf_raw is None else max(0.0, min(1.0, conf_raw))

    max_frames_raw = request.form.get("max_frames", type=int)
    max_frames = 500 if max_frames_raw is None else max(1, min(2000, max_frames_raw))

    file = request.files["video"]
    if not file.filename:
        return jsonify({"error": "Empty filename"}), 400

    # Save uploaded video to temp file
    ext = Path(file.filename).suffix.lower() or ".mp4"
    temp_input = os.path.join(tempfile.gettempdir(), f"upload_{uuid.uuid4().hex}{ext}")

    try:
        file.save(temp_input)

        try:
            model = load_model(model_name)
        except Exception as exc:
            return jsonify({"error": f"Failed to load model: {exc}"}), 500

        try:
            output_path, stats = process_video_frames(temp_input, model, conf, max_frames)
        except Exception as exc:
            return jsonify({"error": f"Video processing failed: {exc}"}), 500

        h264_path = None
        try:
            # Re-encode to H.264 for browser compatibility
            h264_path = reencode_video_h264(output_path)
            annotated_video_b64 = video_to_base64(h264_path)
        except Exception as exc:
            return jsonify({"error": f"Failed to encode output video: {exc}"}), 500
        finally:
            # Clean up output videos
            if os.path.exists(output_path):
                os.remove(output_path)
            if h264_path and h264_path != output_path and os.path.exists(h264_path):
                os.remove(h264_path)

        payload = {
            "annotated_video": annotated_video_b64,
            "model": model_name,
            "conf": conf,
            "media_type": "video",
            "stats": stats,
        }
        return jsonify(payload)

    finally:
        # Clean up input video
        if os.path.exists(temp_input):
            os.remove(temp_input)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)

