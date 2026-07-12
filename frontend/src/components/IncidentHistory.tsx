import { useState, useEffect } from "react";
import {
  AlertCircle,
  Clock,
  ShieldAlert,
  FileText,
  CheckCircle2,
  ChevronRight,
  Filter,
} from "lucide-react";

interface Incident {
  id: string;
  location: string;
  risk: "SAFE" | "WARNING" | "DANGER" | "CRITICAL";
  startTime: string;
  endTime: string | null;
  duration: string;
  maxSeverity: number;
  screenshots: number;
}

export function IncidentHistory() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [filter, setFilter] = useState<"all" | "active" | "critical">("all");
  const [loading, setLoading] = useState(true);

  const mockIncidents: Incident[] = [
    {
      id: "INC-001",
      location: "Electrical Control Room",
      risk: "CRITICAL",
      startTime: "2026-07-06 14:30",
      endTime: "2026-07-06 14:45",
      duration: "15 min",
      maxSeverity: 92,
      screenshots: 8,
    },
    {
      id: "INC-002",
      location: "Raw Material Warehouse",
      risk: "DANGER",
      startTime: "2026-07-06 12:00",
      endTime: null, // Active
      duration: "Ongoing",
      maxSeverity: 78,
      screenshots: 12,
    },
    {
      id: "INC-003",
      location: "Production Line A",
      risk: "WARNING",
      startTime: "2026-07-06 10:15",
      endTime: "2026-07-06 10:45",
      duration: "30 min",
      maxSeverity: 45,
      screenshots: 5,
    },
  ];

  const fetchIncidents = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/incidents");
      if (res.ok) {
        const data = await res.json();
        setIncidents(data || []);
      } else {
        setIncidents(mockIncidents);
      }
    } catch (e) {
      console.error("Failed to fetch incidents:", e);
      setIncidents(mockIncidents);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
    const interval = setInterval(fetchIncidents, 5000);
    return () => clearInterval(interval);
  }, []);

  const filteredIncidents = incidents.filter((inc) => {
    if (filter === "critical") return inc.risk === "CRITICAL";
    if (filter === "active") return inc.endTime === null;
    return true;
  });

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

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      return (
        date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
        " · " +
        date.toLocaleDateString([], { month: "short", day: "numeric" })
      );
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 grid place-items-center rounded-xl bg-indigo-500/10 text-indigo-500">
            <FileText className="h-5 w-5 text-indigo-500" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">📋 INCIDENT HISTORY LOGS</h1>
            <p className="text-xs text-muted-foreground">
              Historical records of fire, smoke, and heat-related security alerts.
            </p>
          </div>
        </div>
      </div>

      {/* Filters and Search toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-muted/20 p-4 rounded-xl border border-border">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-semibold text-muted-foreground mr-2">Filter Records:</span>

          <button
            onClick={() => setFilter("all")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filter === "all"
                ? "bg-[#1976D2] text-white shadow-elegant"
                : "bg-card border border-border text-muted-foreground hover:bg-accent"
            }`}
          >
            📊 All Incidents
          </button>

          <button
            onClick={() => setFilter("active")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filter === "active"
                ? "bg-[#F44336] text-white shadow-elegant"
                : "bg-card border border-border text-muted-foreground hover:bg-accent"
            }`}
          >
            🔴 Active
          </button>

          <button
            onClick={() => setFilter("critical")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filter === "critical"
                ? "bg-[#8B0000] text-white shadow-elegant"
                : "bg-card border border-border text-muted-foreground hover:bg-accent"
            }`}
          >
            🚨 Critical Only
          </button>
        </div>

        <div className="text-[10px] font-mono text-muted-foreground bg-card border border-border px-3 py-1.5 rounded-lg flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 bg-green-500 rounded-full animate-ping" />
          Auto-refresh active (5s)
        </div>
      </div>

      {/* Incidents Table */}
      {loading ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-border bg-card shadow-card">
          <div className="flex flex-col items-center gap-2">
            <Clock className="h-8 w-8 text-primary animate-spin" />
            <span className="text-sm text-muted-foreground">
              Retrieving historical security logs...
            </span>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 text-xs text-muted-foreground uppercase border-b border-border">
                  <th className="px-6 py-3.5 text-left font-semibold">Incident ID</th>
                  <th className="px-6 py-3.5 text-left font-semibold">Location</th>
                  <th className="px-6 py-3.5 text-left font-semibold">Threat Level</th>
                  <th className="px-6 py-3.5 text-left font-semibold">Start / End Time</th>
                  <th className="px-6 py-3.5 text-left font-semibold">Duration</th>
                  <th className="px-6 py-3.5 text-left font-semibold">Max Severity</th>
                  <th className="px-6 py-3.5 text-left font-semibold">Media Logs</th>
                  <th className="px-6 py-3.5 text-right font-semibold">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-4 font-mono font-bold text-foreground">{inc.id}</td>
                    <td className="px-6 py-4 font-medium text-foreground">{inc.location}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-xs font-bold ${getRiskBg(inc.risk)}`}
                      >
                        {inc.risk}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-muted-foreground">
                      <div>Start: {formatDate(inc.startTime)}</div>
                      <div className="mt-0.5">
                        End:{" "}
                        {inc.endTime ? (
                          formatDate(inc.endTime)
                        ) : (
                          <span className="text-red-500 font-semibold animate-pulse">Ongoing</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-medium text-muted-foreground">{inc.duration}</td>
                    <td className="px-6 py-4">
                      <div
                        className="flex items-center gap-1.5 font-bold font-mono"
                        style={{ color: getRiskColor(inc.risk) }}
                      >
                        {inc.maxSeverity}/100
                      </div>
                    </td>
                    <td className="px-6 py-4 font-medium text-muted-foreground text-xs">
                      📷 {inc.screenshots} snapshots
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() =>
                          alert(`Showing detailed investigation report for incident ${inc.id}`)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1976D2] hover:bg-[#1565C0] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer shadow-elegant"
                      >
                        View Report
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredIncidents.length === 0 && (
            <div className="text-center p-12 bg-card">
              <AlertCircle className="mx-auto h-8 w-8 text-muted-foreground opacity-50 mb-2" />
              <h4 className="font-semibold text-foreground text-sm">
                No incidents match search query
              </h4>
              <p className="text-xs text-muted-foreground mt-1">
                There are no logged alerts matching the selected filters.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
