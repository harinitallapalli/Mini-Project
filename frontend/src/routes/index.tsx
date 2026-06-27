import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { 
  Bell, Flame, Cloud, Radio, ShieldAlert, ShieldCheck, 
  TrendingUp, Activity, Play, ArrowRight, Database, Award
} from "lucide-react";
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, 
  ResponsiveContainer, BarChart, Bar 
} from "recharts";
import { fetchAnalytics, fetchAlerts, connectWebSocket } from "@/lib/api";
import { cn } from "@/lib/utils";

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
    avgConfidence: number;
    peakHour: string;
    topCamera: string;
  };
  timeSeries: {
    date: string;
    fire: number;
    smoke: number;
    growth: number;
  }[];
  hourly: {
    hour: string;
    alerts: number;
  }[];
  cameraStats: {
    camera: string;
    detections: number;
  }[];
}

interface IncidentLog {
  id: number;
  type: string;
  confidence: number;
  risk_level: string;
  severity: number;
  fire_area: number;
  growth_rate: number;
  timestamp: string;
  screenshot_path: string;
  camera: string;
}

function Dashboard() {
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [incidents, setIncidents] = useState<IncidentLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [liveRisk, setLiveRisk] = useState("SAFE");
  const [monitoringActive, setMonitoringActive] = useState(false);

  const loadData = async () => {
    try {
      const analyticData = await fetchAnalytics();
      setAnalytics(analyticData);
      
      const alertLogs = await fetchAlerts(5);
      setIncidents(alertLogs);
    } catch (err) {
      console.error("Error loading dashboard data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    // Listen to real-time events to refresh dashboard when needed
    const ws = connectWebSocket((payload) => {
      if (payload.event === "detection_update") {
        setLiveRisk(payload.data.risk);
        setMonitoringActive(payload.data.status === "active");
        
        // Refetch dashboard metrics if active alert status changes
        if (payload.data.risk !== "SAFE") {
          loadData();
        }
      }
    });

    return () => {
      if (ws) ws.close();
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
    avgConfidence: 0.90,
    peakHour: "N/A",
    topCamera: "CAM-01 · Warehouse A"
  };

  const timeSeries = analytics?.timeSeries || [];
  const hourly = analytics?.hourly || [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Safety Command Console</h1>
          <p className="text-sm text-muted-foreground">
            Real-time YOLOv8 active fire detection feed and Risk Tracking metrics.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-sm text-muted-foreground">Loading console metrics...</div>
      ) : (
        <>
          {/* KPI Cards Row */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-6">
            {/* Total Alerts */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Alerts</span>
                <Bell className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="mt-4">
                <div className="text-3xl font-bold">{totals.total}</div>
                <div className="mt-1 text-[10px] text-muted-foreground">Historical active items</div>
              </div>
            </div>

            {/* Fire Alerts */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Fire Alerts</span>
                <Flame className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-4">
                <div className="text-3xl font-bold text-rose-500">{totals.fire}</div>
                <div className="mt-1 text-[10px] text-muted-foreground">Ignitions detected</div>
              </div>
            </div>

            {/* Smoke Alerts */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Smoke Alerts</span>
                <Cloud className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-4">
                <div className="text-3xl font-bold text-amber-500">{totals.smoke}</div>
                <div className="mt-1 text-[10px] text-muted-foreground">Pre-combustion signs</div>
              </div>
            </div>

            {/* System Status */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">System Status</span>
                <Activity className={cn("h-4 w-4", monitoringActive ? "text-emerald-500" : "text-muted-foreground")} />
              </div>
              <div className="mt-4">
                <div className="text-2xl font-bold uppercase tracking-wide">
                  {monitoringActive ? "ACTIVE" : "STANDBY"}
                </div>
                <div className="mt-1 text-[10px] text-muted-foreground">
                  {monitoringActive ? "Inference active" : "Inference paused"}
                </div>
              </div>
            </div>

            {/* Risk Level */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Risk Level</span>
                <ShieldAlert className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-4">
                <div className={cn(
                  "inline-flex rounded px-2 py-0.5 text-sm font-bold uppercase border",
                  liveRisk === "SAFE" && "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
                  liveRisk === "WARNING" && "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
                  liveRisk === "DANGER" && "bg-orange-500/10 text-orange-400 border-orange-500/20",
                  liveRisk === "CRITICAL" && "bg-red-500/10 text-red-400 border-red-500/20",
                )}>
                  {liveRisk}
                </div>
                <div className="mt-1 text-[10px] text-muted-foreground">Real-time risk rating</div>
              </div>
            </div>

            {/* Avg Severity */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Avg Severity</span>
                <TrendingUp className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-4">
                <div className="text-3xl font-bold">{totals.avgSeverity}%</div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div 
                    className="h-full bg-rose-500 rounded-full" 
                    style={{ width: `${totals.avgSeverity}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Charts Section */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
            {/* Combustion Area & Severity Trend */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-card space-y-4">
              <div>
                <h3 className="font-semibold text-sm">Combustion Area & Severity Trend</h3>
                <p className="text-xs text-muted-foreground">Real-time YOLOv8 active targets area height signature growth (sq px).</p>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={timeSeries}>
                  <defs>
                    <linearGradient id="colorFire" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--fire)" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="var(--fire)" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" fontSize={10} stroke="var(--muted-foreground)" />
                  <YAxis fontSize={10} stroke="var(--muted-foreground)" />
                  <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                  <Area type="monotone" dataKey="fire" stroke="var(--fire)" fillOpacity={1} fill="url(#colorFire)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* YOLO Pre-Combustion Index */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-card space-y-4">
              <div>
                <h3 className="font-semibold text-sm">YOLO Pre-Combustion Index</h3>
                <p className="text-xs text-muted-foreground">YOLO Smoke detection coefficient trends over recent readings.</p>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={hourly.slice(0, 12)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="hour" fontSize={8} stroke="var(--muted-foreground)" />
                  <YAxis fontSize={10} stroke="var(--muted-foreground)" />
                  <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                  <Bar dataKey="alerts" fill="#eab308" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Bottom Section */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
            {/* Recent Alarm Incidents */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-card flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-border/50 pb-3">
                  <div>
                    <h3 className="font-semibold text-sm">Recent Alarm Incidents</h3>
                    <p className="text-xs text-muted-foreground">Chronological system alarm disclosures and detections.</p>
                  </div>
                  <Link to="/alerts" className="text-xs font-semibold text-rose-500 hover:underline flex items-center gap-0.5">
                    View full log <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
                
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="text-muted-foreground uppercase font-semibold border-b border-border/50">
                        <th className="py-2.5">Incident ID</th>
                        <th className="py-2.5">Alert Trigger Type</th>
                        <th className="py-2.5 text-center">Risk Tier</th>
                        <th className="py-2.5 text-right">Discovered At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {incidents.slice(0, 4).map((inc) => {
                        const dateObj = new Date(inc.timestamp);
                        const timeStr = isNaN(dateObj.getTime()) 
                          ? "N/A" 
                          : dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

                        return (
                          <tr key={inc.id} className="hover:bg-muted/10 transition-colors">
                            <td className="py-2.5 font-semibold font-mono text-[11px]">
                              alert-{inc.id}
                            </td>
                            <td className="py-2.5 font-medium text-slate-300">
                              {inc.type === "fire" 
                                ? `Warning: Modern fire activity detected in ${inc.camera.split(' · ')[0]}`
                                : `Notice: Moderate smoke signatures detected in ${inc.camera.split(' · ')[0]}`
                              }
                            </td>
                            <td className="py-2.5 text-center">
                              <span className={cn(
                                "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                                inc.risk_level === "CRITICAL" && "bg-red-500/10 text-red-500 border border-red-500/20",
                                inc.risk_level === "DANGER" && "bg-orange-500/10 text-orange-500 border border-orange-500/20",
                                inc.risk_level === "WARNING" && "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20",
                                inc.risk_level === "SAFE" && "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
                              )}>
                                {inc.risk_level}
                              </span>
                            </td>
                            <td className="py-2.5 text-right text-muted-foreground font-mono">
                              {timeStr}
                            </td>
                          </tr>
                        );
                      })}
                      {incidents.length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-muted-foreground">
                            No alarm incidents logged in system.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* YOLO Feeds / Config Card */}
            <div className="space-y-4">
              {/* Telemetry / Weights info */}
              <div className="rounded-2xl border border-border bg-card p-5 shadow-card space-y-4">
                {/* Feeds */}
                <div className="flex items-start gap-3">
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-800 text-muted-foreground shrink-0">
                    <Database className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-200">YOLO Active Feeds</h4>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Telemetry History. Record manual check times or define frame dumps.
                    </p>
                  </div>
                </div>

                {/* Weights */}
                <div className="flex items-start gap-3 pt-2 border-t border-border/30">
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-800 text-muted-foreground shrink-0">
                    <Award className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-200">YOLOv8 Weights</h4>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      File Model: best.pt (Fire/Smoke Dual-Class Model).
                    </p>
                  </div>
                </div>
              </div>

              {/* Launch Live Monitoring Button */}
              <Link 
                to="/live" 
                className="flex items-center justify-center gap-2 w-full py-3 bg-rose-600 rounded-lg text-white font-semibold text-sm transition-all hover:bg-rose-700 hover:scale-[1.02] shadow-elegant cursor-pointer"
              >
                <Radio className="h-4 w-4" />
                Launch Live Monitoring
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
