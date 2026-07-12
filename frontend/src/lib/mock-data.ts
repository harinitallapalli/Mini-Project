export type DetectionType = "fire" | "smoke";

export interface Alert {
  id: string;
  type: DetectionType;
  confidence: number;
  camera: string;
  date: string;
  time: string;
  status: "active" | "resolved" | "investigating";
  thumbnail: string;
}

export const cameras = [
  "CAM-01 · Warehouse A",
  "CAM-02 · Loading Bay",
  "CAM-03 · Server Room",
  "CAM-04 · Kitchen",
  "CAM-05 · Parking Lot",
  "CAM-06 · Roof Access",
];

const seed = (n: number) => {
  const x = Math.sin(n) * 10000;
  return x - Math.floor(x);
};

export const alerts: Alert[] = Array.from({ length: 28 }).map((_, i) => {
  const type: DetectionType = seed(i + 1) > 0.55 ? "smoke" : "fire";
  const cam = cameras[Math.floor(seed(i + 11) * cameras.length)];
  const conf = 0.78 + seed(i + 21) * 0.22;
  const day = Math.floor(seed(i + 31) * 14);
  const d = new Date();
  d.setDate(d.getDate() - day);
  d.setHours(Math.floor(seed(i + 41) * 24), Math.floor(seed(i + 51) * 60));
  const statuses: Alert["status"][] = ["active", "investigating", "resolved", "resolved"];
  return {
    id: `ALT-${(2480 + i).toString().padStart(5, "0")}`,
    type,
    confidence: Math.round(conf * 100) / 100,
    camera: cam,
    date: d.toLocaleDateString(),
    time: d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    status: statuses[Math.floor(seed(i + 61) * statuses.length)],
    thumbnail:
      type === "fire"
        ? `https://images.unsplash.com/photo-1486915309851-b0cc1f8a0084?w=600&h=400&fit=crop&q=70`
        : `https://images.unsplash.com/photo-1561121290-c4f5b9c6a5fc?w=600&h=400&fit=crop&q=70`,
  };
});

export const timeSeries = Array.from({ length: 14 }).map((_, i) => {
  const d = new Date();
  d.setDate(d.getDate() - (13 - i));
  return {
    date: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    fire: Math.round(2 + seed(i + 100) * 12),
    smoke: Math.round(4 + seed(i + 200) * 18),
  };
});

export const hourly = Array.from({ length: 24 }).map((_, h) => ({
  hour: `${h.toString().padStart(2, "0")}:00`,
  alerts: Math.round(1 + seed(h + 5) * 14),
}));

export const cameraStats = cameras.map((c, i) => ({
  camera: c.split(" · ")[0],
  detections: Math.round(8 + seed(i + 9) * 40),
}));

export const totals = {
  total: alerts.length + 134,
  fire: alerts.filter((a) => a.type === "fire").length + 41,
  smoke: alerts.filter((a) => a.type === "smoke").length + 93,
  today: 7,
  week: 38,
  month: 162,
  avgConfidence: 0.91,
  peakHour: "14:00 – 16:00",
  topCamera: "CAM-02 · Loading Bay",
};
