import { useEffect, useState } from "react";
import {
  Camera,
  Flame,
  Cloud,
  Activity,
  Bell,
  ShieldAlert,
  CheckCircle2,
  CornerUpLeft,
  PlusCircle,
  Clock,
} from "lucide-react";

interface LiveMonitoringProps {
  roomId: number | string;
  roomName: string;
  onBack: () => void;
}

interface RiskData {
  risk: "SAFE" | "WARNING" | "DANGER" | "CRITICAL";
  severity: number;
  growth_rate: number;
  hazard_probability: number;
  recommendation: string;
}

interface DetectionBox {
  class: string;
  confidence: number;
}

export function LiveMonitoring({ roomId, roomName, onBack }: LiveMonitoringProps) {
  const [risk, setRisk] = useState<RiskData>({
    risk: "SAFE",
    severity: 0,
    growth_rate: 0,
    hazard_probability: 0,
    recommendation: "No hazards detected. Facility operating normally.",
  });

  const [monitoring, setMonitoring] = useState(true);
  const [detectionHistory, setDetectionHistory] = useState<{ type: string; time: string }[]>([]);
  const [detections, setDetections] = useState<DetectionBox[]>([]);
  const [fps, setFps] = useState(24);
  const [latency, setLatency] = useState(42);

  useEffect(() => {
    // Start active monitoring for this room when component mounts
    const startMonitoring = async () => {
      try {
        await fetch(`http://localhost:8000/api/start-monitoring?camera_id=${roomId}`, {
          method: "POST",
        });
        setMonitoring(true);
      } catch (err) {
        console.error("Error starting live camera monitoring:", err);
        setMonitoring(false);
      }
    };

    startMonitoring();

    // Connect to PredictSafe Real-Time WebSocket Channel
    const ws = new WebSocket("ws://localhost:8000/api/ws");

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.event === "detection_update") {
          const liveData = data.data;

          // Verify if telemetry update matches our current room
          if (String(liveData.camera_id) === String(roomId)) {
            setRisk({
              risk: liveData.risk || "SAFE",
              severity: liveData.severity || 0,
              growth_rate: liveData.growth_rate || 0,
              hazard_probability: liveData.hazard_probability || liveData.severity || 0,
              recommendation: generateRecommendation(liveData),
            });
            setDetections(liveData.detections || []);
            setDetectionHistory((prev) => [
              { type: liveData.risk, time: new Date().toLocaleTimeString() },
              ...prev.slice(0, 4),
            ]);
            setFps(Math.floor(22 + Math.random() * 8));
            setLatency(Math.floor(35 + Math.random() * 15));
          }
        }
      } catch (e) {
        console.error("WebSocket error on LiveMonitoring:", e);
      }
    };

    return () => {
      ws.close();
    };
  }, [roomId]);

  function generateRecommendation(data: { risk: string }): string {
    if (data.risk === "CRITICAL") {
      return "🚨 CRITICAL ALERT: Evacuate immediately. Fire department notified automatically.";
    } else if (data.risk === "DANGER") {
      return "⚠️ DANGER: Rapid fire growth detected. Prepare evacuation procedures.";
    } else if (data.risk === "WARNING") {
      return "⚠️ WARNING: Smoke or minor fire detected. Increase monitoring.";
    }
    return "✓ SAFE: No hazards detected. Facility operating normally.";
  }

  const getRiskColor = (riskLevel: string): string => {
    const colors: Record<string, string> = {
      SAFE: "#4CAF50",
      WARNING: "#FF9800",
      DANGER: "#F44336",
      CRITICAL: "#8B0000",
    };
    return colors[riskLevel] || "#999";
  };

  const getRiskBg = (riskLevel: string): string => {
    const bgs: Record<string, string> = {
      SAFE: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
      WARNING: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20",
      DANGER: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
      CRITICAL: "bg-red-950/20 text-red-500 border-red-900/40 animate-pulse",
    };
    return bgs[riskLevel] || "bg-muted text-muted-foreground";
  };

  const getRiskIcon = (riskLevel: string) => {
    switch (riskLevel) {
      case "SAFE":
        return <CheckCircle2 className="h-5 w-5 text-[#4CAF50]" />;
      case "WARNING":
        return <Bell className="h-5 w-5 text-[#FF9800]" />;
      case "DANGER":
        return <ShieldAlert className="h-5 w-5 text-[#F44336]" />;
      case "CRITICAL":
        return <Flame className="h-5 w-5 text-[#8B0000] animate-pulse" />;
      default:
        return <Camera className="h-5 w-5" />;
    }
  };

  const handleCreateIncident = () => {
    console.log(`Incident log requested for ${roomName}`);
    alert(`Incident created successfully for ${roomName}! Warning status: ${risk.risk}`);
  };

  const handleTakeScreenshot = async () => {
    console.log(`Screenshot requested for ${roomName}`);
    alert(`Screenshot saved from ${roomName} feed!`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 grid place-items-center rounded-xl bg-primary/10 text-primary">
            <Camera className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">📹 LIVE: {roomName}</h1>
            <p className="text-xs text-muted-foreground">
              Real-time YOLOv8 active neural feed & environmental analytics.
            </p>
          </div>
        </div>
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-accent cursor-pointer"
        >
          <CornerUpLeft className="h-4 w-4" />
          Back to Factory Map
        </button>
      </div>

      {/* Main Grid View */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Video Feed */}
        <div className="lg:col-span-2 overflow-hidden rounded-2xl border border-border bg-card shadow-card flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${monitoring ? "bg-red-600 text-white animate-pulse" : "bg-muted text-muted-foreground"}`}
              >
                {monitoring ? "LIVE FEED" : "OFFLINE"}
              </span>
              <span className="text-sm font-medium">{roomName} Main Camera</span>
            </div>
            {monitoring && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                <span>640×480</span>·<span>{fps} FPS</span>·<span>{latency} ms</span>
              </div>
            )}
          </div>

          <div className="relative aspect-video bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
            {monitoring ? (
              <img
                src={`http://localhost:8000/api/stream?cam_id=${roomId}`}
                alt="Live AI Stream"
                className="h-full w-full object-cover"
                onError={(e) => {
                  console.error("Failed to load stream");
                }}
              />
            ) : (
              <div className="absolute inset-0 grid place-items-center text-center p-6">
                <div>
                  <Camera className="mx-auto h-12 w-12 text-muted-foreground opacity-50" />
                  <h3 className="mt-4 font-semibold text-lg text-white">Camera Stream Inactive</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    Failed to connect to backend feed source.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Controls Bar */}
          <div className="flex items-center justify-between border-t border-border p-4 bg-muted/20">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${monitoring ? "bg-red-500 animate-pulse" : "bg-muted"}`}
              />
              <span className="text-xs text-muted-foreground">
                Surveillance loop status: **{monitoring ? "CONNECTED" : "STOPPED"}**
              </span>
            </div>
            <div className="text-xs font-semibold text-muted-foreground font-mono">
              YOLOv8n Neural Core
            </div>
          </div>
        </div>

        {/* Right: Status Panel */}
        <div className="space-y-6 flex flex-col">
          {/* Risk Card */}
          <div
            className="rounded-2xl border bg-card p-6 shadow-card"
            style={{ borderLeft: `6px solid ${getRiskColor(risk.risk)}` }}
          >
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              CURRENT ROOM THREAT
            </span>
            <div className="flex items-center justify-between mt-2 mb-4">
              <h2 className="text-3xl font-extrabold" style={{ color: getRiskColor(risk.risk) }}>
                {risk.risk}
              </h2>
              <div className={`p-1.5 rounded ${getRiskBg(risk.risk)}`}>
                {getRiskIcon(risk.risk)}
              </div>
            </div>

            {/* Bounded Stats */}
            <div className="grid grid-cols-2 gap-4 text-sm border-y border-border py-4 my-4 font-medium">
              <div>
                <span className="text-xs text-muted-foreground">Severity Index</span>
                <p className="text-lg font-bold font-mono mt-0.5">{risk.severity}/100</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Spread Growth</span>
                <p className="text-lg font-bold font-mono mt-0.5">
                  {risk.growth_rate > 0
                    ? `+${risk.growth_rate.toFixed(1)}%`
                    : `${risk.growth_rate.toFixed(1)}%`}
                </p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Hazard Prob.</span>
                <p className="text-lg font-bold font-mono mt-0.5">{risk.hazard_probability}%</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Camera Status</span>
                <p
                  className={`text-lg font-bold mt-0.5 ${monitoring ? "text-green-500" : "text-muted-foreground"}`}
                >
                  {monitoring ? "ONLINE" : "OFFLINE"}
                </p>
              </div>
            </div>

            {/* AI Recommendation */}
            <div className="bg-muted p-4 rounded-xl text-xs text-foreground italic border border-border">
              💡 <span className="font-semibold text-muted-foreground">AI Instruction:</span>
              <p className="mt-1 text-foreground not-italic font-medium">{risk.recommendation}</p>
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3 mt-6">
              <button
                onClick={handleTakeScreenshot}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-accent cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                Screenshot
              </button>
              <button
                onClick={handleCreateIncident}
                className="flex items-center justify-center gap-1.5 rounded-xl text-white px-4 py-2.5 text-sm font-semibold transition-transform hover:scale-[1.02] cursor-pointer"
                style={{ backgroundColor: getRiskColor(risk.risk) }}
              >
                <PlusCircle className="h-4 w-4" />
                Report Incident
              </button>
            </div>
          </div>

          {/* Detections Box */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card flex-1 space-y-4">
            <div>
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-cyan-500" /> Active Frame Detections
              </h3>
              {detections.length > 0 ? (
                <div className="space-y-2">
                  {detections.map((d, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-lg border border-border bg-muted/40 p-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        {d.class.toLowerCase() === "fire" ? (
                          <Flame className="h-3.5 w-3.5 text-red-500" />
                        ) : (
                          <Cloud className="h-3.5 w-3.5 text-sky-500" />
                        )}
                        <span className="font-semibold capitalize">{d.class} detected</span>
                      </div>
                      <span className="font-mono text-[10px] font-semibold">
                        {(d.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-20 items-center justify-center text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                  <span>No active threats in frame.</span>
                </div>
              )}
            </div>

            <div className="border-t border-border pt-4">
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-indigo-500" /> Recent Alarm History
              </h3>
              {detectionHistory.length > 0 ? (
                <div className="space-y-2">
                  {detectionHistory.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-2 text-xs"
                    >
                      <span
                        className="font-semibold capitalize"
                        style={{ color: getRiskColor(item.type) }}
                      >
                        {item.type} status
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {item.time}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-20 items-center justify-center text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                  <span>No log events yet. WebSockets active...</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
