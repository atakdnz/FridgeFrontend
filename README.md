## YOLO Model Tester (Flask)

Quick Flask UI to drag/drop or paste images **and videos** and test YOLO models (detection, segmentation, RT-DETR via Ultralytics). Shows before/after side by side, lets you pick a model file from `models/`, and tweak confidence without page reloads.

### Features
- **Image Inference**: Drag, drop, or paste images for instant YOLO detection
- **Video Inference**: Upload videos for frame-by-frame processing with annotated output
- **Auto-Detection**: Automatically detects whether input is an image or video
- **Multiple Models**: Switch between models in `models/` folder on the fly
- **Real-time Confidence**: Adjust detection confidence threshold without page reload
- **Rich Statistics**: View detection counts, class distributions, and video frame stats

### Supported Formats
- **Images**: JPEG, PNG, WEBP, BMP, GIF, TIFF
- **Videos**: MP4, AVI, MOV, MKV, WEBM, M4V, WMV

### Setup
1) Create/activate a Python 3.9+ env.  
2) Install deps:
```bash
pip install -r requirements.txt
```
3) Place your weights inside `models/` (e.g., `yolov8n.pt`, `yolov8n-seg.pt`, `rtdetr.pt`, `.onnx`, etc.).

### Run
```bash
export FLASK_APP=app.py
flask run  # defaults to http://127.0.0.1:5000
```
Then drop/paste images or videos into the page. Switch models and adjust confidence on the fly; no refresh required.

### Notes
- Uses `ultralytics.YOLO` to load both detection and segmentation checkpoints. RT-DETR weights from Ultralytics are supported the same way.  
- Results are rendered server-side with `result.plot()`, so masks/boxes come back as an annotated image/video plus detection metadata.  
- Model files are cached in memory after first load; replace or add new files in `models/` and reload the page or hit the models dropdown after a restart to pick them up.
- **Video Processing**: Videos are processed frame-by-frame. A `max_frames` limit (default 500) prevents extremely long processing times. The annotated video is returned as base64-encoded MP4.
- **Video Statistics**: For videos, you'll see aggregate stats including total frames, detections per class, and frames with objects detected.
