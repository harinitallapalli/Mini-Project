import { createFileRoute } from "@tanstack/react-router";
import { Flame, Cloud, Camera, TrendingUp, Clock, Target, Download } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/reports")({
  head: () => ({ meta: [{ title: "Reports & Analytics · PredictSafe Fire & Smoke Monitor" }] }),
  component: ReportsPage,
});

interface AnalyticsPayload {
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

function ReportsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchReportsData = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/analytics");
      if (res.ok) {
        const payload = await res.json();
        setData(payload);
      }
    } catch (err) {
      console.error("Error fetching reports data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReportsData();
  }, []);

  const totals = data?.totals || {
    total: 0,
    fire: 0,
    smoke: 0,
    today: 0,
    week: 0,
    month: 0,
    avgSeverity: 0,
    maxGrowthRate: 0,
    criticalAlertsCount: 0,
    avgConfidence: 0.9,
    peakHour: "N/A",
    topCamera: "CAM-01 · Warehouse A",
  };

  const summary = [
    { label: "Total Detections", value: totals.total, icon: TrendingUp, hint: "All-time logged" },
    {
      label: "Fire Count",
      value: totals.fire,
      icon: Flame,
      hint: `Critical Alerts: ${totals.criticalAlertsCount}`,
    },
    {
      label: "Smoke Count",
      value: totals.smoke,
      icon: Cloud,
      hint: `Max growth: ${totals.maxGrowthRate}%`,
    },
    {
      label: "Monthly Alerts",
      value: totals.month,
      icon: Camera,
      hint: "Surveillance window (30d)",
    },
  ];

  const timeSeries = data?.timeSeries || [];
  const hourly = data?.hourly || [];
  const cameraStats = data?.cameraStats || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Detection insights and operational patterns over time.
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg gradient-fire px-4 py-2 text-sm font-medium text-white shadow-elegant hover:scale-[1.02] cursor-pointer print:hidden"
        >
          <Download className="h-4 w-4" />
          Print Report
        </button>
      </div>

      {loading ? (
        <div className="py-20 text-center text-sm text-muted-foreground">
          Loading analytics reports...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {summary.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.label}
                  className="rounded-2xl border border-border bg-card p-5 shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      {s.label}
                    </div>
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <div className="mt-2 text-3xl font-bold">{s.value}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{s.hint}</div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
              <h3 className="font-semibold">Fire Detection Trend</h3>
              <p className="text-xs text-muted-foreground">14-day trailing window</p>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" fontSize={11} stroke="var(--muted-foreground)" />
                  <YAxis fontSize={11} stroke="var(--muted-foreground)" />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="fire"
                    stroke="var(--fire)"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
              <h3 className="font-semibold">Smoke Detection Trend</h3>
              <p className="text-xs text-muted-foreground">14-day trailing window</p>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" fontSize={11} stroke="var(--muted-foreground)" />
                  <YAxis fontSize={11} stroke="var(--muted-foreground)" />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="smoke"
                    stroke="var(--smoke)"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
              <h3 className="font-semibold">Daily Alerts (by hour)</h3>
              <p className="text-xs text-muted-foreground">Distribution across a 24h window</p>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={hourly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="hour"
                    fontSize={10}
                    stroke="var(--muted-foreground)"
                    interval={2}
                  />
                  <YAxis fontSize={11} stroke="var(--muted-foreground)" />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                  <Bar dataKey="alerts" fill="var(--fire)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
              <h3 className="font-semibold">Detections by Camera</h3>
              <p className="text-xs text-muted-foreground">Logged breakdown</p>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={cameraStats} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" fontSize={11} stroke="var(--muted-foreground)" />
                  <YAxis
                    dataKey="camera"
                    type="category"
                    fontSize={11}
                    stroke="var(--muted-foreground)"
                    width={70}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                  <Bar dataKey="detections" fill="var(--ember)" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                icon: Camera,
                label: "Most Active Camera",
                value: totals.topCamera,
                tint: "var(--fire)",
              },
              {
                icon: Clock,
                label: "Peak Detection Time",
                value: totals.peakHour,
                tint: "var(--ember)",
              },
              {
                icon: Target,
                label: "Avg Confidence Score",
                value: `${(totals.avgConfidence * 100).toFixed(0)}%`,
                tint: "var(--success)",
              },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.label}
                  className="rounded-2xl border border-border bg-card p-5 shadow-card"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="grid h-10 w-10 place-items-center rounded-xl text-white"
                      style={{ background: m.tint }}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">
                        {m.label}
                      </div>
                      <div className="font-semibold">{m.value}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
