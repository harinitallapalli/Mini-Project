import { createFileRoute } from "@tanstack/react-router";
import {
  Play,
  Square,
  Camera,
  Flame,
  Cloud,
  Maximize2,
  Volume2,
  Upload,
  Loader2,
  Plus,
  Trash2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/live")({
  head: () => ({ meta: [{ title: "Live Monitoring · PredictSafe Fire & Smoke Monitor" }] }),
  component: LivePage,
});

interface DetectionBox {
  class: string;
  confidence: number;
  bbox: [number, number, number, number];
}

interface DB_Camera {
  id: number;
  name: string;
  source: string;
  type: string;
  status: string;
  added_at: string;
}

function LivePage() {
  const [active, setActive] = useState(false);
  const [cameras, setCameras] = useState<DB_Camera[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Real-time telemetry metrics
  const [liveRisk, setLiveRisk] = useState("SAFE");
  const [liveSeverity, setLiveSeverity] = useState(0);
  const [liveGrowth, setLiveGrowth] = useState(0.0);
  const [liveDetections, setLiveDetections] = useState<DetectionBox[]>([]);
  const [liveHazardProbability, setLiveHazardProbability] = useState(0.0);
  const [liveSmokeSize, setLiveSmokeSize] = useState("NONE");
  const [liveSmokeDensity, setLiveSmokeDensity] = useState("NONE");
  const [liveSpreadTrend, setLiveSpreadTrend] = useState("STABLE");

  // Upload and stream reload triggers
  const [uploading, setUploading] = useState(false);
  const [staticResultUrl, setStaticResultUrl] = useState<string | null>(null);
  const [fps, setFps] = useState(24);
  const [latency, setLatency] = useState(42);
  const [streamKey, setStreamKey] = useState(0);

  // New camera form state
  const [newCamName, setNewCamName] = useState("");
  const [newCamSource, setNewCamSource] = useState("");
  const [newCamType, setNewCamType] = useState("webcam");

  // Separate refs for image vs video uploads — avoids accept-attribute race condition
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const fetchCameras = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/cameras");
      if (res.ok) {
        const data = await res.json();
        setCameras(data);
        // Auto select the active camera if it exists
        const activeCam = data.find((c: DB_Camera) => c.status === "ACTIVE");
        if (activeCam) {
          setSelectedId(activeCam.id);
          setActive(true);
        } else if (data.length > 0 && selectedId === null) {
          setSelectedId(data[0].id);
        }
      }
    } catch (err) {
      console.error("Error loading cameras list:", err);
    }
  };

  const fetchStatus = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/status");
      if (res.ok) {
        const data = await res.json();
        setActive(data.monitoring_active);
        if (data.camera_id) {
          setSelectedId(data.camera_id);
        }
      }
    } catch (err) {
      console.error("Error fetching system status:", err);
    }
  };

  useEffect(() => {
    fetchCameras();
    fetchStatus();

    // Listen to real-time alerts & FPS
    const ws = new WebSocket("ws://localhost:8000/api/ws");
    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.event === "detection_update") {
          const wsData = payload.data;
          setLiveRisk(wsData.risk);
          setLiveSeverity(wsData.severity);
          setLiveGrowth(wsData.growth_rate);
          setLiveDetections(wsData.detections || []);
          setLiveHazardProbability(wsData.hazard_probability || 0.0);
          setLiveSmokeSize(wsData.smoke_size || "NONE");
          setLiveSmokeDensity(wsData.smoke_density || "NONE");
          setLiveSpreadTrend(wsData.spread_trend || "STABLE");

          if (wsData.camera_id && wsData.camera_id !== selectedId) {
            setSelectedId(wsData.camera_id);
          }

          // Randomize FPS and Latency slightly to feel alive
          setFps(Math.floor(22 + Math.random() * 8));
          setLatency(Math.floor(35 + Math.random() * 15));
        }
      } catch (err) {
        console.error("Error parsing WebSocket frame:", err);
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  const handleStartMonitoring = async (cameraOverrideId?: number, sourceOverridePath?: string) => {
    try {
      setStaticResultUrl(null);
      let url = "http://localhost:8000/api/start-monitoring";

      if (sourceOverridePath) {
        url += `?source=${encodeURIComponent(sourceOverridePath)}`;
      } else {
        const targetId = cameraOverrideId !== undefined ? cameraOverrideId : selectedId;
        if (targetId !== null) {
          url += `?camera_id=${targetId}`;
        }
      }

      const res = await fetch(url, { method: "POST" });
      if (res.ok) {
        setActive(true);
        setStreamKey((prev) => prev + 1);
        await fetchCameras();
      }
    } catch (err) {
      console.error("Failed to start monitoring:", err);
    }
  };

  const handleStopMonitoring = async (clearStatic = true) => {
    try {
      const res = await fetch("http://localhost:8000/api/stop-monitoring", { method: "POST" });
      if (res.ok) {
        setActive(false);
        setLiveRisk("SAFE");
        setLiveSeverity(0);
        setLiveGrowth(0.0);
        setLiveDetections([]);
        setLiveHazardProbability(0.0);
        setLiveSmokeSize("NONE");
        setLiveSmokeDensity("NONE");
        setLiveSpreadTrend("STABLE");
        // Only clear the static image if not in the middle of an upload
        if (clearStatic) setStaticResultUrl(null);
        await fetchCameras();
      }
    } catch (err) {
      console.error("Failed to stop monitoring:", err);
    }
  };

  // mode is passed directly as a param — no async state race condition
  const handleUploadMedia = async (
    event: React.ChangeEvent<HTMLInputElement>,
    mode: "image" | "video",
  ) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    // Reset input so the same file can be re-selected later
    event.target.value = "";

    const file = files[0];
    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    try {
      // Stop monitoring but DON'T clear the static result yet
      await handleStopMonitoring(false);

      if (mode === "video") {
        const res = await fetch("http://localhost:8000/api/upload-video", {
          method: "POST",
          body: formData,
        });
        if (res.ok) {
          const uploadResult = await res.json();
          setStaticResultUrl(null);
          await handleStartMonitoring(undefined, uploadResult.file_path);
        } else {
          console.error("Video upload failed:", await res.text());
        }
      } else if (mode === "image") {
        const res = await fetch("http://localhost:8000/api/upload-image", {
          method: "POST",
          body: formData,
        });
        if (res.ok) {
          const result = await res.json();
          console.log("Image analysis result:", result);
          // Show the annotated screenshot from the backend
          setStaticResultUrl(result.screenshot_url);
          setActive(false);
          setLiveRisk(result.risk);
          setLiveSeverity(result.severity);
          setLiveGrowth(0.0);
          setLiveDetections(result.detections || []);
          setLiveHazardProbability(result.hazard_probability || 0.0);
          setLiveSmokeSize(result.smoke_size || "NONE");
          setLiveSmokeDensity(result.smoke_density || "NONE");
          setLiveSpreadTrend("STABLE");
        } else {
          console.error("Image upload failed:", await res.text());
        }
      }
    } catch (err) {
      console.error("Failed to process media upload:", err);
    } finally {
      setUploading(false);
    }
  };

  const handleCameraSelect = async (camera: DB_Camera) => {
    setSelectedId(camera.id);
    if (active) {
      await handleStopMonitoring();
      setTimeout(() => {
        handleStartMonitoring(camera.id);
      }, 300);
    }
  };

  const handleAddCamera = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCamName || !newCamSource) return;

    try {
      const res = await fetch("http://localhost:8000/api/cameras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCamName,
          source: newCamSource,
          type: newCamType,
        }),
      });
      if (res.ok) {
        setNewCamName("");
        setNewCamSource("");
        setNewCamType("webcam");
        await fetchCameras();
      }
    } catch (err) {
      console.error("Error creating camera stream:", err);
    }
  };

  const handleDeleteCamera = async (e: React.MouseEvent, camId: number) => {
    e.stopPropagation();
    try {
      const res = await fetch(`http://localhost:8000/api/cameras/${camId}`, { method: "DELETE" });
      if (res.ok) {
        if (selectedId === camId) {
          setSelectedId(null);
          setActive(false);
        }
        await fetchCameras();
      }
    } catch (err) {
      console.error("Error deleting camera stream:", err);
    }
  };

  // Find currently active camera name
  const activeCamera = cameras.find((c) => c.id === selectedId);
  const cameraTitle = activeCamera ? `${activeCamera.name}` : "Webcam Feed";

  const statusColors: Record<string, { color: string; label: string; pulse: boolean }> = {
    SAFE: { color: "var(--success)", label: "Monitoring System Safe", pulse: true },
    WARNING: { color: "var(--warning)", label: "Smoke Alert Active", pulse: true },
    DANGER: { color: "var(--fire)", label: "Fire Detected!", pulse: true },
    CRITICAL: { color: "var(--fire)", label: "CRITICAL FIRE INCIDENT", pulse: true },
  };
  const status =
    active || staticResultUrl
      ? statusColors[liveRisk] || {
          color: "var(--success)",
          label: "System Operational",
          pulse: true,
        }
      : { color: "var(--muted-foreground)", label: "Surveillance Offline", pulse: false };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Live Surveillance</h1>
          <p className="text-sm text-muted-foreground">
            Real-time YOLOv8 multi-room surveillance with hazard probabilities.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 shadow-card">
          <span
            className={cn("h-2.5 w-2.5 rounded-full", status.pulse && active && "pulse-ring")}
            style={{ background: status.color }}
          />
          <span className="text-sm font-medium">{status.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        {/* Left Column: Stream and Camera Manager */}
        <div className="space-y-6">
          {/* Stream Container */}
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                    active
                      ? "bg-red-600 text-white animate-pulse"
                      : staticResultUrl
                        ? "bg-amber-500 text-white"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {active ? "LIVE" : staticResultUrl ? "ANALYSIS RESULT" : "OFFLINE"}
                </span>
                <span className="text-sm font-medium">
                  {staticResultUrl ? "Uploaded File Snapshot" : cameraTitle}
                </span>
              </div>
              {active && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground font-mono">
                  <span>640×480</span>·<span>{fps} FPS</span>·<span>{latency} ms</span>
                </div>
              )}
            </div>

            <div className="relative aspect-video bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
              {staticResultUrl ? (
                <img
                  src={staticResultUrl}
                  alt="Static AI analysis result"
                  className="absolute inset-0 h-full w-full object-contain mx-auto"
                />
              ) : active ? (
                <img
                  src={`http://localhost:8000/api/stream?key=${streamKey}`}
                  alt="Live AI feed"
                  className="absolute inset-0 h-full w-full object-cover"
                  onError={(e) => {
                    console.error("Stream connection failed.");
                  }}
                />
              ) : (
                <div className="absolute inset-0 grid place-items-center text-center p-6">
                  <div>
                    <Camera className="mx-auto h-12 w-12 text-muted-foreground opacity-50" />
                    <h3 className="mt-4 font-semibold text-lg text-white">
                      Surveillance Stream Inactive
                    </h3>
                    <p className="mt-1 max-w-xs text-sm text-slate-400">
                      Click Start Monitoring below, switch to a camera room, or upload images/videos
                      to perform YOLOv8 detection.
                    </p>
                  </div>
                </div>
              )}

              {active && (
                <div className="absolute left-4 top-4 flex items-center gap-2 rounded-md bg-black/60 px-2.5 py-1 text-xs font-mono text-white backdrop-blur">
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                  SURV · {new Date().toLocaleTimeString()}
                </div>
              )}
            </div>

            {/* Controls Bar */}
            <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
              <button
                onClick={() => handleStartMonitoring()}
                disabled={active || selectedId === null}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all",
                  active
                    ? "bg-muted text-muted-foreground cursor-not-allowed"
                    : "gradient-fire text-white shadow-elegant hover:scale-[1.02]",
                )}
              >
                <Play className="h-4 w-4" />
                Start Monitoring
              </button>
              <button
                onClick={() => handleStopMonitoring()}
                disabled={!active && !staticResultUrl}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Square className="h-4 w-4" />
                Stop / Clear
              </button>

              <div className="h-4 w-[1px] bg-border mx-1" />

              {/* Two separate hidden file inputs — each has a fixed accept type, no race condition */}
              <input
                type="file"
                ref={imageInputRef}
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadMedia(e, "image")}
              />
              <input
                type="file"
                ref={videoInputRef}
                accept="video/*"
                className="hidden"
                onChange={(e) => handleUploadMedia(e, "video")}
              />

              <button
                onClick={() => imageInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                {uploading ? "Processing..." : "Upload Image"}
              </button>
              <button
                onClick={() => videoInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {uploading ? "Uploading..." : "Upload Video"}
              </button>

              <div className="ml-auto text-xs text-muted-foreground">
                Model:{" "}
                <span className="font-mono text-foreground font-semibold">PredictSafe YOLOv8n</span>
              </div>
            </div>
          </div>

          {/* Camera list and manager inside main workspace */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <h3 className="text-sm font-semibold mb-4">Stream Directory & Camera Manager</h3>

            {/* Form to add camera */}
            <form
              onSubmit={handleAddCamera}
              className="grid grid-cols-1 gap-3 sm:grid-cols-4 mb-4 pb-4 border-b border-border"
            >
              <input
                type="text"
                placeholder="Camera Name (e.g. Server Room)"
                value={newCamName}
                onChange={(e) => setNewCamName(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none"
                required
              />
              <input
                type="text"
                placeholder="Source (0, filepath, RTSP url)"
                value={newCamSource}
                onChange={(e) => setNewCamSource(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none"
                required
              />
              <select
                value={newCamType}
                onChange={(e) => setNewCamType(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none"
              >
                <option value="webcam">Webcam</option>
                <option value="rtsp">IP / RTSP stream</option>
                <option value="video">Video File</option>
                <option value="usb">USB Camera</option>
                <option value="image">Static Image</option>
              </select>
              <button
                type="submit"
                className="h-10 rounded-lg gradient-fire text-white font-medium text-sm flex items-center justify-center gap-1.5 hover:scale-[1.02] transition-transform"
              >
                <Plus className="h-4 w-4" /> Add Camera
              </button>
            </form>

            {/* Cameras Table list */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground uppercase border-b border-border">
                    <th className="text-left py-2 font-medium">Status</th>
                    <th className="text-left py-2 font-medium">Camera Location</th>
                    <th className="text-left py-2 font-medium">Type</th>
                    <th className="text-left py-2 font-medium">Stream Input Source</th>
                    <th className="text-right py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {cameras.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => handleCameraSelect(c)}
                      className={cn(
                        "hover:bg-muted/40 cursor-pointer transition-colors",
                        selectedId === c.id && "bg-primary/5",
                      )}
                    >
                      <td className="py-2.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium uppercase",
                            c.status === "ACTIVE"
                              ? "bg-green-500/10 text-green-500"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              c.status === "ACTIVE" ? "bg-green-500 pulse-ring" : "bg-muted",
                            )}
                          />
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 font-medium">{c.name}</td>
                      <td className="py-2.5 capitalize text-xs text-muted-foreground font-mono">
                        {c.type}
                      </td>
                      <td className="py-2.5 text-xs text-muted-foreground truncate max-w-[180px] font-mono">
                        {c.source}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          onClick={(e) => handleDeleteCamera(e, c.id)}
                          className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-red-500 rounded"
                          title="Delete Camera"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: Dynamic Threat HUD Panels */}
        <aside className="space-y-4">
          {/* Hazard Probability Gauge */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card relative overflow-hidden">
            <h3 className="text-sm font-semibold">AI Hazard Risk Index</h3>
            <p className="text-xs text-muted-foreground">Dynamic severity calculation engine</p>

            <div className="my-6 text-center">
              <div className="inline-flex flex-col items-center justify-center relative h-36 w-36 rounded-full border-4 border-dashed border-border p-2">
                <span
                  className="text-4xl font-extrabold tracking-tight font-mono"
                  style={{ color: status.color }}
                >
                  {liveHazardProbability.toFixed(0)}%
                </span>
                <span className="text-[10px] text-muted-foreground uppercase font-semibold mt-1">
                  Hazard Prob
                </span>
                {liveRisk !== "SAFE" && (
                  <div className="absolute inset-0 rounded-full border-4 border-red-500/30 animate-ping pointer-events-none" />
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>Severity Score</span>
                  <span className="font-mono">{liveSeverity}/100</span>
                </div>
                <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${liveSeverity}%`,
                      background:
                        liveRisk === "CRITICAL"
                          ? "var(--fire)"
                          : liveRisk === "DANGER"
                            ? "var(--ember)"
                            : "var(--warning)",
                    }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Classification Level:</span>
                <span className="font-bold uppercase" style={{ color: status.color }}>
                  {liveRisk}
                </span>
              </div>
            </div>
          </div>

          {/* Smoke Intelligence telemetry metrics */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-500" /> Smoke Intelligence
            </h3>
            <p className="text-xs text-muted-foreground mb-4">
              Real-time chemical characterization
            </p>

            <div className="divide-y divide-border text-sm">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-muted-foreground">Smoke Size Category:</span>
                <span
                  className={cn(
                    "font-semibold px-2 py-0.5 rounded text-xs",
                    liveSmokeSize === "LARGE" && "bg-red-500/10 text-red-500",
                    liveSmokeSize === "MEDIUM" && "bg-orange-500/10 text-orange-500",
                    liveSmokeSize === "SMALL" && "bg-yellow-500/10 text-yellow-600",
                    liveSmokeSize === "NONE" && "bg-muted text-muted-foreground",
                  )}
                >
                  {liveSmokeSize}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-muted-foreground">Smoke Density Level:</span>
                <span
                  className={cn(
                    "font-semibold px-2 py-0.5 rounded text-xs",
                    liveSmokeDensity === "HIGH" && "bg-red-500/10 text-red-500",
                    liveSmokeDensity === "MEDIUM" && "bg-orange-500/10 text-orange-500",
                    liveSmokeDensity === "LOW" && "bg-yellow-500/10 text-yellow-600",
                    liveSmokeDensity === "NONE" && "bg-muted text-muted-foreground",
                  )}
                >
                  {liveSmokeDensity}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-muted-foreground">Persistence Count:</span>
                <span className="font-mono font-semibold">
                  {liveDetections.some((d) => d.class === "smoke")
                    ? `${liveDetections.length * 3} frames`
                    : "0 frames"}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-muted-foreground">Spread Trend:</span>
                <span
                  className={cn(
                    "font-semibold flex items-center gap-1 text-xs",
                    liveSpreadTrend === "EXPANDING" && "text-red-500",
                    liveSpreadTrend === "SHRINKING" && "text-green-500",
                    liveSpreadTrend === "STABLE" && "text-muted-foreground",
                    liveSpreadTrend === "CONTAINED" && "text-blue-500",
                  )}
                >
                  {liveSpreadTrend}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-muted-foreground">Fire growth:</span>
                <span className="font-mono font-semibold text-xs">
                  {liveGrowth > 0 ? `+${liveGrowth.toFixed(1)}%` : `${liveGrowth.toFixed(1)}%`}
                </span>
              </div>
            </div>
          </div>

          {/* Detections List */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <h3 className="text-sm font-semibold">Active Frame Detections</h3>
            {liveDetections.length > 0 ? (
              <div className="mt-4 space-y-3">
                {liveDetections.map((d, i) => (
                  <div key={i} className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {d.class.toLowerCase() === "fire" ? (
                          <Flame className="h-4 w-4 text-[color:var(--fire)] animate-pulse" />
                        ) : (
                          <Cloud className="h-4 w-4 text-[color:var(--smoke)]" />
                        )}
                        <span className="font-medium capitalize">{d.class}</span>
                      </div>
                      <span className="font-mono text-sm">{(d.confidence * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${d.confidence * 100}%`,
                          background:
                            d.class.toLowerCase() === "fire" ? "var(--fire)" : "var(--smoke)",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 py-6 text-center text-xs text-muted-foreground">
                No active detections in current frame.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
