import os
import json
import shutil
import asyncio
from datetime import datetime
# pyrefly: ignore [missing-import]
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Query, HTTPException
# pyrefly: ignore [missing-import]
from fastapi.middleware.cors import CORSMiddleware
# pyrefly: ignore [missing-import]
from fastapi.responses import StreamingResponse, JSONResponse
# pyrefly: ignore [missing-import]
from fastapi.staticfiles import StaticFiles
# pyrefly: ignore [missing-import]
from pydantic import BaseModel
from typing import List, Optional

import sys
# Insert parent directory of backend to sys.path to resolve 'backend.X' imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Import custom engines
from backend.database import init_db, get_detections, get_alerts, get_analytics, add_detection, CAMERAS
from backend.detector import FireSmokeDetector

app = FastAPI(title="PredictSafe Backend", description="AI Fire and Smoke Monitoring System", version="1.0.0")

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Resolve paths
backend_dir = os.path.dirname(os.path.abspath(__file__))
project_root = os.path.dirname(backend_dir)
static_dir = os.path.join(backend_dir, "static")
uploads_dir = os.path.join(backend_dir, "uploads")
screenshots_dir = os.path.join(backend_dir, "screenshots")
dataset_images_dir = os.path.join(project_root, "datasets", "test", "images")

os.makedirs(static_dir, exist_ok=True)
os.makedirs(uploads_dir, exist_ok=True)
os.makedirs(screenshots_dir, exist_ok=True)

# Mount static folder
app.mount("/static", StaticFiles(directory=static_dir), name="static")

# Mount dataset images as static so frontend can load them directly
if os.path.exists(dataset_images_dir):
    app.mount("/dataset-images", StaticFiles(directory=dataset_images_dir), name="dataset-images")
    print(f"Dataset images mounted from: {dataset_images_dir}")

# Create detector instance
detector = None  # Will be initialized

def init_detector():
    """Initialize detector on startup"""
    global detector
    from backend.detector import FireSmokeDetector
    detector = FireSmokeDetector()

@app.on_event("startup")
async def startup_event():
    init_db()
    init_detector()
    print("PredictSafe SQLite Database & FireSmokeDetector initialized.")

# WebSocket client manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        print(f"WebSocket client connected. Total clients: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
            print(f"WebSocket client disconnected. Total clients: {len(self.active_connections)}")

    async def broadcast(self, message: dict):
        disconnected = []
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                disconnected.append(connection)
        for conn in disconnected:
            self.disconnect(conn)

manager = ConnectionManager()

# Background monitoring loop task variables
camera_task = None
latest_frame = None

async def run_camera_loop():
    global latest_frame
    detector.start_monitoring()
    loop = asyncio.get_event_loop()
    
    # Get generator
    frame_gen = detector.generate_frames()
    
    print("Monitoring background loop activated.")
    while detector.is_monitoring:
        try:
            # Get the next frame bytes in a separate thread to prevent event loop blocking
            def next_frame():
                try:
                    return next(frame_gen)
                except StopIteration:
                    return None
            
            frame_bytes = await loop.run_in_executor(None, next_frame)
            if frame_bytes is None:
                print("Video stream finished or camera disconnected.")
                break
                
            latest_frame = frame_bytes
            
            # Broadcast state update to WebSockets
            ws_payload = {
                "event": "detection_update",
                "data": {
                    "status": "active" if detector.current_risk != "SAFE" else "idle",
                    "risk": detector.current_risk,
                    "severity": detector.current_severity,
                    "growth_rate": detector.current_growth_rate,
                    "detections": detector.current_detections,
                    "camera": detector.current_camera,
                    "timestamp": datetime.now().strftime("%I:%M:%S %p")
                }
            }
            await manager.broadcast(ws_payload)
            
            # Slow down slightly to yield control to event loop (~20 FPS)
            await asyncio.sleep(0.05)
            
        except Exception as e:
            print(f"Error in background monitoring loop: {e}")
            await asyncio.sleep(1)
            
    print("Monitoring background loop deactivated.")

# API Endpoints
@app.get("/api/status")
def get_status():
    return {
        "status": "Operational",
        "monitoring_active": detector.is_monitoring,
        "source": detector.video_source,
        "model_version": "PredictSafe YOLOv8-v1.0"
    }

@app.post("/api/restore-db")
def restore_database():
    try:
        from backend.database import get_db_connection
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DROP TABLE IF EXISTS detections")
        conn.commit()
        conn.close()
        
        # Clean screenshots folder
        static_screenshots_path = os.path.join(static_dir, "screenshots")
        if os.path.exists(static_screenshots_path):
            for f in os.listdir(static_screenshots_path):
                file_path = os.path.join(static_screenshots_path, f)
                if os.path.isfile(file_path):
                    try:
                        os.remove(file_path)
                    except Exception:
                        pass
                    
        init_db()
        return {"status": "success", "message": "Database successfully restored and seeded."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/start-monitoring")
async def start_monitoring(
    source: Optional[str] = Query(None, description="Video source: camera index (int) or file path"),
    camera_id: Optional[int] = Query(None, description="Camera list index (0-5)"),
):
    """Start detection with optional camera/source override"""
    global camera_task

    if not detector:
        return {"status": "error", "message": "Detector not initialized"}

    # Stop any running monitoring first
    if detector.is_monitoring:
        detector.is_monitoring = False
        await asyncio.sleep(0.3)

    # Update camera label
    if camera_id is not None and 0 <= camera_id < len(CAMERAS):
        detector.current_camera = CAMERAS[camera_id]
    
    # Determine video source
    if source is not None:
        # If source looks like an integer, treat it as camera index
        try:
            int_source = int(source)
            detector.set_source(int_source)
        except ValueError:
            # It's a file path
            detector.set_source(source)
    elif camera_id is not None:
        detector.set_source(camera_id)

    # Launch background asyncio task for monitoring loop
    if camera_task and not camera_task.done():
        camera_task.cancel()
        try:
            await camera_task
        except asyncio.CancelledError:
            pass

    camera_task = asyncio.create_task(run_camera_loop())
    return {"status": "success", "message": "Monitoring started", "camera": detector.current_camera}


@app.get("/api/detections")
async def get_detections_history(limit: int = 100):
    """Get detection history"""
    from backend.database import get_detections
    return get_detections(limit)

@app.get("/api/alerts")
def get_active_alerts(limit: int = Query(20, description="Limit rows returned")):
    return get_alerts(limit)

@app.get("/api/risk")
async def get_risk():
    """Get current risk level"""
    from backend.database import get_detections
    detections = get_detections(limit=1)
    
    if detections:
        latest = detections[0]
        return {
            "risk": latest.get('risk_level', 'SAFE'),
            "severity": latest.get('severity', 0),
            "growth_rate": 0,
            "detections": detections,
        }
    return {
        "risk": "SAFE",
        "severity": 0,
        "growth_rate": 0,
        "detections": [],
    }

@app.get("/api/analytics")
async def get_dashboard_analytics():
    """Get analytics"""
    from backend.database import get_analytics
    return get_analytics()

@app.get("/api/cameras")
def get_cameras():
    """Return all cameras with their current status."""
    camera_list = []
    for i, cam in enumerate(CAMERAS):
        is_active = detector.is_monitoring and detector.current_camera == cam
        camera_list.append({
            "id": i,
            "name": cam,
            "shortName": cam.split(" · ")[0],
            "location": cam.split(" · ")[1] if " · " in cam else "",
            "active": is_active,
            "status": "ACTIVE" if is_active else "IDLE"
        })
    return camera_list

@app.post("/api/stop-monitoring")
async def stop_monitoring():
    """Stop detection"""
    global camera_task
    if detector:
        detector.is_monitoring = False
        if camera_task and not camera_task.done():
            camera_task.cancel()
            try:
                await camera_task
            except asyncio.CancelledError:
                pass
        return {"status": "success", "message": "Monitoring stopped"}
    return {"status": "error", "message": "Detector not initialized"}

@app.post("/api/upload-video")
async def upload_video(file: UploadFile = File(...)):
    # Verify file extension
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in [".mp4", ".avi", ".mov", ".mkv"]:
        raise HTTPException(status_code=400, detail="Invalid video format")
        
    # Save uploaded file
    file_path = os.path.join(uploads_dir, file.filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    print(f"Video uploaded successfully to: {file_path}")
    
    # Configure detector to read from this file
    detector.set_source(file_path)
    
    return {
        "status": "success", 
        "filename": file.filename, 
        "file_path": file_path
    }

@app.get("/api/screenshots")
def get_captured_screenshots():
    # List files in static screenshots directory
    static_screenshots_path = os.path.join(static_dir, "screenshots")
    if not os.path.exists(static_screenshots_path):
        return []
    
    # Build a lookup from screenshot URL to camera from the database
    all_detections = get_detections(limit=500)
    screenshot_camera_map = {}
    for det in all_detections:
        if det.get("screenshot_path"):
            # Extract filename from URL
            url = det["screenshot_path"]
            fname = url.split("/")[-1] if "/" in url else url
            screenshot_camera_map[fname] = det.get("camera", "CAM-01 · Warehouse A")
        
    files = []
    for f in os.listdir(static_screenshots_path):
        if f.lower().endswith(('.png', '.jpg', '.jpeg')):
            full_path = os.path.join(static_screenshots_path, f)
            creation_time = os.path.getctime(full_path)
            dt = datetime.fromtimestamp(creation_time)
            
            # Extract detection type from filename
            parts = f.split("_")
            det_type = "fire"
            # Handle seeded filenames: seed_YYYYMMDD_HHMMSS_type_idx.jpg
            if f.startswith("seed_") and len(parts) >= 4:
                det_type = parts[3].split(".")[0]
            elif len(parts) >= 3:
                det_type = parts[2].split(".")[0]
            
            # Look up camera from DB
            camera = screenshot_camera_map.get(f, "CAM-01 · Warehouse A")
                
            files.append({
                "filename": f,
                "url": f"http://localhost:8000/static/screenshots/{f}",
                "timestamp": dt.isoformat(),
                "date": dt.strftime("%x"),
                "time": dt.strftime("%X"),
                "type": det_type,
                "camera": camera
            })
            
    # Return sorted by newest first
    files.sort(key=lambda x: x["timestamp"], reverse=True)
    return files

@app.get("/api/dataset-images")
def get_dataset_images():
    """Return a list of dataset image filenames available at /dataset-images/<filename>"""
    if not os.path.exists(dataset_images_dir):
        return []
    exts = ('.jpg', '.jpeg', '.png')
    files = [
        f for f in os.listdir(dataset_images_dir)
        if f.lower().endswith(exts)
    ]
    files.sort()
    return [{"filename": f, "url": f"/dataset-images/{f}"} for f in files]

@app.get("/api/stream")
async def stream():
    """Stream video with detections via MJPEG"""
    if not detector:
        return JSONResponse({"error": "Detector not initialized"}, status_code=503)

    # Start monitoring if not active
    if not detector.is_monitoring:
        detector.is_monitoring = True
        import threading
        import cv2

        def _stream_loop():
            for _ in detector.generate_frames():
                if not detector.is_monitoring:
                    break

        t = threading.Thread(target=_stream_loop, daemon=True)
        t.start()
        await asyncio.sleep(0.5)

    async def generate():
        import cv2
        while detector.is_monitoring:
            if detector.current_frame is not None:
                ret, buffer = cv2.imencode('.jpg', detector.current_frame)
                if ret:
                    frame_bytes = buffer.tobytes()
                    yield (b'--frame\r\n'
                           b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
            await asyncio.sleep(0.04)  # ~25 FPS

    return StreamingResponse(
        generate(),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )

# WebSocket for real-time updates
@app.websocket("/api/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket for real-time updates"""
    await manager.connect(websocket)
    
    try:
        while True:
            await asyncio.sleep(1)  # Update every second
            
            from backend.database import get_detections
            detections = get_detections(limit=10)
            
            risk_data = {
                "event": "detection_update",
                "data": {
                    "status": "active" if (detector and detector.is_monitoring) else "idle",
                    "risk": detector.current_risk if detector else "SAFE",
                    "severity": detector.current_severity if detector else 0,
                    "growth_rate": detector.current_growth_rate if detector else 0,
                    "detections": detector.current_detections if detector else [],
                    "timestamp": datetime.now().strftime("%I:%M:%S %p"),
                }
            }
            
            try:
                await websocket.send_text(json.dumps(risk_data))
            except Exception:
                break
            
    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        manager.disconnect(websocket)

if __name__ == "__main__":
    # pyrefly: ignore [missing-import]
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
