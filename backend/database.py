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
    
    # Enable foreign keys
    cursor.execute("PRAGMA foreign_keys = ON")
    
    # Create cameras table if it doesn't exist
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS cameras (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            source TEXT NOT NULL,
            type TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'IDLE',
            added_at TEXT NOT NULL
        )
    """)
    
    # Create detections table if it doesn't exist (original basic schema)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS detections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            camera_name TEXT NOT NULL,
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
    
    # Check current columns of detections table to migrate dynamically if needed
    cursor.execute("PRAGMA table_info(detections)")
    existing_cols = {row[1] for row in cursor.fetchall()}
    
    new_cols = [
        ("camera_id", "INTEGER REFERENCES cameras(id) ON DELETE SET NULL"),
        ("smoke_area", "REAL NOT NULL DEFAULT 0.0"),
        ("smoke_size", "TEXT"),
        ("smoke_density", "TEXT"),
        ("smoke_persistence", "INTEGER DEFAULT 0"),
        ("smoke_duration", "REAL DEFAULT 0.0"),
        ("hazard_probability", "REAL DEFAULT 0.0"),
        ("spread_trend", "TEXT DEFAULT 'STABLE'")
    ]
    
    for col_name, col_type in new_cols:
        if col_name not in existing_cols:
            print(f"Migrating database: Adding column '{col_name}' to detections table...")
            cursor.execute(f"ALTER TABLE detections ADD COLUMN {col_name} {col_type}")
            
    conn.commit()
    
    # Migrate database from residential to industrial if Kitchen camera is present
    cursor.execute("SELECT COUNT(*) as count FROM cameras WHERE name = 'Kitchen'")
    if cursor.fetchone()['count'] > 0:
        print("Migrating database from residential to industrial factory cameras...")
        cursor.execute("DELETE FROM detections")
        cursor.execute("DELETE FROM cameras")
        conn.commit()
    
    # Seed default cameras if table is empty
    cursor.execute("SELECT COUNT(*) as count FROM cameras")
    if cursor.fetchone()['count'] == 0:
        print("Seeding default factory cameras...")
        default_cameras = [
            ("Electrical Control Room", "0", "electrical", "ACTIVE"),
            ("Main Gate", "simulated", "office", "IDLE"),
            ("Administration Office", "simulated", "office", "IDLE"),
            ("Production Line A", "simulated", "production", "IDLE"),
            ("Production Line B", "simulated", "production", "IDLE"),
            ("Raw Material Warehouse", "simulated", "warehouse", "IDLE"),
            ("Loading Dock", "simulated", "warehouse", "IDLE"),
            ("Chemical Storage", "simulated", "storage", "IDLE"),
            ("Generator Room", "simulated", "electrical", "IDLE"),
        ]
        now_str = datetime.now().isoformat()
        for name, src, cam_type, status in default_cameras:
            cursor.execute("""
                INSERT INTO cameras (name, source, type, status, added_at)
                VALUES (?, ?, ?, ?, ?)
            """, (name, src, cam_type, status, now_str))
        conn.commit()

    # Seed mock detections if detections table is empty
    cursor.execute("SELECT COUNT(*) as count FROM detections")
    if cursor.fetchone()['count'] == 0:
        print("Seeding SQLite database with historical mock detection data for factory...")
        # Get the seeded cameras
        cursor.execute("SELECT id, name FROM cameras")
        cams = [dict(row) for row in cursor.fetchall()]
        
        import random
        now = datetime.now()
        
        # Let's seed 60 mock detections over the past 14 days
        for i in range(60):
            days_ago = random.randint(0, 13)
            hours_ago = random.randint(0, 23)
            mins_ago = random.randint(0, 59)
            alert_time = now - timedelta(days=days_ago, hours=hours_ago, minutes=mins_ago)
            timestamp_str = alert_time.isoformat()
            
            selected_cam = random.choice(cams)
            det_type = "fire" if random.random() > 0.6 else "smoke"
            confidence = round(random.uniform(0.72, 0.98), 2)
            
            # Setup realistic fire/smoke area
            if det_type == "fire":
                fire_area = round(random.uniform(1500, 35000), 2)
                smoke_area = round(random.uniform(3000, 50000), 2)
                growth_rate = round(random.uniform(-5.0, 40.0), 2)
                smoke_size = "MEDIUM" if smoke_area < 25000 else "LARGE"
                smoke_density = "MEDIUM" if confidence < 0.85 else "HIGH"
                smoke_persistence = random.randint(10, 120)
                smoke_duration = round(random.uniform(5.0, 180.0), 2)
                spread_trend = "EXPANDING" if growth_rate > 10.0 else ("SHRINKING" if growth_rate < -5.0 else "STABLE")
                
                # Hazard & severity calculation
                hazard_probability = min(100.0, round(confidence * 40.0 + (fire_area/35000.0)*20.0 + (smoke_area/50000.0)*10.0 + max(0.0, growth_rate/40.0)*20.0 + 10.0, 2))
            else:
                fire_area = 0.0
                smoke_area = round(random.uniform(800, 25000), 2)
                growth_rate = 0.0
                smoke_size = "SMALL" if smoke_area < 5000 else "MEDIUM"
                smoke_density = "LOW" if confidence < 0.8 else "MEDIUM"
                smoke_persistence = random.randint(5, 60)
                smoke_duration = round(random.uniform(2.0, 90.0), 2)
                spread_trend = "STABLE"
                hazard_probability = min(100.0, round(confidence * 20.0 + (smoke_area/25000.0)*10.0 + 10.0, 2))

            # Risk and severity mapping
            if det_type == "smoke":
                risk_level = "WARNING"
                severity = random.randint(15, 45)
            elif growth_rate > 25.0:
                risk_level = "CRITICAL"
                severity = random.randint(76, 98)
            else:
                risk_level = "DANGER"
                severity = random.randint(46, 75)
                
            thumbnail = (
                "https://images.unsplash.com/photo-1486915309851-b0cc1f8a0084?w=600&h=400&fit=crop&q=70"
                if det_type == "fire"
                else "https://images.unsplash.com/photo-1561121290-c4f5b9c6a5fc?w=600&h=400&fit=crop&q=70"
            )
            
            cursor.execute("""
                INSERT INTO detections (
                    camera_id, camera_name, type, confidence, risk_level, severity, 
                    fire_area, smoke_area, growth_rate, timestamp, screenshot_path,
                    smoke_size, smoke_density, smoke_persistence, smoke_duration, 
                    hazard_probability, spread_trend
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                selected_cam["id"], selected_cam["name"], det_type, confidence, risk_level, severity,
                fire_area, smoke_area, growth_rate, timestamp_str, thumbnail,
                smoke_size, smoke_density, smoke_persistence, smoke_duration,
                hazard_probability, spread_trend
            ))
            
        conn.commit()
        print("Database seeding completed.")
        
    # Create users table if it doesn't exist
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            fullname TEXT NOT NULL,
            email TEXT NOT NULL,
            role TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'ACTIVE',
            added_at TEXT NOT NULL
        )
    """)
    conn.commit()

    # Seed default operators and administrators
    cursor.execute("SELECT COUNT(*) as count FROM users")
    if cursor.fetchone()['count'] == 0:
        print("Seeding default operators and administrators...")
        default_users = [
            ("alex_kim", "Alex Kim", "alex.kim@predictsafe.co", "Operator", "ACTIVE"),
            ("sarah_j", "Sarah Jenkins", "sarah.j@predictsafe.co", "Administrator", "ACTIVE"),
            ("mike_r", "Mike Ramirez", "mike.r@predictsafe.co", "Supervisor", "ACTIVE"),
        ]
        now_str = datetime.now().isoformat()
        for username, fullname, email, role, status in default_users:
            cursor.execute("""
                INSERT INTO users (username, fullname, email, role, status, added_at)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (username, fullname, email, role, status, now_str))
        conn.commit()
        
    conn.close()

# User CRUD functions
def get_db_users():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT id, username, fullname, email, role, status, added_at FROM users ORDER BY id ASC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def add_db_user(username, fullname, email, role, status="ACTIVE"):
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        now_str = datetime.now().isoformat()
        cursor.execute("""
            INSERT INTO users (username, fullname, email, role, status, added_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (username, fullname, email, role, status, now_str))
        conn.commit()
        user_id = cursor.lastrowid
        conn.close()
        return {"id": user_id, "username": username, "fullname": fullname, "email": email, "role": role, "status": status, "added_at": now_str}
    except Exception as e:
        conn.close()
        raise e

def delete_db_user(user_id):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
    conn.commit()
    conn.close()
    return True

# Camera CRUD functions
def get_cameras():
    conn = get_db_connection()
    cursor = conn.cursor()
    # SQL query to fetch cameras alongside aggregated detection stats and the latest active warning/threat status
    cursor.execute("""
        SELECT 
            c.*,
            COALESCE(d_cnt.cnt, 0) as detections,
            COALESCE(d_latest.risk_level, 'SAFE') as risk,
            COALESCE(d_latest.hazard_probability, 0.0) as hazard,
            COALESCE(d_latest.timestamp, 'N/A') as lastDetection,
            COALESCE(d_latest.type, 'N/A') as lastDetectionType
        FROM cameras c
        LEFT JOIN (
            SELECT camera_id, COUNT(*) as cnt 
            FROM detections 
            GROUP BY camera_id
        ) d_cnt ON c.id = d_cnt.camera_id
        LEFT JOIN (
            SELECT d1.*
            FROM detections d1
            INNER JOIN (
                SELECT camera_id, MAX(id) as max_id
                FROM detections
                GROUP BY camera_id
            ) d2 ON d1.id = d2.max_id
        ) d_latest ON c.id = d_latest.camera_id
        ORDER BY c.id ASC
    """)
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def add_camera(name: str, source: str, camera_type: str, status: str = 'IDLE') -> int:
    conn = get_db_connection()
    cursor = conn.cursor()
    added_at = datetime.now().isoformat()
    cursor.execute("""
        INSERT INTO cameras (name, source, type, status, added_at)
        VALUES (?, ?, ?, ?, ?)
    """, (name, source, camera_type, status, added_at))
    new_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return new_id

def delete_camera(camera_id: int):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM cameras WHERE id = ?", (camera_id,))
    conn.commit()
    conn.close()

def update_camera(camera_id: int, name: str, source: str, camera_type: str, status: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        UPDATE cameras
        SET name = ?, source = ?, type = ?, status = ?
        WHERE id = ?
    """, (name, source, camera_type, status, camera_id))
    conn.commit()
    conn.close()

def update_camera_status(camera_id: int, status: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        UPDATE cameras
        SET status = ?
        WHERE id = ?
    """, (status, camera_id))
    conn.commit()
    conn.close()

def get_camera_by_id(camera_id: int):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM cameras WHERE id = ?", (camera_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

# Detection Log functions
def add_detection(
    camera_id: int, camera_name: str, det_type: str, confidence: float, risk_level: str, severity: int, 
    fire_area: float, smoke_area: float, growth_rate: float, screenshot_path: str = None,
    smoke_size: str = None, smoke_density: str = None, smoke_persistence: int = 0, 
    smoke_duration: float = 0.0, hazard_probability: float = 0.0, spread_trend: str = "STABLE"
) -> int:
    conn = get_db_connection()
    cursor = conn.cursor()
    timestamp_str = datetime.now().isoformat()
    cursor.execute("""
        INSERT INTO detections (
            camera_id, camera_name, type, confidence, risk_level, severity, 
            fire_area, smoke_area, growth_rate, timestamp, screenshot_path,
            smoke_size, smoke_density, smoke_persistence, smoke_duration,
            hazard_probability, spread_trend
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        camera_id, camera_name, det_type.lower(), confidence, risk_level, severity,
        fire_area, smoke_area, growth_rate, timestamp_str, screenshot_path,
        smoke_size, smoke_density, smoke_persistence, smoke_duration,
        hazard_probability, spread_trend
    ))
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
    if peak_row and peak_row['hr'] is not None:
        try:
            hr = int(peak_row['hr'])
            peak_hour = f"{hr:02d}:00 – {(hr+2)%24:02d}:00"
        except ValueError:
            pass
        
    # 4. Hourly Distribution (by 24h)
    hourly_stats = []
    for h in range(24):
        cursor.execute("SELECT COUNT(*) as c FROM detections WHERE CAST(strftime('%H', timestamp) as INTEGER) = ?", (h,))
        h_cnt = cursor.fetchone()['c']
        hourly_stats.append({
            "hour": f"{h:02d}:00",
            "alerts": h_cnt
        })

    # 5. Camera Breakdown (Aggregated from DB detections)
    cursor.execute("""
        SELECT camera_name as camera, COUNT(*) as detections 
        FROM detections 
        GROUP BY camera_name 
        ORDER BY detections DESC
    """)
    camera_rows = cursor.fetchall()
    camera_stats = [dict(r) for r in camera_rows]
    
    # If no detections yet, default placeholder
    if not camera_stats:
        camera_stats = [{"camera": "Kitchen", "detections": 0}]

    # Top Camera calculation
    top_camera = "N/A"
    if camera_stats:
        top_camera = camera_stats[0]["camera"]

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
