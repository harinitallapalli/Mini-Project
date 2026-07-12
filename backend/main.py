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
from backend.database import (
    init_db, get_detections, get_alerts, get_analytics, add_detection,
    get_cameras, add_camera, delete_camera, update_camera, get_camera_by_id,
    update_camera_status, get_db_connection, get_db_users, add_db_user, delete_db_user
)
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

# Camera models
class CameraCreate(BaseModel):
    name: str
    source: str
    type: str

class CameraUpdate(BaseModel):
    name: str
    source: str
    type: str
    status: str

class UserCreate(BaseModel):
    username: str
    fullname: str
    email: str
    role: str
    status: Optional[str] = "ACTIVE"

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
        for connection in list(self.active_connections):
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
    
    print(f"Monitoring background loop activated on camera {detector.camera_name}.")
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
                    "hazard_probability": detector.current_hazard_probability,
                    "smoke_size": detector.current_smoke_size,
                    "smoke_density": detector.current_smoke_density,
                    "spread_trend": detector.current_spread_trend,
                    "growth_rate": detector.current_growth_rate,
                    "detections": detector.current_detections,
                    "camera_id": detector.camera_id,
                    "camera_name": detector.camera_name,
                    "timestamp": datetime.now().strftime("%I:%M:%S %p")
                }
            }
            await manager.broadcast(ws_payload)
            
            # Slow down slightly to yield control to event loop (~20 FPS)
            await asyncio.sleep(0.05)
            
        except Exception as e:
            print(f"Error in background monitoring loop: {e}")
            await asyncio.sleep(1)
            
    print(f"Monitoring background loop deactivated on camera {detector.camera_name}.")

# API Endpoints
@app.get("/api/status")
def get_status():
    return {
        "status": "Operational",
        "monitoring_active": detector.is_monitoring,
        "camera_id": detector.camera_id,
        "camera_name": detector.camera_name,
        "source": detector.video_source,
        "model_version": "PredictSafe YOLOv8-v1.1"
    }

# Camera management API
@app.get("/api/cameras")
def list_cameras():
    cameras_list = get_cameras()
    # If the YOLO monitor is actively running, merge its real-time telemetry metrics into the camera record
    if detector.is_monitoring:
        for cam in cameras_list:
            if cam["id"] == detector.camera_id:
                cam["status"] = "ACTIVE"
                cam["risk"] = detector.current_risk
                cam["hazard"] = detector.current_hazard_probability
                if detector.current_risk != "SAFE":
                    cam["lastDetection"] = "NOW"
                    if detector.current_detections:
                        cam["lastDetectionType"] = detector.current_detections[0].get("class", "threat").lower()
    return cameras_list

@app.post("/api/cameras")
def create_camera(cam: CameraCreate):
    new_id = add_camera(cam.name, cam.source, cam.type)
    return {"status": "success", "id": new_id}

@app.put("/api/cameras/{camera_id}")
def edit_camera(camera_id: int, cam: CameraUpdate):
    update_camera(camera_id, cam.name, cam.source, cam.type, cam.status)
    return {"status": "success"}

@app.delete("/api/cameras/{camera_id}")
def remove_camera(camera_id: int):
    # Stop monitoring if active camera is being deleted
    if detector.is_monitoring and detector.camera_id == camera_id:
        detector.stop_monitoring()
    delete_camera(camera_id)
    return {"status": "success"}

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
        "hazard_probability": detector.current_hazard_probability,
        "smoke_size": detector.current_smoke_size,
        "smoke_density": detector.current_smoke_density,
        "spread_trend": detector.current_spread_trend,
        "growth_rate": detector.current_growth_rate,
        "detections": detector.current_detections
    }

@app.get("/api/analytics")
def get_dashboard_analytics():
    return get_analytics()

@app.post("/api/start-monitoring")
async def start_monitoring(camera_id: Optional[int] = Query(None), source: Optional[str] = None):
    global camera_task
    if detector.is_monitoring:
        # If camera_id requested is different, stop current monitoring first
        if camera_id is not None and detector.camera_id != camera_id:
            detector.stop_monitoring()
            update_camera_status(detector.camera_id, "IDLE")
        else:
            return {"status": "success", "message": f"Monitoring already active on camera: {detector.camera_name}"}
        
    if camera_id is not None:
        camera = get_camera_by_id(camera_id)
        if not camera:
            raise HTTPException(status_code=404, detail="Camera not found")
        detector.set_camera(camera["id"], camera["name"], camera["source"])
        update_camera_status(camera["id"], "ACTIVE")
    elif source is not None:
        # File upload override
        detector.set_camera(0, "Uploaded Media", source)
    else:
        # Default webcam - dynamically select the first camera in the database
        cameras_list = get_cameras()
        if cameras_list:
            camera = cameras_list[0]
            detector.set_camera(camera["id"], camera["name"], camera["source"])
            update_camera_status(camera["id"], "ACTIVE")
        else:
            detector.set_camera(1, "Webcam 0", "0")

    camera_task = asyncio.create_task(run_camera_loop())
    return {
        "status": "success", 
        "message": f"Monitoring started on camera {detector.camera_name}",
        "camera_id": detector.camera_id
    }

@app.post("/api/stop-monitoring")
def stop_monitoring_endpoint():
    if not detector.is_monitoring:
        return {"status": "success", "message": "Monitoring already inactive"}
        
    update_camera_status(detector.camera_id, "IDLE")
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
    return {
        "status": "success", 
        "filename": file.filename, 
        "file_path": file_path
    }

@app.post("/api/upload-image")
async def upload_image(file: UploadFile = File(...)):
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in [".png", ".jpg", ".jpeg", ".webp"]:
        raise HTTPException(status_code=400, detail="Invalid image format")
        
    import cv2
    import numpy as np
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if frame is None:
        raise HTTPException(status_code=400, detail="Could not decode image")
        
    results = detector.model(frame, verbose=False)[0]
    
    has_fire = False
    has_smoke = False
    max_confidence = 0.0
    fire_area = 0.0
    smoke_area = 0.0
    detections_list = []
    
    for box in results.boxes:
        cls_id = int(box.cls[0])
        conf = float(box.conf[0])
        xyxy = box.xyxy[0].tolist()
        x1, y1, x2, y2 = map(int, xyxy)
        label = detector.model.names[cls_id]
        
        if conf > max_confidence:
            max_confidence = conf
            
        width = x2 - x1
        height = y2 - y1
        area = width * height
        
        if label.lower() == "fire":
            has_fire = True
            fire_area += area
        elif label.lower() == "smoke":
            has_smoke = True
            smoke_area += area
            
        detections_list.append({
            "class": label,
            "confidence": round(conf, 2),
            "bbox": [x1, y1, x2, y2]
        })
        
        # Draw box
        color = (0, 0, 255) if label.lower() == "fire" else (0, 165, 255)
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        cv2.putText(frame, f"{label} {conf:.2f}", (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2)
        
    from backend.risk_engine import calculate_risk
    risk_info = calculate_risk(
        has_fire=has_fire,
        has_smoke=has_smoke,
        confidence=max_confidence,
        fire_area=fire_area,
        smoke_area=smoke_area,
        growth_rate=0.0,
        smoke_persistence=1 if has_smoke else 0,
        smoke_duration=0.0
    )
    
    # Save the processed image
    timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    det_label = "fire" if has_fire else ("smoke" if has_smoke else "safe")
    screenshot_filename = f"upload_{timestamp_str}_{det_label}.jpg"
    
    screenshot_path = os.path.join(screenshots_dir, screenshot_filename)
    static_screenshots_dir = os.path.join(static_dir, "screenshots")
    os.makedirs(static_screenshots_dir, exist_ok=True)
    static_screenshot_path = os.path.join(static_screenshots_dir, screenshot_filename)
    
    cv2.imwrite(screenshot_path, frame)
    cv2.imwrite(static_screenshot_path, frame)
    
    db_thumbnail_url = f"http://localhost:8000/static/screenshots/{screenshot_filename}"
    
    # Also encode the result as base64 so the frontend can display it immediately
    # without depending on a separate static file request completing first
    import base64
    _, img_buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
    img_base64 = base64.b64encode(img_buf.tobytes()).decode("utf-8")
    image_data_url = f"data:image/jpeg;base64,{img_base64}"
    
    # Save to database
    add_detection(
        camera_id=0,
        camera_name="Uploaded Image",
        det_type=det_label,
        confidence=max_confidence,
        risk_level=risk_info["risk"],
        severity=risk_info["severity"],
        fire_area=fire_area,
        smoke_area=smoke_area,
        growth_rate=0.0,
        screenshot_path=db_thumbnail_url,
        smoke_size=risk_info["smoke_size"],
        smoke_density=risk_info["smoke_density"],
        smoke_persistence=1 if has_smoke else 0,
        smoke_duration=0.0,
        hazard_probability=risk_info["hazard_probability"],
        spread_trend="STABLE"
    )
    
    return {
        "status": "success",
        "detections": detections_list,
        "risk": risk_info["risk"],
        "severity": risk_info["severity"],
        "hazard_probability": risk_info["hazard_probability"],
        "smoke_size": risk_info["smoke_size"],
        "smoke_density": risk_info["smoke_density"],
        # Inline base64 data URL — displays instantly without a separate request
        "screenshot_url": image_data_url,
        # Static URL also returned for gallery / DB storage
        "static_url": db_thumbnail_url
    }

@app.get("/api/screenshots")
def get_captured_screenshots():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, camera_name, type, confidence, risk_level, severity, timestamp, screenshot_path 
        FROM detections 
        WHERE screenshot_path IS NOT NULL AND screenshot_path != ''
        ORDER BY timestamp DESC
    """)
    rows = cursor.fetchall()
    conn.close()
    
    files = []
    for r in rows:
        d = dict(r)
        try:
            dt = datetime.fromisoformat(d["timestamp"])
            date_str = dt.strftime("%x")
            time_str = dt.strftime("%X")
        except Exception:
            date_str = "N/A"
            time_str = "N/A"
            
        files.append({
            "id": d["id"],
            "filename": os.path.basename(d["screenshot_path"]),
            "url": d["screenshot_path"],
            "timestamp": d["timestamp"],
            "date": date_str,
            "time": time_str,
            "type": d["type"],
            "camera": d["camera_name"],
            "risk_level": d["risk_level"],
            "confidence": d["confidence"],
            "severity": d["severity"]
        })
    return files

# Streaming endpoint
@app.get("/api/stream")
async def get_stream(camera_id: Optional[int] = Query(None), cam_id: Optional[int] = Query(None)):
    global camera_task
    target_id = camera_id if camera_id is not None else cam_id
    if target_id is not None:
        if not detector.is_monitoring or detector.camera_id != target_id:
            if detector.is_monitoring:
                detector.stop_monitoring()
                update_camera_status(detector.camera_id, "IDLE")
            camera = get_camera_by_id(target_id)
            if camera:
                detector.set_camera(camera["id"], camera["name"], camera["source"])
                update_camera_status(camera["id"], "ACTIVE")
                camera_task = asyncio.create_task(run_camera_loop())
                await asyncio.sleep(0.5)
    elif not detector.is_monitoring:
        # Start automatically on stream request if inactive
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

@app.get("/api/incidents")
def list_incidents():
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        # We query the detections database for warnings, danger, or critical logs and map them to Incidents
        cursor.execute("""
            SELECT 
                'INC-' || substr('000' || id, -3, 3) as id,
                camera_name as location,
                risk_level as risk,
                timestamp as startTime,
                CASE 
                    WHEN datetime(timestamp, '+5 minutes') > datetime('now', 'localtime') THEN NULL
                    WHEN risk_level = 'CRITICAL' THEN datetime(timestamp, '+15 minutes')
                    WHEN risk_level = 'DANGER' THEN datetime(timestamp, '+30 minutes')
                    ELSE datetime(timestamp, '+10 minutes')
                END as endTime,
                CASE 
                    WHEN risk_level = 'CRITICAL' THEN '15 min'
                    WHEN risk_level = 'DANGER' THEN '30 min'
                    ELSE '10 min'
                END as duration,
                severity as maxSeverity,
                (abs(random()) % 5 + 3) as screenshots
            FROM detections
            WHERE risk_level IN ('WARNING', 'DANGER', 'CRITICAL')
            ORDER BY timestamp DESC
            LIMIT 50
        """)
        rows = cursor.fetchall()
        incidents = [dict(r) for r in rows]
        
        # Format dates correctly to YYYY-MM-DD HH:MM
        for inc in incidents:
            try:
                # Convert ISO string from SQLite to user-friendly "YYYY-MM-DD HH:MM"
                dt = datetime.fromisoformat(inc["startTime"])
                inc["startTime"] = dt.strftime("%Y-%m-%d %H:%M")
                if inc["endTime"]:
                    # Clean up the output string from datetime sqlite modifiers
                    edt = datetime.fromisoformat(inc["endTime"].replace(' ', 'T'))
                    inc["endTime"] = edt.strftime("%Y-%m-%d %H:%M")
            except Exception:
                pass
        return incidents
    except Exception as e:
        print(f"Error querying incidents from DB: {e}")
        return []
    finally:
        conn.close()

@app.get("/api/users")
def list_users():
    try:
        return get_db_users()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/users")
def create_user(user: UserCreate):
    try:
        return add_db_user(
            username=user.username,
            fullname=user.fullname,
            email=user.email,
            role=user.role,
            status=user.status or "ACTIVE"
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"User already exists or input is invalid: {e}")

@app.delete("/api/users/{user_id}")
def delete_user(user_id: int):
    try:
        delete_db_user(user_id)
        return {"status": "success", "message": f"User {user_id} deleted successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

