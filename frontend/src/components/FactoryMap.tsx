import { useState, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Camera,
  Flame,
  Cloud,
  Activity,
  Bell,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Clock,
} from "lucide-react";

interface Room {
  id: number;
  name: string;
  type: string;
  status: string;
  risk: "SAFE" | "WARNING" | "DANGER" | "CRITICAL";
  hazard: number; // 0-100
  detections: number;
  lastDetection: string;
  lastDetectionType: string;
  source: string;
}

interface FactoryMapProps {
  onRoomSelect?: (roomId: number) => void;
}

export function FactoryMap({ onRoomSelect }: FactoryMapProps) {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRooms = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/cameras");
      if (res.ok) {
        const data = await res.json();
        setRooms(data);
        setError(null);
      } else {
        setError("Failed to fetch factory camera statuses");
      }
    } catch (err) {
      console.error("Error fetching rooms:", err);
      setError("Could not connect to PredictSafe backend");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();

    // Setup WebSocket connection to receive real-time telemetry updates
    const ws = new WebSocket("ws://localhost:8000/api/ws");

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.event === "detection_update") {
          const liveData = payload.data;

          setRooms((prevRooms) =>
            prevRooms.map((room) => {
              if (room.id === liveData.camera_id) {
                return {
                  ...room,
                  status: "ACTIVE",
                  risk: liveData.risk,
                  hazard: liveData.hazard_probability,
                  detections:
                    room.detections +
                    (liveData.detections && liveData.detections.length > 0 ? 1 : 0),
                  lastDetection: "NOW",
                  lastDetectionType:
                    liveData.detections && liveData.detections.length > 0
                      ? liveData.detections[0].class
                      : room.lastDetectionType,
                };
              }
              return room;
            }),
          );
        }
      } catch (err) {
        console.error("Error parsing WebSocket frame on FactoryMap:", err);
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  const handleOpenLiveMonitoring = async (camera: Room) => {
    try {
      // Set the camera active on backend
      await fetch(`http://localhost:8000/api/start-monitoring?camera_id=${camera.id}`, {
        method: "POST",
      });
      // Invoke prop callback if defined (for inline navigation state toggling), otherwise navigate directly
      if (onRoomSelect) {
        onRoomSelect(camera.id);
      } else {
        navigate({ to: "/live" });
      }
    } catch (err) {
      console.error("Failed to trigger monitoring startup:", err);
    }
  };

  const getRiskColor = (risk: string): string => {
    const colors: Record<string, string> = {
      SAFE: "#4CAF50",
      WARNING: "#FF9800",
      DANGER: "#F44336",
      CRITICAL: "#8B0000",
    };
    return colors[risk] || "#999";
  };

  const getRiskBg = (risk: string): string => {
    const bgs: Record<string, string> = {
      SAFE: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
      WARNING: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20",
      DANGER: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
      CRITICAL: "bg-red-950/20 text-red-500 border-red-900/40 animate-pulse",
    };
    return bgs[risk] || "bg-muted text-muted-foreground";
  };

  const getRiskIcon = (risk: string) => {
    switch (risk) {
      case "SAFE":
        return <CheckCircle2 className="h-4 w-4 text-[#4CAF50]" />;
      case "WARNING":
        return <Bell className="h-4 w-4 text-[#FF9800]" />;
      case "DANGER":
        return <ShieldAlert className="h-4 w-4 text-[#F44336]" />;
      case "CRITICAL":
        return <Flame className="h-4 w-4 text-[#8B0000] animate-pulse" />;
      default:
        return <Camera className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const getRoomLayoutIcon = (type: string) => {
    switch (type) {
      case "electrical":
        return <Activity className="h-5 w-5 text-indigo-500" />;
      case "warehouse":
        return <Camera className="h-5 w-5 text-amber-500" />;
      case "production":
        return <Sparkles className="h-5 w-5 text-cyan-500" />;
      case "storage":
        return <ShieldAlert className="h-5 w-5 text-red-500" />;
      default:
        return <Camera className="h-5 w-5 text-blue-500" />;
    }
  };

  const getStats = () => {
    const total = rooms.length;
    const online = rooms.filter((r) => r.status === "ACTIVE" || r.source !== "none").length;
    const critical = rooms.filter((r) => r.risk === "CRITICAL").length;
    const danger = rooms.filter((r) => r.risk === "DANGER").length;
    const warning = rooms.filter((r) => r.risk === "WARNING").length;
    const safe = rooms.filter((r) => r.risk === "SAFE").length;
    const lastDetectionTime = rooms.find((r) => r.risk !== "SAFE")?.lastDetection || "N/A";

    return { total, online, critical, danger, warning, safe, lastDetectionTime };
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card shadow-card">
        <div className="flex flex-col items-center gap-2">
          <Activity className="h-8 w-8 text-primary animate-spin" />
          <span className="text-sm text-muted-foreground">Loading factory floor layout...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card shadow-card p-6">
        <div className="text-center">
          <ShieldAlert className="mx-auto h-12 w-12 text-destructive" />
          <h3 className="mt-4 font-semibold text-foreground">Backend connection error</h3>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <button
            onClick={fetchRooms}
            className="mt-4 inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  const stats = getStats();
  const selectedRoom = rooms.find((r) => r.id === selectedRoomId);

  return (
    <div className="space-y-6">
      {/* Real-time Status Banner */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card relative overflow-hidden group">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                System Status
              </span>
              <h3 className="mt-2 text-2xl font-bold">
                {stats.online} / {stats.total} Active
              </h3>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-green-500/10 text-green-500">
              <Activity className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 text-xs text-muted-foreground font-medium flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#4CAF50] pulse-ring" />
            All telemetry systems operating normally.
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-card relative overflow-hidden group">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Critical Hazards
              </span>
              <h3 className="mt-2 text-2xl font-bold text-[#8B0000]">{stats.critical} Active</h3>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-red-500/10 text-red-500">
              <Flame className="h-5 w-5 text-[#8B0000] animate-bounce" />
            </div>
          </div>
          <div className="mt-4 text-xs text-muted-foreground font-medium">
            Requires immediate supervisor action.
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-card relative overflow-hidden group">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Warnings/Danger
              </span>
              <h3 className="mt-2 text-2xl font-bold text-[#FF9800]">
                {stats.warning + stats.danger} Rooms
              </h3>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-orange-500/10 text-orange-500">
              <ShieldAlert className="h-5 w-5 text-[#FF9800]" />
            </div>
          </div>
          <div className="mt-4 text-xs text-muted-foreground font-medium">
            Risk containment is in progress.
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-card relative overflow-hidden group">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Last Detection Event
              </span>
              <h3 className="mt-2 text-2xl font-bold truncate">
                {stats.lastDetectionTime !== "N/A" ? "Active Alert" : "No Threats"}
              </h3>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-500/10 text-blue-500">
              <Clock className="h-5 w-5 text-blue-500" />
            </div>
          </div>
          <div className="mt-4 text-xs text-muted-foreground font-medium flex items-center gap-1">
            {stats.lastDetectionTime !== "N/A"
              ? `Triggered: ${stats.lastDetectionTime}`
              : "All safety loops check OK."}
          </div>
        </div>
      </div>

      {/* Main Grid View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Factory Floorplan Map */}
        <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-6 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Factory Command Layout Map</h2>
              <p className="text-xs text-muted-foreground">
                Interactive spatial map of operational hazard zones.
              </p>
            </div>
            <div className="text-[10px] font-mono bg-muted px-2.5 py-1 rounded text-muted-foreground">
              Map View Enabled
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-2 bg-muted/30 rounded-2xl border border-border/50">
            {rooms.map((room) => {
              const isActive = selectedRoomId === room.id;
              const hasAlert = room.risk !== "SAFE";
              return (
                <div
                  key={room.id}
                  onClick={() => setSelectedRoomId(room.id)}
                  className={`relative p-5 rounded-xl border-2 transition-all duration-200 cursor-pointer overflow-hidden bg-card ${
                    isActive
                      ? "border-[#1976D2] shadow-elegant scale-[1.02]"
                      : "border-border hover:border-border-hover shadow-card hover:scale-[1.01]"
                  }`}
                  style={{
                    borderLeft: `5px solid ${getRiskColor(room.risk)}`,
                  }}
                >
                  {/* Room name & Status pill */}
                  <div className="flex justify-between items-start gap-1">
                    <div>
                      <h4 className="font-semibold text-sm text-foreground line-clamp-1">
                        {room.name}
                      </h4>
                      <p className="text-[10px] text-muted-foreground uppercase mt-0.5">
                        {room.type}
                      </p>
                    </div>
                    <div className={`p-1 rounded ${getRiskBg(room.risk)}`}>
                      {getRiskIcon(room.risk)}
                    </div>
                  </div>

                  {/* Hazard Bar */}
                  <div className="mt-4">
                    <div className="flex justify-between text-[10px] font-medium text-muted-foreground mb-1">
                      <span>Hazard index</span>
                      <span
                        className="font-bold font-mono"
                        style={{ color: getRiskColor(room.risk) }}
                      >
                        {room.hazard}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${room.hazard}%`,
                          backgroundColor: getRiskColor(room.risk),
                        }}
                      />
                    </div>
                  </div>

                  {/* Telemetry info */}
                  <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-border text-[10px] text-muted-foreground">
                    <div>
                      <span>Detections:</span>
                      <div className="font-semibold font-mono text-foreground">
                        {room.detections}
                      </div>
                    </div>
                    <div>
                      <span>Source:</span>
                      <div className="font-semibold text-foreground uppercase truncate">
                        {room.source === "0" ? "Webcam" : "Simulated"}
                      </div>
                    </div>
                  </div>

                  {/* Threat Animation Glow */}
                  {hasAlert && (
                    <div
                      className="absolute inset-0 pointer-events-none border border-transparent rounded-xl"
                      style={{
                        boxShadow: `inset 0 0 12px ${getRiskColor(room.risk)}33`,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Room Details Panel */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-border pb-4 mb-4">
              <h3 className="font-semibold">Room Telemetry HUD</h3>
              <Activity className="h-4 w-4 text-primary animate-pulse" />
            </div>

            {selectedRoom ? (
              <div className="space-y-5 animate-fade-in">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-muted rounded-xl">
                    {getRoomLayoutIcon(selectedRoom.type)}
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-foreground leading-tight">
                      {selectedRoom.name}
                    </h3>
                    <p className="text-xs text-muted-foreground uppercase">
                      ID: CAM-{selectedRoom.id.toString().padStart(3, "0")}
                    </p>
                  </div>
                </div>

                {/* Risk and Hazard Summary */}
                <div className={`p-4 rounded-xl border ${getRiskBg(selectedRoom.risk)}`}>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-semibold uppercase">Risk Status</span>
                    <span className="text-xs font-bold font-mono uppercase tracking-wider">
                      {selectedRoom.risk}
                    </span>
                  </div>
                  <div className="text-2xl font-bold font-mono">{selectedRoom.hazard}% Hazard</div>
                </div>

                <dl className="divide-y divide-border text-sm">
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted-foreground">Source Type</dt>
                    <dd className="font-medium text-foreground uppercase">{selectedRoom.type}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted-foreground">Live Feed Source</dt>
                    <dd className="font-medium text-foreground font-mono">
                      {selectedRoom.source === "0" ? "Webcam 0" : "Simulated File"}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted-foreground">Detections Count</dt>
                    <dd className="font-bold text-foreground font-mono">
                      {selectedRoom.detections} logged
                    </dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted-foreground">Last Alert Triggered</dt>
                    <dd className="font-semibold text-foreground">
                      {selectedRoom.lastDetection || "N/A"}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted-foreground">Last Threat Type</dt>
                    <dd className="font-semibold capitalize text-foreground">
                      {selectedRoom.lastDetectionType || "N/A"}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center p-6 border-2 border-dashed border-border rounded-xl">
                <Camera className="h-10 w-10 text-muted-foreground mb-2" />
                <h4 className="font-semibold text-foreground text-sm">No room selected</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-[200px]">
                  Click any room on the floor layout grid to inspect its real-time surveillance feed
                  parameters.
                </p>
              </div>
            )}
          </div>

          {selectedRoom && (
            <button
              onClick={() => handleOpenLiveMonitoring(selectedRoom)}
              className="mt-6 w-full flex items-center justify-center gap-2 rounded-xl bg-[#1976D2] hover:bg-[#1565C0] text-white py-3 text-sm font-semibold transition-colors shadow-elegant"
            >
              <Camera className="h-4 w-4" />
              Open Live Monitoring →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
