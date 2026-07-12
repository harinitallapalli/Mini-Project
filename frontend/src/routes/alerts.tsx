import { createFileRoute } from "@tanstack/react-router";
import { Eye, Download, Trash2, Filter, Flame, Cloud, Search } from "lucide-react";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/alerts")({
  head: () => ({ meta: [{ title: "Alerts History · PredictSafe Fire & Smoke Monitor" }] }),
  component: AlertsPage,
});

interface DetectionLog {
  id: number;
  camera_id: number;
  camera_name: string;
  type: string;
  confidence: number;
  risk_level: string;
  severity: number;
  fire_area: number;
  smoke_area: number;
  growth_rate: number;
  timestamp: string;
  screenshot_path: string;
  smoke_size: string;
  smoke_density: string;
  smoke_persistence: number;
  smoke_duration: number;
  hazard_probability: number;
  spread_trend: string;
}

interface CameraItem {
  id: number;
  name: string;
}

function AlertsPage() {
  const [alerts, setAlerts] = useState<DetectionLog[]>([]);
  const [cameras, setCameras] = useState<CameraItem[]>([]);
  const [type, setType] = useState<"all" | "fire" | "smoke">("all");
  const [cam, setCam] = useState("all");
  const [q, setQ] = useState("");

  const fetchAlerts = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/detections?limit=150");
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
      }
    } catch (err) {
      console.error("Error loading detections history:", err);
    }
  };

  const fetchCameras = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/cameras");
      if (res.ok) {
        const data = await res.json();
        setCameras(data);
      }
    } catch (err) {
      console.error("Error loading cameras:", err);
    }
  };

  useEffect(() => {
    fetchAlerts();
    fetchCameras();

    // Setup live socket updates
    const ws = new WebSocket("ws://localhost:8000/api/ws");
    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.event === "detection_update") {
          // If there is an active alert logged, refetch history to update the table immediately
          if (payload.data.risk !== "SAFE") {
            fetchAlerts();
          }
        }
      } catch (err) {
        console.error("Error on WebSocket update inside alerts page:", err);
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  const filtered = alerts.filter((a) => {
    const formattedId = `ALT-${a.id.toString().padStart(5, "0")}`;
    const cameraStr = a.camera_name || "Unknown Camera";

    const matchesType = type === "all" || a.type.toLowerCase() === type;
    const matchesCamera = cam === "all" || cameraStr === cam;
    const matchesQuery =
      q === "" ||
      formattedId.toLowerCase().includes(q.toLowerCase()) ||
      cameraStr.toLowerCase().includes(q.toLowerCase());

    return matchesType && matchesCamera && matchesQuery;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Alerts History</h1>
        <p className="text-sm text-muted-foreground">
          Complete log of past detections across all cameras.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-card">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search alert ID or camera…"
            className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as "all" | "fire" | "smoke")}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
        >
          <option value="all">All Types</option>
          <option value="fire">Fire</option>
          <option value="smoke">Smoke</option>
        </select>
        <select
          value={cam}
          onChange={(e) => setCam(e.target.value)}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
        >
          <option value="all">All Cameras</option>
          {cameras.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                {[
                  "Alert ID",
                  "Type",
                  "Confidence",
                  "Camera",
                  "Hazard Prob",
                  "Severity",
                  "Risk Level",
                  "Snapshot",
                  "Date/Time",
                  "",
                ].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((a) => {
                const dateObj = new Date(a.timestamp);
                const dateStr = isNaN(dateObj.getTime()) ? "N/A" : dateObj.toLocaleDateString();
                const timeStr = isNaN(dateObj.getTime())
                  ? "N/A"
                  : dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                const cameraStr = a.camera_name || "Unknown Camera";
                const fireFallbacks = [
                  "https://images.unsplash.com/photo-1486915309851-b0cc1f8a0084?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1534490608-8cec53d9f5f9?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1516912481808-3406841bd33c?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1476611338391-6f395a0dd82e?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1542601906897-3fd31dab9e2e?w=600&h=400&fit=crop&q=70",
                ];
                const smokeFallbacks = [
                  "https://images.unsplash.com/photo-1561121290-c4f5b9c6a5fc?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1521747116042-5a810fda9664?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1462275646964-a0e3386b89fa?w=600&h=400&fit=crop&q=70",
                  "https://images.unsplash.com/photo-1469057350483-aee2f29c8e47?w=600&h=400&fit=crop&q=70",
                ];
                const pool = a.type === "fire" ? fireFallbacks : smokeFallbacks;
                const fallbackThumbnail = pool[a.id % pool.length];

                return (
                  <tr key={a.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      ALT-{a.id.toString().padStart(5, "0")}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium",
                          a.type === "fire"
                            ? "bg-primary/10 text-primary"
                            : "bg-[color:var(--smoke)]/10 text-[color:var(--smoke)]",
                        )}
                      >
                        {a.type === "fire" ? (
                          <Flame className="h-3 w-3" />
                        ) : (
                          <Cloud className="h-3 w-3" />
                        )}
                        <span className="capitalize">{a.type}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">{(a.confidence * 100).toFixed(0)}%</td>
                    <td className="px-4 py-3 font-medium">{cameraStr}</td>
                    <td
                      className="px-4 py-3 font-mono font-semibold"
                      style={{ color: a.hazard_probability > 50 ? "var(--fire)" : "inherit" }}
                    >
                      {(a.hazard_probability || 0).toFixed(0)}%
                    </td>
                    <td className="px-4 py-3 font-mono">{a.severity}/100</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider",
                          a.risk_level === "CRITICAL" && "bg-red-500/10 text-red-500",
                          a.risk_level === "DANGER" && "bg-orange-500/10 text-orange-500",
                          a.risk_level === "WARNING" && "bg-yellow-500/10 text-yellow-600",
                          a.risk_level === "SAFE" && "bg-green-500/10 text-green-500",
                        )}
                      >
                        {a.risk_level}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <img
                        src={a.screenshot_path || fallbackThumbnail}
                        alt=""
                        className="h-10 w-16 rounded object-cover shadow-card"
                      />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {dateStr} · {timeStr}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <a
                          href={a.screenshot_path || fallbackThumbnail}
                          target="_blank"
                          rel="noreferrer"
                          className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <Eye className="h-4 w-4" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No alerts match the selected criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span>
            Showing {filtered.length} of {alerts.length} alerts
          </span>
        </div>
      </div>
    </div>
  );
}
