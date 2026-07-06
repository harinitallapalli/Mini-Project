def calculate_risk(
    has_fire: bool,
    has_smoke: bool,
    confidence: float,
    fire_area: float,
    smoke_area: float,
    growth_rate: float,
    smoke_persistence: int = 0,
    smoke_duration: float = 0.0
) -> dict:
    """
    Evaluates hazard probability, risk level, and severity score based on
    fire/smoke presence, areas, growth rate, smoke persistence, and confidence.
    
    Returns:
        dict containing:
            risk: "SAFE" | "WARNING" | "DANGER" | "CRITICAL"
            severity: 0 - 100
            hazard_probability: 0.0 - 100.0
            smoke_size: "NONE" | "SMALL" | "MEDIUM" | "LARGE"
            smoke_density: "NONE" | "LOW" | "MEDIUM" | "HIGH"
    """
    if not has_fire and not has_smoke:
        return {
            "risk": "SAFE",
            "severity": 0,
            "hazard_probability": 0.0,
            "smoke_size": "NONE",
            "smoke_density": "NONE"
        }
    
    # Calculate smoke characteristics
    if has_smoke:
        if smoke_area < 5000:
            smoke_size = "SMALL"
        elif smoke_area < 25000:
            smoke_size = "MEDIUM"
        else:
            smoke_size = "LARGE"
            
        if confidence < 0.6:
            smoke_density = "LOW"
        elif confidence < 0.8:
            smoke_density = "MEDIUM"
        else:
            smoke_density = "HIGH"
    else:
        smoke_size = "NONE"
        smoke_density = "NONE"

    # 1. Calculate Hazard Probability (0 - 100%)
    prob = 0.0
    if has_fire:
        # Base probability for fire
        prob += 40.0 + (confidence * 20.0)  # Up to 60%
        # Fire Area factor
        prob += min(fire_area / 50000.0, 1.0) * 15.0  # Up to 15%
        # Fire growth rate factor
        if growth_rate > 0.0:
            prob += min(growth_rate / 40.0, 1.0) * 10.0  # Up to 10%
    else:
        # Base probability for smoke only
        prob += 10.0 + (confidence * 20.0)  # Up to 30%
        
    # Smoke Area factor
    if has_smoke:
        prob += min(smoke_area / 75000.0, 1.0) * 10.0  # Up to 10%
        # Smoke duration factor
        prob += min(smoke_duration / 60.0, 1.0) * 5.0  # Up to 5%
        
    # Both fire and smoke nearby
    if has_fire and has_smoke:
        prob += 10.0  # Up to 10% extra if both are detected

    hazard_probability = min(100.0, max(0.0, round(prob, 2)))

    # 2. Calculate Severity Score and Risk Level
    if not has_fire:
        # WARNING: Smoke only. Severity ranges from 10 to 45.
        severity_val = 10.0 + (hazard_probability * 0.7) + min(smoke_duration / 10.0, 5.0)
        severity = min(45, max(10, int(round(severity_val))))
        risk = "WARNING"
    else:
        # Fire detected. Risk is DANGER or CRITICAL
        # CRITICAL conditions: high growth rate (> 15%) or extremely high hazard probability (> 75%)
        if growth_rate > 15.0 or hazard_probability > 75.0:
            risk = "CRITICAL"
            severity_val = 76.0 + ((hazard_probability - 50.0) / 50.0) * 24.0
            severity = min(100, max(76, int(round(severity_val))))
        else:
            risk = "DANGER"
            severity_val = 46.0 + (hazard_probability / 100.0) * 29.0
            severity = min(75, max(46, int(round(severity_val))))

    return {
        "risk": risk,
        "severity": severity,
        "hazard_probability": hazard_probability,
        "smoke_size": smoke_size,
        "smoke_density": smoke_density
    }
