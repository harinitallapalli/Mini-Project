import os
import shutil
import asyncio
from datetime import datetime
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import List, Optional

import sys
# Insert parent directory of backend to sys.path to resolve 'backend.X' imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Import custom engines
from backend.database import init_db, get_detections, get_alerts, get_analytics, add_detection
from backend.detector import FireDetector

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
static_dir = os.path.join(backend_dir, "static")
uploads_dir = os.path.join(backend_dir, "uploads")
screenshots_dir = os.path.join(backend_dir, "screenshots")

os.makedirs(static_dir, exist_ok=True)
os.makedirs(uploads_dir, exist_ok=True)
os.makedirs(screenshots_dir, exist_ok=True)

# Mount static folder
app.mount("/static", StaticFiles(directory=static_dir), name="static")

# Global detector instance
detector = FireDetector()

# Database setup on startup
@app.on_event("startup")
async def startup_event():
    init_db()
    print("PredictSafe SQLite Database initialized.")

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

@app.get("/api/detections")
def get_detections_history(limit: int = Query(100, description="Limit rows returned")):
    return get_detections(limit)

@app.get("/api/alerts")
def get_active_alerts(limit: int = Query(20, description="Limit rows returned")):
    return get_alerts(limit)

@app.get("/api/risk")
def get_current_risk():
    return {
        "risk": detector.current_risk,
        "severity": detector.current_severity,
        "growth_rate": detector.current_growth_rate,
        "detections": detector.current_detections
    }

@app.get("/api/analytics")
def get_dashboard_analytics():
    return get_analytics()

@app.post("/api/start-monitoring")
def start_monitoring(source: Optional[str] = None):
    global camera_task
    if detector.is_monitoring:
        return {"status": "success", "message": "Monitoring already active"}
        
    if source is not None:
        if source.isdigit():
            detector.set_source(int(source))
        else:
            detector.set_source(source)
    else:
        detector.set_source(0) # Default webcam

    camera_task = asyncio.create_task(run_camera_loop())
    return {"status": "success", "message": "Monitoring started successfully"}

@app.post("/api/stop-monitoring")
def stop_monitoring():
    if not detector.is_monitoring:
        return {"status": "success", "message": "Monitoring already inactive"}
        
    detector.stop_monitoring()
    return {"status": "success", "message": "Monitoring stopped successfully"}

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
        
    files = []
    for f in os.listdir(static_screenshots_path):
        if f.lower().endswith(('.png', '.jpg', '.jpeg')):
            full_path = os.path.join(static_screenshots_path, f)
            creation_time = os.path.getctime(full_path)
            dt = datetime.fromtimestamp(creation_time)
            
            # Extract info from filename (format: YYYYMMDD_HHMMSS_label.jpg)
            parts = f.split("_")
            det_type = "fire"
            if len(parts) >= 3:
                det_type = parts[2].split(".")[0]
                
            files.append({
                "filename": f,
                "url": f"http://localhost:8000/static/screenshots/{f}",
                "timestamp": dt.isoformat(),
                "date": dt.strftime("%x"),
                "time": dt.strftime("%X"),
                "type": det_type
            })
            
    # Return sorted by newest first
    files.sort(key=lambda x: x["timestamp"], reverse=True)
    return files

# Streaming endpoint
@app.get("/api/stream")
async def get_stream():
    if not detector.is_monitoring:
        # Start automatically on stream request if inactive
        global camera_task
        camera_task = asyncio.create_task(run_camera_loop())
        # Let's wait briefly for loop to spin up
        await asyncio.sleep(0.5)

    async def stream_generator():
        global latest_frame
        while detector.is_monitoring:
            if latest_frame:
                yield latest_frame
            await asyncio.sleep(0.05) # Yield frame at 20fps

    return StreamingResponse(stream_generator(), media_type="multipart/x-mixed-replace; boundary=frame")

# WebSocket Endpoint
@app.websocket("/api/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        # Keep connection alive and listen for any client messages
        while True:
            data = await websocket.receive_text()
            # Respond to ping or general messages if needed
            await websocket.send_json({"event": "pong", "data": data})
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        print(f"WebSocket connection error: {e}")
        manager.disconnect(websocket)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
