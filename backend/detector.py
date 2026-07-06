import os
import cv2
import time
import glob
import random
from datetime import datetime
from ultralytics import YOLO
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.growth_tracker import GrowthTracker
from backend.risk_engine import calculate_risk
from backend.database import add_detection

class FireDetector:
    def __init__(self, model_path: str = None):
        backend_dir = os.path.dirname(os.path.abspath(__file__))
        if model_path is None:
            model_path = os.path.join(backend_dir, "models", "best.pt")
            if not os.path.exists(model_path):
                # Fallback to yolov8n.pt
                model_path = "yolov8n.pt"
                
        print(f"Detector loading weights from: {model_path}")
        self.model = YOLO(model_path)
        self.growth_tracker = GrowthTracker()
        
        self.is_monitoring = False
        self.video_source = 0  # 0 for webcam, or path to video
        self.camera_id = 1
        self.camera_name = "Kitchen"
        self.cap = None
        
        # State
        self.current_risk = "SAFE"
        self.current_severity = 0
        self.current_hazard_probability = 0.0
        self.current_smoke_size = "NONE"
        self.current_smoke_density = "NONE"
        self.current_spread_trend = "STABLE"
        self.current_growth_rate = 0.0
        self.current_detections = []
        self.last_screenshot_time = 0.0
        self.screenshot_cooldown = 5.0 # Seconds between screenshots to avoid disk flooding
        
        # Smoke Intelligence State
        self.smoke_detected_consecutive_frames = 0
        self.smoke_start_time = 0.0
        
        # Paths
        self.screenshots_dir = os.path.join(backend_dir, "screenshots")
        self.uploads_dir = os.path.join(backend_dir, "uploads")
        self.static_dir = os.path.join(backend_dir, "static")
        
        os.makedirs(self.screenshots_dir, exist_ok=True)
        os.makedirs(self.uploads_dir, exist_ok=True)
        os.makedirs(self.static_dir, exist_ok=True)
        
        # Link screenshots to static folder so they can be served to UI easily
        self.static_screenshots_dir = os.path.join(self.static_dir, "screenshots")
        os.makedirs(self.static_screenshots_dir, exist_ok=True)

    def set_source(self, source):
        self.video_source = source

    def set_camera(self, camera_id: int, camera_name: str, source):
        self.camera_id = camera_id
        self.camera_name = camera_name
        self.video_source = source
        if self.is_monitoring:
            self.stop_monitoring()
            self.start_monitoring()

    def start_monitoring(self):
        self.is_monitoring = True
        self.growth_tracker.reset()
        self.current_risk = "SAFE"
        self.current_severity = 0
        self.current_hazard_probability = 0.0
        self.current_smoke_size = "NONE"
        self.current_smoke_density = "NONE"
        self.current_spread_trend = "STABLE"
        self.current_growth_rate = 0.0
        self.current_detections = []
        self.smoke_detected_consecutive_frames = 0
        self.smoke_start_time = 0.0

    def stop_monitoring(self):
        self.is_monitoring = False
        if self.cap:
            self.cap.release()
            self.cap = None

    def generate_frames(self):
        """
        Yields MJPEG frames with YOLO bounding boxes and status HUD.
        Falls back to a simulation folder (the test dataset images) if no camera is available.
        """
        backend_dir = os.path.dirname(os.path.abspath(__file__))
        workspace_dir = os.path.dirname(backend_dir)
        test_images_dir = os.path.join(workspace_dir, "datasets", "test", "images")
        
        # Attempt to open video capture
        use_simulation = False
        
        # Determine source
        source = self.video_source
        if isinstance(source, str) and source.isdigit():
            source = int(source)

        if isinstance(source, int) or (isinstance(source, str) and os.path.exists(source)):
            self.cap = cv2.VideoCapture(source)
            if not self.cap.isOpened():
                print(f"Could not open video source {source}. Falling back to simulation mode.")
                use_simulation = True
        else:
            use_simulation = True

        sim_images = []
        sim_idx = 0
        if use_simulation:
            # Gather images from the dataset to simulate a feed
            sim_images = glob.glob(os.path.join(test_images_dir, "*.jpg"))
            sim_images += glob.glob(os.path.join(test_images_dir, "*.png"))
            if not sim_images:
                # Let's search under valid/images if test is empty
                sim_images = glob.glob(os.path.join(workspace_dir, "datasets", "valid", "images", "*.jpg"))
            
            if not sim_images:
                print("No simulation images found in datasets. Generating a solid black frame.")
                
            random.shuffle(sim_images)

        while self.is_monitoring:
            frame = None
            if use_simulation:
                if sim_images:
                    img_path = sim_images[sim_idx]
                    frame = cv2.imread(img_path)
                    sim_idx = (sim_idx + 1) % len(sim_images)
                    # Simulate 10 FPS
                    time.sleep(0.3)
                else:
                    # Create black frame
                    import numpy as np
                    frame = np.zeros((480, 640, 3), dtype=np.uint8)
                    cv2.putText(frame, "No Camera/Dataset Found", (120, 240), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 255), 2)
                    time.sleep(0.5)
            else:
                ret, frame = self.cap.read()
                if not ret:
                    # If video file ends, loop back to start
                    if isinstance(self.video_source, str):
                        self.cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                        continue
                    else:
                        print("Failed to grab camera frame. Retrying...")
                        time.sleep(0.5)
                        continue

            if frame is None:
                continue

            # Run YOLO Inference
            results = self.model(frame, verbose=False)[0]
            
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
                
                label = self.model.names[cls_id]
                
                # Update confidence tracker
                if conf > max_confidence:
                    max_confidence = conf
                
                # Check class type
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

                # Draw bounding box
                # Red (0,0,255) for Fire, Orange (0,165,255) for Smoke
                color = (0, 0, 255) if label.lower() == "fire" else (0, 165, 255)
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                
                # Draw label badge
                text = f"{label} {conf:.2f}"
                (txt_w, txt_h), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                cv2.rectangle(frame, (x1, y1 - 20), (x1 + txt_w, y1), color, -1)
                cv2.putText(frame, text, (x1, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)

            # Update growth tracking
            growth_info = self.growth_tracker.update_areas(fire_area, smoke_area)
            self.current_growth_rate = growth_info["fire_growth"] if has_fire else growth_info["smoke_growth"]
            self.current_detections = detections_list

            # Track smoke intelligence temporal metrics
            if has_smoke:
                self.smoke_detected_consecutive_frames += 1
                if self.smoke_start_time == 0.0:
                    self.smoke_start_time = time.time()
                smoke_duration = time.time() - self.smoke_start_time
            else:
                self.smoke_detected_consecutive_frames = 0
                self.smoke_start_time = 0.0
                smoke_duration = 0.0

            # Evaluate risk and severity via the Hazard Engine
            risk_info = calculate_risk(
                has_fire=has_fire,
                has_smoke=has_smoke,
                confidence=max_confidence,
                fire_area=fire_area,
                smoke_area=smoke_area,
                growth_rate=growth_info["fire_growth"],
                smoke_persistence=self.smoke_detected_consecutive_frames,
                smoke_duration=smoke_duration
            )
            
            self.current_risk = risk_info["risk"]
            self.current_severity = risk_info["severity"]
            self.current_hazard_probability = risk_info["hazard_probability"]
            self.current_smoke_size = risk_info["smoke_size"]
            self.current_smoke_density = risk_info["smoke_density"]
            self.current_spread_trend = growth_info["spread_trend"]

            # Save screenshot conditions:
            # 1. Fire or Smoke detected
            # 2. Risk becomes DANGER or CRITICAL
            # 3. Growth rate exceeds 15%
            should_save = (has_fire or has_smoke) or \
                          (self.current_risk in ("DANGER", "CRITICAL")) or \
                          (growth_info["fire_growth"] > 15.0)

            now_time = time.time()
            if should_save and (now_time - self.last_screenshot_time > self.screenshot_cooldown):
                self.last_screenshot_time = now_time
                timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
                det_label = "fire" if has_fire else "smoke"
                screenshot_filename = f"{timestamp_str}_{det_label}.jpg"
                
                screenshot_path = os.path.join(self.screenshots_dir, screenshot_filename)
                static_screenshot_path = os.path.join(self.static_screenshots_dir, screenshot_filename)
                
                # Write to both folders
                cv2.imwrite(screenshot_path, frame)
                cv2.imwrite(static_screenshot_path, frame)
                
                print(f"Screenshot captured and saved to: {screenshot_path}")
                
                # Log detection to SQLite database with expanded analytics payload
                db_thumbnail_url = f"http://localhost:8000/static/screenshots/{screenshot_filename}"
                add_detection(
                    camera_id=self.camera_id,
                    camera_name=self.camera_name,
                    det_type=det_label,
                    confidence=max_confidence,
                    risk_level=self.current_risk,
                    severity=self.current_severity,
                    fire_area=fire_area,
                    smoke_area=smoke_area,
                    growth_rate=self.current_growth_rate,
                    screenshot_path=db_thumbnail_url,
                    smoke_size=self.current_smoke_size,
                    smoke_density=self.current_smoke_density,
                    smoke_persistence=self.smoke_detected_consecutive_frames,
                    smoke_duration=round(smoke_duration, 2),
                    hazard_probability=self.current_hazard_probability,
                    spread_trend=self.current_spread_trend
                )

            # Draw Premium HUD Overlays on Frame
            cv2.rectangle(frame, (0, 0), (320, 110), (30, 30, 30), -1)
            cv2.rectangle(frame, (0, 0), (320, 110), (100, 100, 100), 1)
            
            risk_colors = {
                "SAFE": (0, 255, 0),
                "WARNING": (0, 165, 255),
                "DANGER": (0, 0, 255),
                "CRITICAL": (0, 0, 180)
            }
            color = risk_colors.get(self.current_risk, (0, 255, 0))
            cv2.putText(frame, f"CAM: {self.camera_name}", (15, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
            cv2.putText(frame, f"Threat Risk: {self.current_risk}", (15, 42), cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2)
            cv2.putText(frame, f"Severity: {self.current_severity}/100 | Prob: {self.current_hazard_probability}%", (15, 65), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
            cv2.putText(frame, f"Trend: {self.current_spread_trend} (G: {self.current_growth_rate:+.1f}%)", (15, 88), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)

            # Encode frame to JPEG
            ret, buffer = cv2.imencode('.jpg', frame)
            frame_bytes = buffer.tobytes()
            
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
            
        if self.cap:
            self.cap.release()
            self.cap = None
