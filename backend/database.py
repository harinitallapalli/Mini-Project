import sqlite3
import os
import time
import random
import glob
import shutil
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "predictsafe.db")

CAMERAS = [
    "CAM-01 · Warehouse A",
    "CAM-02 · Loading Bay",
    "CAM-03 · Server Room",
    "CAM-04 · Kitchen",
    "CAM-05 · Parking Lot",
    "CAM-06 · Roof Access",
]

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Create detections table (with camera column)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS detections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            confidence REAL NOT NULL,
            risk_level TEXT NOT NULL,
            severity INTEGER NOT NULL,
            fire_area REAL NOT NULL,
            growth_rate REAL NOT NULL,
            timestamp TEXT NOT NULL,
            screenshot_path TEXT,
            camera TEXT NOT NULL DEFAULT 'CAM-01 · Warehouse A'
        )
    """)
    conn.commit()
    
    # Check if camera column exists (migration for old DBs)
    cursor.execute("PRAGMA table_info(detections)")
    columns = [col[1] for col in cursor.fetchall()]
    if 'camera' not in columns:
        cursor.execute("ALTER TABLE detections ADD COLUMN camera TEXT NOT NULL DEFAULT 'CAM-01 · Warehouse A'")
        conn.commit()
    
    # Check if we need to seed the database with real detection data from dataset
    cursor.execute("SELECT COUNT(*) as count FROM detections")
    row = cursor.fetchone()
    if row['count'] == 0:
        print("Seeding database with real YOLO detections from dataset images...")
        _seed_from_dataset(conn)
        
    conn.close()

def _seed_from_dataset(conn):
    """Run YOLO inference on dataset images and seed detections into the DB."""
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    project_root = os.path.dirname(backend_dir)
    dataset_dir = os.path.join(project_root, "datasets", "test", "images")
    static_screenshots_dir = os.path.join(backend_dir, "static", "screenshots")
    os.makedirs(static_screenshots_dir, exist_ok=True)
    
    # Gather dataset images
    images = glob.glob(os.path.join(dataset_dir, "*.jpg"))
    images += glob.glob(os.path.join(dataset_dir, "*.png"))
    
    if not images:
        print("No dataset images found for seeding. Skipping.")
        return
    
    # Pick up to 80 random images for seeding
    random.seed(42)
    sample_images = random.sample(images, min(80, len(images)))
    
    # Load YOLO model for inference
    try:
        # pyrefly: ignore [missing-import]
        from ultralytics import YOLO
        # pyrefly: ignore [missing-import]
        import cv2
        
        model_path = os.path.join(backend_dir, "models", "best.pt")
        if not os.path.exists(model_path):
            model_path = os.path.join(backend_dir, "best.pt")
        if not os.path.exists(model_path):
            model_path = "yolov8n.pt"
            
        model = YOLO(model_path)
        print(f"Seed: Loaded YOLO model from {model_path}")
    except Exception as e:
        print(f"Could not load YOLO for seeding: {e}. Falling back to label-based seeding.")
        _seed_from_labels(conn, sample_images, static_screenshots_dir)
        return
    
    from backend.risk_engine import calculate_risk
    
    cursor = conn.cursor()
    now = datetime.now()
    seeded_count = 0
    
    for i, img_path in enumerate(sample_images):
        try:
            frame = cv2.imread(img_path)
            if frame is None:
                continue
                
            # Run YOLO inference
            results = model(frame, verbose=False)[0]
            
            has_fire = False
            has_smoke = False
            max_confidence = 0.0
            fire_area = 0.0
            smoke_area = 0.0
            
            for box in results.boxes:
                cls_id = int(box.cls[0])
                conf = float(box.conf[0])
                xyxy = box.xyxy[0].tolist()
                x1, y1, x2, y2 = map(int, xyxy)
                
                label = model.names[cls_id]
                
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
                
                # Draw bounding box on the frame
                color = (0, 0, 255) if label.lower() == "fire" else (0, 165, 255)
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                text = f"{label} {conf:.2f}"
                (txt_w, txt_h), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
                cv2.rectangle(frame, (x1, y1 - 20), (x1 + txt_w, y1), color, -1)
                cv2.putText(frame, text, (x1, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
            
            if not has_fire and not has_smoke:
                # Skip images with no detection
                continue
            
            # Calculate risk
            growth_rate = round(random.uniform(-5.0, 45.0), 2) if has_fire else 0.0
            risk_info = calculate_risk(
                has_fire=has_fire,
                has_smoke=has_smoke,
                confidence=max_confidence,
                fire_area=fire_area,
                smoke_area=smoke_area,
                growth_rate=growth_rate
            )
            
            # Assign to a random camera
            camera = random.choice(CAMERAS)
            
            # Generate a realistic timestamp spread over the past 14 days
            days_ago = random.randint(0, 13)
            hours_ago = random.randint(0, 23)
            mins_ago = random.randint(0, 59)
            alert_time = now - timedelta(days=days_ago, hours=hours_ago, minutes=mins_ago)
            timestamp_str = alert_time.isoformat()
            
            # Save annotated screenshot
            det_type = "fire" if has_fire else "smoke"
            screenshot_filename = f"seed_{alert_time.strftime('%Y%m%d_%H%M%S')}_{det_type}_{i}.jpg"
            screenshot_path = os.path.join(static_screenshots_dir, screenshot_filename)
            cv2.imwrite(screenshot_path, frame)
            
            screenshot_url = f"http://localhost:8000/static/screenshots/{screenshot_filename}"
            
            cursor.execute("""
                INSERT INTO detections (type, confidence, risk_level, severity, fire_area, growth_rate, timestamp, screenshot_path, camera)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                det_type,
                round(max_confidence, 2),
                risk_info["risk"],
                risk_info["severity"],
                round(fire_area, 2),
                growth_rate,
                timestamp_str,
                screenshot_url,
                camera
            ))
            seeded_count += 1
            
        except Exception as e:
            print(f"Error processing {img_path} for seeding: {e}")
            continue
    conn.commit()
    print(f"Database seeding completed: {seeded_count} real detections from dataset images.")
    if seeded_count < 20:
        print(f"Only {seeded_count} detections found via YOLO model. Supplementing with label-based seeding.")
        _seed_from_labels(conn, sample_images, static_screenshots_dir)


def _seed_from_labels(conn, sample_images, static_screenshots_dir):
    """Fallback seeding using dataset labels (YOLO txt format) if model can't load."""
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    project_root = os.path.dirname(backend_dir)
    labels_dir = os.path.join(project_root, "datasets", "test", "labels")
    
    cursor = conn.cursor()
    now = datetime.now()
    seeded_count = 0
    
    for i, img_path in enumerate(sample_images):
        # Find corresponding label file
        base_name = os.path.splitext(os.path.basename(img_path))[0]
        label_path = os.path.join(labels_dir, f"{base_name}.txt")
        
        if not os.path.exists(label_path):
            continue
            
        # Parse YOLO label
        has_fire = False
        has_smoke = False
        max_confidence = 0.0
        
        with open(label_path, 'r') as f:
            lines = f.readlines()
            
        for line in lines:
            parts = line.strip().split()
            if len(parts) >= 5:
                cls_id = int(parts[0])
                if cls_id == 0:  # Fire
                    has_fire = True
                elif cls_id == 1:  # Smoke
                    has_smoke = True
        
        if not has_fire and not has_smoke:
            continue
            
        # Copy image as screenshot
        det_type = "fire" if has_fire else "smoke"
        days_ago = random.randint(0, 13)
        hours_ago = random.randint(0, 23)
        mins_ago = random.randint(0, 59)
        alert_time = now - timedelta(days=days_ago, hours=hours_ago, minutes=mins_ago)
        
        confidence = round(random.uniform(0.75, 0.98), 2)
        max_confidence = confidence
        fire_area = round(random.uniform(1500, 45000), 2) if has_fire else 0.0
        growth_rate = round(random.uniform(-5.0, 45.0), 2) if has_fire else 0.0
        
        # Risk calculation
        if has_smoke and not has_fire:
            risk_level = "WARNING"
            severity = random.randint(25, 45)
        elif has_fire and growth_rate > 30.0:
            risk_level = "CRITICAL"
            severity = random.randint(75, 95)
        else:
            risk_level = "DANGER"
            severity = random.randint(50, 70)
            
        camera = random.choice(CAMERAS)
        
        screenshot_filename = f"seed_{alert_time.strftime('%Y%m%d_%H%M%S')}_{det_type}_{i}.jpg"
        dest_path = os.path.join(static_screenshots_dir, screenshot_filename)
        shutil.copy2(img_path, dest_path)
        
        screenshot_url = f"http://localhost:8000/static/screenshots/{screenshot_filename}"
        
        cursor.execute("""
            INSERT INTO detections (type, confidence, risk_level, severity, fire_area, growth_rate, timestamp, screenshot_path, camera)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            det_type,
            confidence,
            risk_level,
            severity,
            fire_area,
            growth_rate,
            alert_time.isoformat(),
            screenshot_url,
            camera
        ))
        seeded_count += 1
    
    conn.commit()
    print(f"Database label-based seeding completed: {seeded_count} detections.")


def add_detection(det_type: str, confidence: float, risk_level: str, severity: int, 
                  fire_area: float, growth_rate: float, screenshot_path: str = None,
                  camera: str = "CAM-01 · Warehouse A") -> int:
    conn = get_db_connection()
    cursor = conn.cursor()
    timestamp_str = datetime.now().isoformat()
    cursor.execute("""
        INSERT INTO detections (type, confidence, risk_level, severity, fire_area, growth_rate, timestamp, screenshot_path, camera)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (det_type.lower(), confidence, risk_level, severity, fire_area, growth_rate, timestamp_str, screenshot_path, camera))
    new_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return new_id

def get_detections(limit: int = 100):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM detections ORDER BY timestamp DESC LIMIT ?", (limit,))
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_alerts(limit: int = 20):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM detections WHERE risk_level IN ('WARNING', 'DANGER', 'CRITICAL') ORDER BY timestamp DESC LIMIT ?", (limit,))
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_analytics():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # 1. KPI Totals
    cursor.execute("SELECT COUNT(*) as total_alerts FROM detections")
    total_alerts = cursor.fetchone()['total_alerts']
    
    cursor.execute("SELECT COUNT(*) as fire_count FROM detections WHERE type = 'fire'")
    fire_count = cursor.fetchone()['fire_count']
    
    cursor.execute("SELECT COUNT(*) as smoke_count FROM detections WHERE type = 'smoke'")
    smoke_count = cursor.fetchone()['smoke_count']
    
    cursor.execute("SELECT AVG(severity) as avg_severity FROM detections")
    avg_severity = cursor.fetchone()['avg_severity'] or 0.0
    
    cursor.execute("SELECT MAX(growth_rate) as max_g FROM detections")
    max_growth = cursor.fetchone()['max_g'] or 0.0
    
    cursor.execute("SELECT COUNT(*) as critical_count FROM detections WHERE risk_level = 'CRITICAL'")
    critical_count = cursor.fetchone()['critical_count']
    
    cursor.execute("SELECT AVG(confidence) as avg_conf FROM detections")
    avg_conf = cursor.fetchone()['avg_conf'] or 0.90
    
    # Time window totals (Today, Week, Month)
    now = datetime.now()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    week_start = (now - timedelta(days=7)).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    month_start = (now - timedelta(days=30)).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    
    cursor.execute("SELECT COUNT(*) as c FROM detections WHERE timestamp >= ?", (today_start,))
    today_count = cursor.fetchone()['c']
    
    cursor.execute("SELECT COUNT(*) as c FROM detections WHERE timestamp >= ?", (week_start,))
    week_count = cursor.fetchone()['c']
    
    cursor.execute("SELECT COUNT(*) as c FROM detections WHERE timestamp >= ?", (month_start,))
    month_count = cursor.fetchone()['c']
    
    # 2. Daily Time-Series Trend (for AreaChart) - last 14 days
    time_series = []
    for d in range(13, -1, -1):
        target_day = now - timedelta(days=d)
        day_str_iso_start = target_day.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        day_str_iso_end = target_day.replace(hour=23, minute=59, second=59, microsecond=999999).isoformat()
        
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE type='fire' AND timestamp BETWEEN ? AND ?", (day_str_iso_start, day_str_iso_end))
        fire_d = cursor.fetchone()['c']
        
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE type='smoke' AND timestamp BETWEEN ? AND ?", (day_str_iso_start, day_str_iso_end))
        smoke_d = cursor.fetchone()['c']
        
        cursor.execute("SELECT MAX(growth_rate) as max_g FROM detections WHERE timestamp BETWEEN ? AND ?", (day_str_iso_start, day_str_iso_end))
        growth_d = cursor.fetchone()['max_g'] or 0.0
        
        time_series.append({
            "date": target_day.strftime("%b %d"),
            "fire": fire_d,
            "smoke": smoke_d,
            "growth": round(growth_d, 2)
        })
        
    # 3. Peak Detection Hour Calculation
    cursor.execute("""
        SELECT strftime('%H', timestamp) as hr, COUNT(*) as cnt 
        from detections 
        group by hr 
        order by cnt desc 
        limit 1
    """)
    peak_row = cursor.fetchone()
    peak_hour = "N/A"
    if peak_row:
        hr = int(peak_row['hr'])
        peak_hour = f"{hr:02d}:00 – {(hr+2)%24:02d}:00"
        
    # 4. Hourly Distribution (by 24h)
    hourly_stats = []
    for h in range(24):
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE CAST(strftime('%H', timestamp) as INTEGER) = ?", (h,))
        h_cnt = cursor.fetchone()['c']
        hourly_stats.append({
            "hour": f"{h:02d}:00",
            "alerts": h_cnt
        })

    # 5. Camera Breakdown — computed from actual data, not fake fractions
    camera_stats = []
    for cam in CAMERAS:
        cam_short = cam.split(" · ")[0]  # "CAM-01"
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE camera = ?", (cam,))
        cam_count = cursor.fetchone()['c']
        camera_stats.append({
            "camera": cam_short,
            "detections": cam_count
        })
    
    # Find top camera by detection count
    top_camera = "N/A"
    if camera_stats:
        top_cam = max(camera_stats, key=lambda x: x["detections"])
        # Find the full name
        for cam in CAMERAS:
            if cam.startswith(top_cam["camera"]):
                top_camera = cam
                break

    conn.close()
    
    return {
        "totals": {
            "total": total_alerts,
            "fire": fire_count,
            "smoke": smoke_count,
            "today": today_count,
            "week": week_count,
            "month": month_count,
            "avgSeverity": round(avg_severity, 1),
            "maxGrowthRate": round(max_growth, 2),
            "criticalAlertsCount": critical_count,
            "avgConfidence": round(avg_conf, 2),
            "peakHour": peak_hour,
            "topCamera": top_camera
        },
        "timeSeries": time_series,
        "hourly": hourly_stats,
        "cameraStats": camera_stats
    }


def save_detection(detection_data):
    """Save a single detection to database"""
    import sqlite3
    from datetime import datetime
    from pathlib import Path
    
    db_path = Path(__file__).parent / 'predictsafe.db'
    conn = sqlite3.connect(str(db_path))
    cursor = conn.cursor()
    
    try:
        cursor.execute('''
            INSERT INTO detections 
            (type, confidence, risk_level, severity, fire_area, growth_rate, screenshot_path, timestamp, camera)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            detection_data.get('det_type', 'unknown'),
            detection_data.get('confidence', 0),
            detection_data.get('risk_level', 'SAFE'),
            detection_data.get('severity', 0),
            0.0,
            0.0,
            detection_data.get('screenshot_path', ''),
            datetime.now().isoformat(),
            'CAM-01 · Warehouse A'
        ))
        conn.commit()
    except Exception as e:
        print(f"Error saving detection: {e}")
    finally:
        conn.close()

def get_detections(limit=100):
    """Get detection history"""
    import sqlite3
    from pathlib import Path
    
    db_path = Path(__file__).parent / 'predictsafe.db'
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    try:
        cursor.execute('''
            SELECT * FROM detections 
            ORDER BY timestamp DESC 
            LIMIT ?
        ''', (limit,))
        
        results = []
        for row in cursor.fetchall():
            d = dict(row)
            # Ensure det_type is populated for compatibility with tutorial steps
            if 'type' in d and 'det_type' not in d:
                d['det_type'] = d['type']
            results.append(d)
    except Exception as e:
        print(f"Error getting detections: {e}")
        results = []
    finally:
        conn.close()
    
    return results

def get_analytics():
    """Get analytics for dashboard"""
    import sqlite3
    from datetime import datetime, timedelta
    from pathlib import Path
    
    db_path = Path(__file__).parent / 'predictsafe.db'
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    try:
        # 1. KPI Totals
        cursor.execute("SELECT COUNT(*) as total_alerts FROM detections")
        total_alerts = cursor.fetchone()['total_alerts']
        
        cursor.execute("SELECT COUNT(*) as fire_count FROM detections WHERE type = 'fire'")
        fire_count = cursor.fetchone()['fire_count']
        
        cursor.execute("SELECT COUNT(*) as smoke_count FROM detections WHERE type = 'smoke'")
        smoke_count = cursor.fetchone()['smoke_count']
        
        cursor.execute("SELECT AVG(severity) as avg_severity FROM detections")
        avg_severity = cursor.fetchone()['avg_severity'] or 0.0
        
        cursor.execute("SELECT MAX(growth_rate) as max_g FROM detections")
        max_growth = cursor.fetchone()['max_g'] or 0.0
        
        cursor.execute("SELECT COUNT(*) as critical_count FROM detections WHERE risk_level = 'CRITICAL'")
        critical_count = cursor.fetchone()['critical_count']
        
        cursor.execute("SELECT AVG(confidence) as avg_conf FROM detections")
        avg_conf = cursor.fetchone()['avg_conf'] or 0.90
        
        # Time window totals (Today, Week, Month)
        now = datetime.now()
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        week_start = (now - timedelta(days=7)).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        month_start = (now - timedelta(days=30)).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE timestamp >= ?", (today_start,))
        today_count = cursor.fetchone()['c']
        
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE timestamp >= ?", (week_start,))
        week_count = cursor.fetchone()['c']
        
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE timestamp >= ?", (month_start,))
        month_count = cursor.fetchone()['c']
        
        # 2. Daily Time-Series Trend (for AreaChart) - last 14 days
        time_series = []
        for d in range(13, -1, -1):
            target_day = now - timedelta(days=d)
            day_str_iso_start = target_day.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
            day_str_iso_end = target_day.replace(hour=23, minute=59, second=59, microsecond=999999).isoformat()
            
            cursor.execute("SELECT COUNT(*) as c FROM detections WHERE type='fire' AND timestamp BETWEEN ? AND ?", (day_str_iso_start, day_str_iso_end))
            fire_d = cursor.fetchone()['c']
            
            cursor.execute("SELECT COUNT(*) as c FROM detections WHERE type='smoke' AND timestamp BETWEEN ? AND ?", (day_str_iso_start, day_str_iso_end))
            smoke_d = cursor.fetchone()['c']
            
            cursor.execute("SELECT MAX(growth_rate) as max_g FROM detections WHERE timestamp BETWEEN ? AND ?", (day_str_iso_start, day_str_iso_end))
            growth_d = cursor.fetchone()['max_g'] or 0.0
            
            time_series.append({
                "date": target_day.strftime("%b %d"),
                "fire": fire_d,
                "smoke": smoke_d,
                "growth": round(growth_d, 2)
            })
            
        # 3. Peak Detection Hour Calculation
        cursor.execute("""
            SELECT strftime('%H', timestamp) as hr, COUNT(*) as cnt 
            from detections 
            group by hr 
            order by cnt desc 
            limit 1
        """)
        peak_row = cursor.fetchone()
        peak_hour = "N/A"
        if peak_row:
            hr = int(peak_row['hr'])
            peak_hour = f"{hr:02d}:00 – {(hr+2)%24:02d}:00"
            
        # 4. Hourly Distribution (by 24h)
        hourly_stats = []
        for h in range(24):
            cursor.execute("SELECT COUNT(*) as c FROM detections WHERE CAST(strftime('%H', timestamp) as INTEGER) = ?", (h,))
            h_cnt = cursor.fetchone()['c']
            hourly_stats.append({
                "hour": f"{h:02d}:00",
                "alerts": h_cnt
            })
    
        # 5. Camera Breakdown
        CAMERAS = [
            "CAM-01 · Warehouse A",
            "CAM-02 · Loading Bay",
            "CAM-03 · Server Room",
            "CAM-04 · Kitchen",
            "CAM-05 · Parking Lot",
            "CAM-06 · Roof Access",
        ]
        camera_stats = []
        for cam in CAMERAS:
            cam_short = cam.split(" · ")[0]
            cursor.execute("SELECT COUNT(*) as c FROM detections WHERE camera = ?", (cam,))
            cam_count = cursor.fetchone()['c']
            camera_stats.append({
                "camera": cam_short,
                "detections": cam_count
            })
        
        # Find top camera by detection count
        top_camera = "N/A"
        if camera_stats:
            top_cam = max(camera_stats, key=lambda x: x["detections"])
            for cam in CAMERAS:
                if cam.startswith(top_cam["camera"]):
                    top_camera = cam
                    break
        
        # Trend (last 20 for simple format)
        cursor.execute('''
            SELECT timestamp, severity FROM detections 
            ORDER BY timestamp DESC 
            LIMIT 20
        ''')
        trend = [{'timestamp': r[0], 'severity': r[1]} for r in cursor.fetchall()]
        trend.reverse()
        
    except Exception as e:
        print(f"Error getting analytics: {e}")
        total_alerts = fire_count = smoke_count = 0
        avg_severity = max_growth = critical_count = today_count = week_count = month_count = 0
        avg_conf = 0.90
        peak_hour = "N/A"
        top_camera = "N/A"
        time_series = []
        hourly_stats = []
        camera_stats = []
        trend = []
    finally:
        conn.close()
    
    return {
        # Simplified format compatibility
        'total_detections': total_alerts,
        'fire_count': fire_count,
        'smoke_count': smoke_count,
        'avg_severity': float(avg_severity),
        'trend': trend,
        # Advanced format compatibility
        "totals": {
            "total": total_alerts,
            "fire": fire_count,
            "smoke": smoke_count,
            "today": today_count,
            "week": week_count,
            "month": month_count,
            "avgSeverity": round(avg_severity, 1),
            "maxGrowthRate": round(max_growth, 2),
            "criticalAlertsCount": critical_count,
            "avgConfidence": round(avg_conf, 2),
            "peakHour": peak_hour,
            "topCamera": top_camera
        },
        "timeSeries": time_series,
        "hourly": hourly_stats,
        "cameraStats": camera_stats
    }
