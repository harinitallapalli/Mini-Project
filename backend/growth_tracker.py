import time
from typing import Dict, List, Any

class GrowthTracker:
    def __init__(self):
        self.fire_history: List[Dict[str, Any]] = []
        self.smoke_history: List[Dict[str, Any]] = []
        self.previous_fire_area = 0.0
        self.previous_smoke_area = 0.0

    def update_areas(self, current_fire_area: float, current_smoke_area: float) -> Dict[str, Any]:
        """
        Updates the tracker with the current fire & smoke areas.
        Returns a dict containing fire growth, smoke growth, and spread trend.
        """
        # Fire growth calculation
        if self.previous_fire_area == 0.0:
            fire_growth = 0.0
        else:
            fire_growth = ((current_fire_area - self.previous_fire_area) / self.previous_fire_area) * 100.0
        fire_growth = round(fire_growth, 2)
        
        # Smoke growth calculation
        if self.previous_smoke_area == 0.0:
            smoke_growth = 0.0
        else:
            smoke_growth = ((current_smoke_area - self.previous_smoke_area) / self.previous_smoke_area) * 100.0
        smoke_growth = round(smoke_growth, 2)

        # Spread trend determination
        if current_fire_area == 0.0 and self.previous_fire_area > 0.0:
            spread_trend = "CONTAINED"
        elif current_fire_area > 0.0:
            if fire_growth > 10.0:
                spread_trend = "EXPANDING"
            elif fire_growth < -10.0:
                spread_trend = "SHRINKING"
            else:
                spread_trend = "STABLE"
        else:
            # If no fire currently, but smoke is present
            if current_smoke_area > 0.0:
                if smoke_growth > 10.0:
                    spread_trend = "EXPANDING"
                elif smoke_growth < -10.0:
                    spread_trend = "SHRINKING"
                else:
                    spread_trend = "STABLE"
            else:
                spread_trend = "STABLE"

        timestamp = time.time()
        self.fire_history.append({
            "timestamp": timestamp,
            "area": current_fire_area,
            "growth_rate": fire_growth
        })
        self.smoke_history.append({
            "timestamp": timestamp,
            "area": current_smoke_area,
            "growth_rate": smoke_growth
        })

        self.previous_fire_area = current_fire_area
        self.previous_smoke_area = current_smoke_area

        return {
            "fire_growth": fire_growth,
            "smoke_growth": smoke_growth,
            "spread_trend": spread_trend
        }

    def reset(self):
        self.fire_history = []
        self.smoke_history = []
        self.previous_fire_area = 0.0
        self.previous_smoke_area = 0.0
