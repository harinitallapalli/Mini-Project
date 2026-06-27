import os
# pyrefly: ignore [missing-import]
import cv2
import time
import glob
import random
from datetime import datetime
# pyrefly: ignore [missing-import]
from ultralytics import YOLO
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.growth_tracker import GrowthTracker
from backend.risk_engine import calculate_risk
from backend.database import add_detection

class FireSmokeDetector:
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
        self.cap = None
        
        # Camera tracking
        self.current_camera = "CAM-01 · Warehouse A"
        
        # State
        self.current_risk = "SAFE"
        self.current_severity = 0
        self.current_growth_rate = 0.0
        self.current_detections = []
        self.detections = []
        self.last_screenshot_time = 0.0
        self.screenshot_cooldown = 5.0 # Seconds between screenshots to avoid disk flooding
        self.current_frame = None
        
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

    def start_monitoring(self, source=None):
        """Start detection from camera or video file"""
        if self.is_monitoring:
            return
        
        self.is_monitoring = True
        import threading
        
        # source: 0 = webcam, or path to video file
        cap = cv2.VideoCapture(source or self.video_source or 0)
        
        thread = threading.Thread(
            target=self._detection_loop, 
            args=(cap,), 
            daemon=True
        )
        thread.start()

    def _detection_loop(self, cap):
        """Main detection loop - runs in background thread (headless-safe)"""
        frame_count = 0
        
        while self.is_monitoring:
            ret, frame = cap.read()
            if not ret:
                # Loop video file from beginning instead of stopping
                if hasattr(cap, 'get'):
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    ret, frame = cap.read()
                    if not ret:
                        break
                else:
                    break
            
            frame_count += 1
            self.current_frame = frame.copy()
            
            # Run YOLO every 3 frames (for speed)
            if frame_count % 3 == 0:
                try:
                    results = self.model(frame, verbose=False)
                    
                    detections_list = []
                    has_fire = False
                    has_smoke = False
                    max_confidence = 0.0
                    fire_area = 0.0

                    for result in results:
                        boxes = result.boxes
                        
                        for box in boxes:
                            x1, y1, x2, y2 = box.xyxy[0]
                            confidence = float(box.conf[0])
                            class_id = int(box.cls[0])
                            class_name = result.names[class_id]
                            
                            if confidence > 0.5:
                                area = int((x2 - x1) * (y2 - y1))
                                
                                if class_name.lower() == 'fire':
                                    has_fire = True
                                    fire_area += area
                                elif class_name.lower() == 'smoke':
                                    has_smoke = True

                                if confidence > max_confidence:
                                    max_confidence = confidence

                                detections_list.append({
                                    'class': class_name,
                                    'confidence': round(confidence, 2),
                                    'bbox': [int(x1), int(y1), int(x2), int(y2)]
                                })
                                
                                # Draw bounding box on frame (BGR: fire=red, smoke=orange)
                                color = (0, 0, 255) if class_name.lower() == 'fire' else (0, 165, 255)
                                cv2.rectangle(frame, (int(x1), int(y1)),
                                              (int(x2), int(y2)), color, 2)
                                text = f'{class_name} {confidence:.2f}'
                                (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                                cv2.rectangle(frame, (int(x1), int(y1) - 20),
                                              (int(x1) + tw, int(y1)), color, -1)
                                cv2.putText(frame, text, (int(x1), int(y1) - 5),
                                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)

                    self.current_detections = detections_list

                    # Update risk/severity
                    from backend.risk_engine import calculate_risk
                    growth_rate = self.growth_tracker.update_area(fire_area) if has_fire else 0.0
                    self.current_growth_rate = growth_rate
                    risk_info = calculate_risk(
                        has_fire=has_fire,
                        has_smoke=has_smoke,
                        confidence=max_confidence,
                        fire_area=fire_area,
                        smoke_area=0.0,
                        growth_rate=growth_rate
                    )
                    self.current_risk = risk_info["risk"]
                    self.current_severity = risk_info["severity"]

                    # Save annotated frame to current_frame for streaming
                    self.current_frame = frame.copy()

                    # Persist detection to DB if fire/smoke found (with cooldown)
                    now_time = time.time()
                    if (has_fire or has_smoke) and (
                        now_time - self.last_screenshot_time > self.screenshot_cooldown
                    ):
                        self.last_screenshot_time = now_time
                        timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
                        det_label = "fire" if has_fire else "smoke"
                        screenshot_filename = f"{timestamp_str}_{det_label}.jpg"
                        static_screenshot_path = os.path.join(
                            self.static_screenshots_dir, screenshot_filename
                        )
                        cv2.imwrite(static_screenshot_path, frame)
                        db_thumbnail_url = (
                            f"http://localhost:8000/static/screenshots/{screenshot_filename}"
                        )
                        add_detection(
                            det_type=det_label,
                            confidence=max_confidence,
                            risk_level=self.current_risk,
                            severity=self.current_severity,
                            fire_area=fire_area,
                            growth_rate=growth_rate,
                            screenshot_path=db_thumbnail_url,
                            camera=self.current_camera
                        )

                except Exception as e:
                    print(f"YOLO error in _detection_loop: {e}")
        
        cap.release()
        self.is_monitoring = False

    def stop_monitoring(self):
        """Stop detection"""
        self.is_monitoring = False

    def save_detection(self, detection, frame):
        """Save detection to database and screenshot"""
        from backend.database import save_detection as db_save
        
        # Calculate risk
        risk_level = self.calculate_risk(detection)
        severity = self.calculate_severity(detection)
        
        # Save screenshot
        screenshot_path = self.capture_screenshot(frame)
        
        # Save to database
        db_save({
            'det_type': detection['type'],
            'confidence': detection['confidence'],
            'risk_level': risk_level,
            'severity': severity,
            'screenshot_path': screenshot_path,
        })
        
        # Save to state list
        self.detections.append({
            **detection,
            'risk_level': risk_level,
            'severity': severity,
            'screenshot_path': screenshot_path,
        })

    def calculate_risk(self, detection):
        """Calculate current risk level"""
        severity = self.calculate_severity(detection)
        if severity == 0:
            return "SAFE"
        elif severity < 30:
            return "WARNING"
        elif severity < 70:
            return "DANGER"
        else:
            return "CRITICAL"

    def calculate_severity(self, detection):
        """Get severity score based on detection area and confidence"""
        confidence = detection.get('confidence', 0.5)
        class_name = detection.get('type', 'unknown')
        
        if class_name.lower() == 'fire':
            base = 50
        elif class_name.lower() == 'smoke':
            base = 20
        else:
            base = 10
            
        area_factor = min(detection.get('area', 0) / 10000.0, 1.0) * 30
        severity = base + (confidence * 20) + area_factor
        return min(int(severity), 100)

    def capture_screenshot(self, frame):
        """Save screenshot and return its URL path"""
        import cv2
        import os
        from datetime import datetime
        
        timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
        screenshot_filename = f"{timestamp_str}_alert.jpg"
        
        static_screenshot_path = os.path.join(self.static_screenshots_dir, screenshot_filename)
        cv2.imwrite(static_screenshot_path, frame)
        return f"http://localhost:8000/static/screenshots/{screenshot_filename}"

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
        if isinstance(self.video_source, int) or os.path.exists(str(self.video_source)):
            self.cap = cv2.VideoCapture(self.video_source)
            if not self.cap.isOpened():
                print(f"Could not open video source {self.video_source}. Falling back to simulation mode.")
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
                    frame = bytearray(640 * 480 * 3)
                    # format as numpy array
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
            # classes=[0,1] is Fire and Smoke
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

            # Update growth rate if fire is detected
            current_growth_rate = 0.0
            if has_fire:
                current_growth_rate = self.growth_tracker.update_area(fire_area)
            else:
                self.growth_tracker.update_area(0.0)
                
            self.current_growth_rate = current_growth_rate
            self.current_detections = detections_list

            # Evaluate risk and severity
            risk_info = calculate_risk(
                has_fire=has_fire,
                has_smoke=has_smoke,
                confidence=max_confidence,
                fire_area=fire_area,
                smoke_area=smoke_area,
                growth_rate=current_growth_rate
            )
            
            self.current_risk = risk_info["risk"]
            self.current_severity = risk_info["severity"]

            # Save screenshot when Fire or Smoke is detected and cooldown is over
            now_time = time.time()
            if (has_fire or has_smoke) and (now_time - self.last_screenshot_time > self.screenshot_cooldown):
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
                
                # Log detection to database
                # Save static path web-relative url for frontend consumption
                db_thumbnail_url = f"http://localhost:8000/static/screenshots/{screenshot_filename}"
                add_detection(
                    det_type=det_label,
                    confidence=max_confidence,
                    risk_level=self.current_risk,
                    severity=self.current_severity,
                    fire_area=fire_area,
                    growth_rate=current_growth_rate,
                    screenshot_path=db_thumbnail_url,
                    camera=self.current_camera
                )

            # Draw HUD Overlays on Frame
            # Dark backing banner for status text
            cv2.rectangle(frame, (0, 0), (280, 80), (30, 30, 30), -1)
            cv2.rectangle(frame, (0, 0), (280, 80), (100, 100, 100), 1)
            
            # Text badges for HUD
            risk_colors = {
                "SAFE": (0, 255, 0),
                "WARNING": (0, 165, 255),
                "DANGER": (0, 0, 255),
                "CRITICAL": (0, 0, 180)
            }
            color = risk_colors.get(self.current_risk, (0, 255, 0))
            cv2.putText(frame, f"Risk: {self.current_risk}", (15, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
            cv2.putText(frame, f"Severity: {self.current_severity}/100", (15, 48), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
            cv2.putText(frame, f"Growth: {self.current_growth_rate:+.1f}%", (15, 68), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)

            # Encode frame to JPEG
            ret, buffer = cv2.imencode('.jpg', frame)
            frame_bytes = buffer.tobytes()
            
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
            
        if self.cap:
            self.cap.release()
            self.cap = None
