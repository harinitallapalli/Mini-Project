import time
from typing import Dict, List, Any

class GrowthTracker:
    def __init__(self):
        self.area_history: List[Dict[str, Any]] = []
        self.previous_area = 0.0

    def update_area(self, current_area: float) -> float:
        """
        Updates the tracker with the current area and returns the growth rate percentage.
        """
        # If there is no previous area, growth rate is 0
        if self.previous_area == 0.0:
            growth_rate = 0.0
        else:
            growth_rate = ((current_area - self.previous_area) / self.previous_area) * 100.0
        
        # Round to 2 decimal places
        growth_rate = round(growth_rate, 2)
        
        self.area_history.append({
            "timestamp": time.time(),
            "area": current_area,
            "growth_rate": growth_rate
        })
        
        # Keep track of previous area (only if current_area is greater than 0, 
        # or we update it always. If we update it always, area drops to 0 when fire disappears.
        # Let's update it always to reflect real-time frame changes.)
        self.previous_area = current_area
        return growth_rate

    def get_history(self) -> List[Dict[str, Any]]:
        return self.area_history

    def get_latest_growth_rate(self) -> float:
        if self.area_history:
            return self.area_history[-1]["growth_rate"]
        return 0.0

    def reset(self):
        self.area_history = []
        self.previous_area = 0.0
