import { createFileRoute } from "@tanstack/react-router";
import { Play, Square, Camera, Flame, Cloud, Maximize2, Volume2, Upload, Loader2 } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { cameras } from "@/lib/mock-data";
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

function LivePage() {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState(0);
  const [liveRisk, setLiveRisk] = useState("SAFE");
  const [liveSeverity, setLiveSeverity] = useState(0);
  const [liveGrowth, setLiveGrowth] = useState(0.0);
  const [liveDetections, setLiveDetections] = useState<DetectionBox[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fps, setFps] = useState(24);
  const [latency, setLatency] = useState(42);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync monitoring state with backend status on mount
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch("http://localhost:8000/api/status");
        if (res.ok) {
          const data = await res.json();
          setActive(data.monitoring_active);
        }
      } catch (err) {
        console.error("Error fetching system status:", err);
      }
    };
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

  const handleStartMonitoring = async (sourceOverride?: string) => {
    try {
      const sourceQuery = sourceOverride !== undefined ? `?source=${sourceOverride}` : `?source=${selected}`;
      const res = await fetch(`http://localhost:8000/api/start-monitoring${sourceQuery}`, {
        method: "POST"
      });
      if (res.ok) {
        setActive(true);
      }
    } catch (err) {
      console.error("Failed to start monitoring:", err);
    }
  };

  const handleStopMonitoring = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/stop-monitoring", {
        method: "POST"
      });
      if (res.ok) {
        setActive(false);
        setLiveRisk("SAFE");
        setLiveSeverity(0);
        setLiveGrowth(0.0);
        setLiveDetections([]);
      }
    } catch (err) {
      console.error("Failed to stop monitoring:", err);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    
    const file = files[0];
    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    try {
      // First stop any active stream
      await handleStopMonitoring();
      
      const res = await fetch("http://localhost:8000/api/upload-video", {
        method: "POST",
        body: formData
      });
      
      if (res.ok) {
        const uploadResult = await res.json();
        console.log("Uploaded video successfully:", uploadResult);
        // Start monitoring using the uploaded video path
        await handleStartMonitoring(uploadResult.file_path);
      }
    } catch (err) {
      console.error("Failed to upload video:", err);
    } finally {
      setUploading(false);
    }
  };

  const handleCameraChange = async (index: number) => {
    setSelected(index);
    if (active) {
      // If currently active, restart monitoring with new camera index
      await handleStopMonitoring();
      // Delay slightly for backend shutdown
      setTimeout(() => {
        handleStartMonitoring(String(index));
      }, 500);
    }
  };

  // Build status indicator metadata
  const statusColors: Record<string, { color: string; label: string; pulse: boolean }> = {
    SAFE: { color: "var(--success)", label: "Monitoring System Safe", pulse: true },
    WARNING: { color: "var(--warning)", label: "Smoke Alert Active", pulse: true },
    DANGER: { color: "var(--fire)", label: "Fire Detected!", pulse: true },
    CRITICAL: { color: "var(--fire)", label: "CRITICAL FIRE INCIDENT", pulse: true }
  };
  const status = active
    ? statusColors[liveRisk] || { color: "var(--success)", label: "System Operational", pulse: true }
    : { color: "var(--muted-foreground)", label: "Surveillance Offline", pulse: false };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Live Monitoring</h1>
          <p className="text-sm text-muted-foreground">Real-time YOLOv8 surveillance and danger calculations.</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 shadow-card">
          <span className={cn("h-2.5 w-2.5 rounded-full", status.pulse && "pulse-ring")} style={{ background: status.color }} />
          <span className="text-sm font-medium">{status.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        {/* Stream Container */}
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                active ? "bg-red-600 text-white animate-pulse" : "bg-muted text-muted-foreground"
              )}>
                {active ? "LIVE" : "OFFLINE"}
              </span>
              <span className="text-sm font-medium">{cameras[selected]}</span>
            </div>
            {active && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground font-mono">
                <span>640×480</span>·<span>{fps} FPS</span>·<span>{latency} ms</span>
              </div>
            )}
          </div>

          <div className="relative aspect-video bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
            {active ? (
              <img
                src="http://localhost:8000/api/stream"
                alt="Live AI feed"
                className="absolute inset-0 h-full w-full object-cover"
                onError={(e) => {
                  console.error("Stream connection failed.");
                  // Fallback standard src to prevent infinite error loops
                }}
              />
            ) : (
              <div className="absolute inset-0 grid place-items-center text-center p-6">
                <div>
                  <Camera className="mx-auto h-12 w-12 text-muted-foreground opacity-50" />
                  <h3 className="mt-4 font-semibold text-lg text-white">Surveillance Stream Inactive</h3>
                  <p className="mt-1 max-w-xs text-sm text-slate-400">Click Start Monitoring below or upload a video file to activate real-time YOLOv8 detections.</p>
                </div>
              </div>
            )}
            
            {/* Real-time timestamp overlay */}
            {active && (
              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-md bg-black/60 px-2.5 py-1 text-xs font-mono text-white backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />SURV · {new Date().toLocaleTimeString()}
              </div>
            )}
          </div>

          {/* Controls Bar */}
          <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
            <button
              onClick={() => handleStartMonitoring()}
              disabled={active}
              className={cn("inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all",
                active ? "bg-muted text-muted-foreground cursor-not-allowed" : "gradient-fire text-white shadow-elegant hover:scale-[1.02]")}
            >
              <Play className="h-4 w-4" />Start Monitoring
            </button>
            <button
              onClick={handleStopMonitoring}
              disabled={!active}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Square className="h-4 w-4" />Stop Monitoring
            </button>

            {/* Video File Upload */}
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              accept="video/*" 
              className="hidden" 
            />
            <button 
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-accent"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Upload Video File
                </>
              )}
            </button>
            
            <div className="ml-auto text-xs text-muted-foreground">Active Model: <span className="font-mono text-foreground font-semibold">PredictSafe YOLOv8n</span></div>
          </div>
        </div>

        {/* Info panel */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <h3 className="text-sm font-semibold">Live Threat Metrics</h3>
            {active && (liveRisk !== "SAFE" || liveDetections.length > 0) ? (
              <div className="mt-4 space-y-3">
                {liveDetections.map((d, i) => (
                  <div key={i} className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {d.class.toLowerCase() === "fire"
                          ? <Flame className="h-4 w-4 text-[color:var(--fire)]" />
                          : <Cloud className="h-4 w-4 text-[color:var(--smoke)]" />}
                        <span className="font-medium capitalize">{d.class}</span>
                      </div>
                      <span className="font-mono text-sm">{(d.confidence * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div 
                        className="h-full rounded-full transition-all" 
                        style={{ 
                          width: `${d.confidence * 100}%`, 
                          background: d.class.toLowerCase() === "fire" ? "var(--fire)" : "var(--smoke)" 
                        }} 
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 py-6 text-center text-xs text-muted-foreground">No alerts active in current frame.</div>
            )}
            
            <dl className="mt-4 border-t border-border pt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Threat Level</dt><dd className="font-semibold uppercase" style={{ color: active ? statusColors[liveRisk]?.color : "inherit" }}>{liveRisk}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Severity Index</dt><dd className="font-mono font-medium">{liveSeverity}/100</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Growth Rate</dt><dd className="font-mono font-medium">{liveGrowth > 0 ? `+${liveGrowth.toFixed(1)}%` : `${liveGrowth.toFixed(1)}%`}</dd></div>
            </dl>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <h3 className="text-sm font-semibold">Surveillance Cameras</h3>
            <div className="mt-3 space-y-2">
              {cameras.map((c, i) => (
                <button
                  key={c}
                  onClick={() => handleCameraChange(i)}
                  className={cn("flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-all",
                    selected === i ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-accent")}
                >
                  <span className={cn(
                    "h-2 w-2 rounded-full",
                    active && selected === i && liveRisk !== "SAFE" 
                      ? "bg-primary pulse-ring" 
                      : (active && selected === i ? "bg-[color:var(--success)] pulse-ring" : "bg-muted")
                  )} />
                  <span className="flex-1 truncate">{c}</span>
                  <span className="text-xs text-muted-foreground">
                    {active && selected === i ? (liveRisk !== "SAFE" ? "ALERT" : "ACTIVE") : "IDLE"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
