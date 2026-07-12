import { createFileRoute } from "@tanstack/react-router";
import { Flame, Cloud, Activity, Bell, ArrowUp, ArrowDown, Clock } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from "recharts";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { FactoryMap } from "@/components/FactoryMap";
import { LiveMonitoring } from "@/components/LiveMonitoring";
import { IncidentHistory } from "@/components/IncidentHistory";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard · PredictSafe Fire & Smoke Monitor" },
      { name: "description", content: "Real-time AI fire and smoke detection dashboard." },
    ],
  }),
  component: Dashboard,
});

interface AnalyticsData {
  totals: {
    total: number;
    fire: number;
    smoke: number;
    today: number;
    week: number;
    month: number;
    avgSeverity: number;
    maxGrowthRate: number;
    criticalAlertsCount: number;
    peakHour: string;
    topCamera: string;
  };
  timeSeries: {
    date: string;
    fire: number;
    smoke: number;
    growth: number;
  }[];
}

interface AlertLog {
  id: number;
  camera_id?: number;
  camera_name?: string;
  type: string;
  confidence: number;
  risk_level: string;
  severity: number;
  fire_area: number;
  growth_rate: number;
  timestamp: string;
  screenshot_path: string;
}

function Dashboard() {
  const [currentPage, setCurrentPage] = useState<"map" | "monitoring" | "incidents">("map");
  const [selectedRoom, setSelectedRoom] = useState<{ id: number; name: string } | null>(null);
  const [cameras, setCameras] = useState<{ id: number; name: string }[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [recentAlerts, setRecentAlerts] = useState<AlertLog[]>([]);
  const [systemActive, setSystemActive] = useState<boolean>(false);
  const [liveMetrics, setLiveMetrics] = useState({
    risk: "SAFE",
    severity: 0,
    growth_rate: 0,
    hazard_probability: 0,
    camera_name: "",
  });

  const fetchData = async () => {
    try {
      // Fetch cameras list
      const camerasRes = await fetch("http://localhost:8000/api/cameras");
      if (camerasRes.ok) {
        const data = await camerasRes.json();
        setCameras(data);
      }

      // Fetch analytics summary
      const analyticsRes = await fetch("http://localhost:8000/api/analytics");
      if (analyticsRes.ok) {
        const data = await analyticsRes.json();
        setAnalytics(data);
      }

      // Fetch recent detections
      const detectionsRes = await fetch("http://localhost:8000/api/detections?limit=6");
      if (detectionsRes.ok) {
        const data = await detectionsRes.json();
        setRecentAlerts(data);
      }

      // Fetch status
      const statusRes = await fetch("http://localhost:8000/api/status");
      if (statusRes.ok) {
        const data = await statusRes.json();
        setSystemActive(data.monitoring_active);
      }
    } catch (err) {
      console.error("Error connecting to PredictSafe backend:", err);
    }
  };

  const handleRoomSelect = (roomId: number) => {
    const cam = cameras.find((c) => c.id === roomId);
    if (cam) {
      setSelectedRoom({ id: cam.id, name: cam.name });
      setCurrentPage("monitoring");
    }
  };

  const handleBackToMap = () => {
    setCurrentPage("map");
    setSelectedRoom(null);
    fetchData(); // Refresh statuses when returning to map
  };

  useEffect(() => {
    // Initial fetch
    fetchData();

    // Establish WebSocket Connection
    const ws = new WebSocket("ws://localhost:8000/api/ws");

    ws.onopen = () => {
      console.log("Connected to PredictSafe Real-Time WebSocket Channel");
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.event === "detection_update") {
          const liveData = payload.data;
          setLiveMetrics({
            risk: liveData.risk,
            severity: liveData.severity,
            growth_rate: liveData.growth_rate,
            hazard_probability: liveData.hazard_probability || 0,
            camera_name: liveData.camera_name || "",
          });

          // Re-fetch data on alert triggers to update graphs/stats automatically
          if (liveData.risk !== "SAFE") {
            fetchData();
          }
        }
      } catch (err) {
        console.error("Error parsing WebSocket payload:", err);
      }
    };

    ws.onclose = () => {
      console.log("PredictSafe WebSocket Channel closed. Reconnecting in 5s...");
      setTimeout(() => {
        // Simple reconnect logic
      }, 5000);
    };

    return () => {
      ws.close();
    };
  }, []);

  const totals = analytics?.totals || {
    total: 0,
    fire: 0,
    smoke: 0,
    today: 0,
    week: 0,
    month: 0,
    avgSeverity: 0,
    maxGrowthRate: 0,
    criticalAlertsCount: 0,
    peakHour: "N/A",
    topCamera: "Kitchen",
  };

  const kpis = [
    {
      label: "Total Alerts",
      value: totals.total,
      subtext: "All logged detections",
      icon: Bell,
      tone: "primary",
    },
    {
      label: "Fire Alerts",
      value: totals.fire,
      subtext: `Avg severity: ${totals.avgSeverity}/100`,
      icon: Flame,
      tone: "fire",
    },
    {
      label: "Smoke Alerts",
      value: totals.smoke,
      subtext: `Max growth: ${totals.maxGrowthRate}%`,
      icon: Cloud,
      tone: "smoke",
    },
    {
      label: "System Status",
      value: systemActive ? `${liveMetrics.camera_name || "Active"} · ${liveMetrics.risk}` : "Idle",
      subtext: systemActive
        ? `Severity: ${liveMetrics.severity} | Hazard: ${liveMetrics.hazard_probability}%`
        : "System operational",
      icon: Activity,
      tone: systemActive && liveMetrics.risk !== "SAFE" ? "fire" : "success",
    },
  ] as const;

  const pieData = [
    { name: "Fire", value: totals.fire, color: "var(--fire)" },
    { name: "Smoke", value: totals.smoke, color: "var(--smoke)" },
  ];

  const timeSeries = analytics?.timeSeries || [];

  return (
    <div className="space-y-6">
      {/* Navigation Tab bar */}
      {currentPage !== "monitoring" && (
        <div className="flex items-center gap-2 bg-card border border-border p-1.5 rounded-xl max-w-xs shadow-card">
          <button
            onClick={() => setCurrentPage("map")}
            className={`flex-1 py-2 px-4 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
              currentPage === "map"
                ? "bg-primary text-white shadow-elegant"
                : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            }`}
          >
            🏭 Factory Map
          </button>
          <button
            onClick={() => setCurrentPage("incidents")}
            className={`flex-1 py-2 px-4 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
              currentPage === "incidents"
                ? "bg-primary text-white shadow-elegant"
                : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            }`}
          >
            📋 Incidents
          </button>
        </div>
      )}

      {currentPage === "map" ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">PredictSafe Command Center</h1>
              <p className="text-sm text-muted-foreground">
                Real-time industrial AI safety monitoring & floor layout.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 shadow-card">
              <div className="flex flex-col px-3 border-r border-border">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Today
                </span>
                <span className="text-lg font-semibold">{totals.today}</span>
              </div>
              <div className="flex flex-col px-3 border-r border-border">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  This Week
                </span>
                <span className="text-lg font-semibold">{totals.week}</span>
              </div>
              <div className="flex flex-col px-3">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  This Month
                </span>
                <span className="text-lg font-semibold">{totals.month}</span>
              </div>
            </div>
          </div>

          {systemActive && liveMetrics.risk !== "SAFE" && (
            <div
              className={cn(
                "rounded-2xl border p-4 flex items-center justify-between text-white animate-pulse shadow-elegant",
                liveMetrics.risk === "CRITICAL" ? "gradient-fire" : "gradient-heat",
              )}
            >
              <div className="flex items-center gap-3">
                <Flame className="h-6 w-6" />
                <div>
                  <div className="font-bold text-sm uppercase">Active Threat Warning</div>
                  <div className="text-xs opacity-90">
                    YOLOv8 detected {liveMetrics.risk} in **{liveMetrics.camera_name}** with
                    Severity: {liveMetrics.severity}/100 and Hazard Prob:{" "}
                    {liveMetrics.hazard_probability}%.
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  const activeCam = cameras.find((c) => c.name === liveMetrics.camera_name);
                  if (activeCam) {
                    handleRoomSelect(activeCam.id);
                  }
                }}
                className="rounded-lg bg-white/20 hover:bg-white/30 px-3 py-1.5 text-xs font-semibold"
              >
                View Live Feed
              </button>
            </div>
          )}

          {/* Interactive Factory Layout Command Center Map */}
          <FactoryMap onRoomSelect={handleRoomSelect} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((k) => {
              const Icon = k.icon;
              const toneBg: Record<string, string> = {
                primary: "gradient-fire",
                fire: "gradient-heat",
                smoke: "bg-[color:var(--smoke)]",
                success: "bg-[color:var(--success)]",
              };
              return (
                <div
                  key={k.label}
                  className="group relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-card transition-all hover:shadow-elegant"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {k.label}
                      </div>
                      <div className="mt-2 text-3xl font-bold tracking-tight">{k.value}</div>
                    </div>
                    <div
                      className={cn(
                        "grid h-10 w-10 place-items-center rounded-xl text-white",
                        toneBg[k.tone],
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-4 text-xs text-muted-foreground font-mono">{k.subtext}</div>
                  <div className="absolute -right-8 -bottom-8 h-24 w-24 rounded-full bg-primary/5 transition-transform group-hover:scale-125" />
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 shadow-card">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">Detection Activity</h2>
                  <p className="text-xs text-muted-foreground">
                    Fire and smoke detections over the last 14 days
                  </p>
                </div>
                <div className="flex gap-3 text-xs">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[color:var(--fire)]" />
                    Fire
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[color:var(--smoke)]" />
                    Smoke
                  </span>
                </div>
              </div>
              {timeSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={timeSeries}>
                    <defs>
                      <linearGradient id="fireGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--fire)" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="var(--fire)" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="smokeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--smoke)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--smoke)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="date" stroke="var(--muted-foreground)" fontSize={11} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        background: "var(--popover)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="fire"
                      stroke="var(--fire)"
                      strokeWidth={2}
                      fill="url(#fireGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="smoke"
                      stroke="var(--smoke)"
                      strokeWidth={2}
                      fill="url(#smokeGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[280px] grid place-items-center text-xs text-muted-foreground">
                  Loading trend analytics...
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
              <h2 className="font-semibold">Alert Breakdown</h2>
              <p className="text-xs text-muted-foreground">Fire vs Smoke distribution</p>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={3}
                  >
                    {pieData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Legend verticalAlign="bottom" iconType="circle" />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-muted/50 p-3">
                  <div className="text-lg font-bold text-[color:var(--fire)]">{totals.fire}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Fire
                  </div>
                </div>
                <div className="rounded-lg bg-muted/50 p-3">
                  <div className="text-lg font-bold text-[color:var(--smoke)]">{totals.smoke}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Smoke
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card shadow-card">
            <div className="flex items-center justify-between border-b border-border p-5">
              <div>
                <h2 className="font-semibold">Recent Alerts</h2>
                <p className="text-xs text-muted-foreground">
                  Latest detections logged in the database
                </p>
              </div>
              <a href="/alerts" className="text-xs font-medium text-primary hover:underline">
                View all →
              </a>
            </div>
            <div className="divide-y divide-border">
              {recentAlerts.map((a) => {
                const dateObj = new Date(a.timestamp);
                const timeStr = isNaN(dateObj.getTime())
                  ? "Just Now"
                  : dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                return (
                  <div
                    key={a.id}
                    className="flex items-center gap-4 p-4 transition-colors hover:bg-muted/40"
                  >
                    <div
                      className={cn(
                        "grid h-10 w-10 place-items-center rounded-lg text-white",
                        a.type === "fire" ? "gradient-fire" : "bg-[color:var(--smoke)]",
                      )}
                    >
                      {a.type === "fire" ? (
                        <Flame className="h-5 w-5" />
                      ) : (
                        <Cloud className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium capitalize">{a.type} detected</span>
                        <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          ALT-{a.id.toString().padStart(5, "0")}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">{a.camera_name}</div>
                    </div>
                    <div className="hidden text-right md:block">
                      <div className="text-xs font-medium">Confidence</div>
                      <div className="text-sm font-mono">{(a.confidence * 100).toFixed(0)}%</div>
                    </div>
                    <div className="hidden items-center gap-1 text-xs text-muted-foreground md:flex">
                      <Clock className="h-3 w-3" />
                      {timeStr}
                    </div>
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
                  </div>
                );
              })}
              {recentAlerts.length === 0 && (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No recent alerts logged. Start monitoring to gather data!
                </div>
              )}
            </div>
          </div>
        </>
      ) : currentPage === "monitoring" && selectedRoom ? (
        <LiveMonitoring
          roomId={selectedRoom.id}
          roomName={selectedRoom.name}
          onBack={handleBackToMap}
        />
      ) : (
        <IncidentHistory />
      )}
    </div>
  );
}
