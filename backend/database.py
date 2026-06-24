import sqlite3
import os
import time
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "predictsafe.db")

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Create detections table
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
            screenshot_path TEXT
        )
    """)
    conn.commit()
    
    # Check if we need to seed the database with mock records for dashboard charts
    cursor.execute("SELECT COUNT(*) as count FROM detections")
    row = cursor.fetchone()
    if row['count'] == 0:
        print("Seeding SQLite database with historical mock detection data...")
        # Let's seed 40 mock detections over the past 14 days
        import random
        cameras = [
            "CAM-01 · Warehouse A",
            "CAM-02 · Loading Bay",
            "CAM-03 · Server Room",
            "CAM-04 · Kitchen",
            "CAM-05 · Parking Lot",
            "CAM-06 · Roof Access",
        ]
        
        now = datetime.now()
        for i in range(50):
            # Distribute alerts over past 14 days
            days_ago = random.randint(0, 13)
            hours_ago = random.randint(0, 23)
            mins_ago = random.randint(0, 59)
            alert_time = now - timedelta(days=days_ago, hours=hours_ago, minutes=mins_ago)
            timestamp_str = alert_time.isoformat()
            
            det_type = "fire" if random.random() > 0.6 else "smoke"
            confidence = round(random.uniform(0.75, 0.98), 2)
            
            # Setup realistic area & growth rate
            fire_area = round(random.uniform(1500, 45000), 2) if det_type == "fire" else 0.0
            growth_rate = round(random.uniform(-10.0, 45.0), 2) if det_type == "fire" else 0.0
            
            # Risk assessment rules
            if det_type == "smoke":
                risk_level = "WARNING"
                severity = random.randint(25, 45)
            elif growth_rate > 30.0:
                risk_level = "CRITICAL"
                severity = random.randint(75, 95)
            else:
                risk_level = "DANGER"
                severity = random.randint(50, 70)
                
            # Placeholders or unsplash thumbnails for seed data
            thumbnail = (
                "https://images.unsplash.com/photo-1486915309851-b0cc1f8a0084?w=600&h=400&fit=crop&q=70"
                if det_type == "fire"
                else "https://images.unsplash.com/photo-1561121290-c4f5b9c6a5fc?w=600&h=400&fit=crop&q=70"
            )
            
            cursor.execute("""
                INSERT INTO detections (type, confidence, risk_level, severity, fire_area, growth_rate, timestamp, screenshot_path)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (det_type, confidence, risk_level, severity, fire_area, growth_rate, timestamp_str, thumbnail))
            
        conn.commit()
        print("Database seeding completed.")
        
    conn.close()

def add_detection(det_type: str, confidence: float, risk_level: str, severity: int, fire_area: float, growth_rate: float, screenshot_path: str = None) -> int:
    conn = get_db_connection()
    cursor = conn.cursor()
    timestamp_str = datetime.now().isoformat()
    cursor.execute("""
        INSERT INTO detections (type, confidence, risk_level, severity, fire_area, growth_rate, timestamp, screenshot_path)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (det_type.lower(), confidence, risk_level, severity, fire_area, growth_rate, timestamp_str, screenshot_path))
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

    # 5. Camera Breakdown (For simulated/seed cameras, distribute values realistically)
    cameras = ["CAM-01", "CAM-02", "CAM-03", "CAM-04", "CAM-05", "CAM-06"]
    camera_stats = []
    import random
    random.seed(42) # keeps breakdown consistent
    for idx, cam in enumerate(cameras):
        # We simulate the breakdown of detections per camera using total_alerts
        fraction = [0.35, 0.25, 0.15, 0.10, 0.10, 0.05][idx]
        camera_stats.append({
            "camera": cam,
            "detections": int(total_alerts * fraction) + random.randint(0, 2)
        })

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
            "topCamera": "CAM-02 · Loading Bay"
        },
        "timeSeries": time_series,
        "hourly": hourly_stats,
        "cameraStats": camera_stats
    }
