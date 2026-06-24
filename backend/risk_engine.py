def calculate_risk(
    has_fire: bool,
    has_smoke: bool,
    confidence: float,
    fire_area: float,
    smoke_area: float,
    growth_rate: float
) -> dict:
    """
    Evaluates risk level and dynamic severity score based on fire/smoke presence,
    bounding box sizes, growth rate, and detection confidence.
    
    Risk Level Rules:
    - No detection -> SAFE
    - Smoke Only -> WARNING
    - Fire Detected -> DANGER
    - Fire + Growth > 30% -> CRITICAL
    
    Severity Score (0 - 100):
    - SAFE: 0
    - WARNING: 10 - 50
    - DANGER: 50 - 80
    - CRITICAL: 80 - 100
    """
    if not has_fire and not has_smoke:
        return {
            "risk": "SAFE",
            "severity": 0
        }
    
    if has_smoke and not has_fire:
        # WARNING: Smoke only.
        # Base severity: 20
        # Confidence factor: +20 max
        # Area factor: +10 max
        norm_smoke_area = min(smoke_area / 100000.0, 1.0)  # normalized relative to 100,000 pixels
        severity = 20.0 + (confidence * 20.0) + (norm_smoke_area * 10.0)
        return {
            "risk": "WARNING",
            "severity": min(int(round(severity)), 100)
        }
        
    # Fire is detected (with or without smoke)
    if growth_rate > 30.0:
        # CRITICAL: Fire is expanding rapidly (> 30% growth rate)
        # Base severity: 75
        # Confidence factor: +10 max
        # Area factor: +10 max
        # Growth factor: +5 max
        norm_fire_area = min(fire_area / 100000.0, 1.0)
        norm_growth = min((growth_rate - 30.0) / 100.0, 1.0)
        severity = 75.0 + (confidence * 10.0) + (norm_fire_area * 10.0) + (norm_growth * 5.0)
        return {
            "risk": "CRITICAL",
            "severity": min(int(round(severity)), 100)
        }
    else:
        # DANGER: Fire detected, but growth rate is stable or low
        # Base severity: 50
        # Confidence factor: +15 max
        # Area factor: +15 max
        norm_fire_area = min(fire_area / 100000.0, 1.0)
        severity = 50.0 + (confidence * 15.0) + (norm_fire_area * 15.0)
        return {
            "risk": "DANGER",
            "severity": min(int(round(severity)), 100)
        }
