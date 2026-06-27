import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Radio,
  Bell,
  Images,
  BarChart3,
  Settings,
  LogOut,
  Search,
  BellRing,
  Flame,
  Sun,
  Moon,
  ChevronDown,
  ShieldAlert,
  RefreshCw,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fetchStatus, connectWebSocket, BASE_URL, restoreDatabase } from "@/lib/api";

const navItems = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/live", label: "Live Monitoring", icon: Radio },
  { to: "/alerts", label: "Alerts History", icon: Bell },
  { to: "/gallery", label: "Screenshots Gallery", icon: Images },
  { to: "/reports", label: "Reports & Analytics", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function AppLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const now = useClock();
  const [dark, setDark] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [liveRisk, setLiveRisk] = useState("SAFE");
  const [monitoringActive, setMonitoringActive] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    // Initial fetch of system state
    const fetchInitialState = async () => {
      try {
        const statusRes = await fetchStatus();
        setMonitoringActive(statusRes.monitoring_active);
      } catch (e) {
        console.error("Failed to load initial status:", e);
      }
      try {
        const res = await fetch(`${BASE_URL}/risk`);
        if (res.ok) {
          const data = await res.json();
          setLiveRisk(data.risk);
        }
      } catch (e) {
        console.error("Failed to load initial risk:", e);
      }
    };
    fetchInitialState();

    // WS updates
    const ws = connectWebSocket((payload) => {
      if (payload.event === "detection_update") {
        setLiveRisk(payload.data.risk);
        setMonitoringActive(payload.data.status === "active");
      }
    });

    return () => {
      if (ws) ws.close();
    };
  }, []);

  const handleRestore = async () => {
    setRestoring(true);
    try {
      await restoreDatabase();
      window.location.reload();
    } catch (e) {
      console.error(e);
      alert("Failed to restore database");
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        {/* Sidebar Header Brand */}
        <div className="flex items-center gap-3 px-6 py-6 border-b border-sidebar-border/30">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-red-950/40 border border-red-500/30 text-red-500 shadow-elegant">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wider leading-tight text-white uppercase">Predictsafe</div>
            <div className="text-[10px] font-semibold tracking-widest text-cyan-400 uppercase">Fire & Smoke AI</div>
          </div>
        </div>

        {/* Active System State Box */}
        <div className="mx-4 my-4 rounded-xl bg-slate-950/50 border border-slate-800/80 p-4">
          <div className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">Active System State</div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Risk Assessment:</span>
            <span className={cn(
              "rounded px-2 py-0.5 text-xs font-bold uppercase border",
              liveRisk === "SAFE" && "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
              liveRisk === "WARNING" && "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
              liveRisk === "DANGER" && "bg-orange-500/10 text-orange-400 border-orange-500/20",
              liveRisk === "CRITICAL" && "bg-red-500/10 text-red-400 border-red-500/20",
            )}>
              {liveRisk}
            </span>
          </div>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 space-y-1 px-3">
          {navItems.map((item) => {
            const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "group flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-all border-l-4",
                  active
                    ? "bg-slate-900/60 text-white border-rose-500 shadow-elegant"
                    : "text-sidebar-foreground/70 hover:bg-slate-900/30 hover:text-white border-transparent",
                )}
              >
                <Icon className={cn("h-4 w-4", active && "text-rose-500")} />
                <span>{item.label}</span>
                {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-rose-500 pulse-ring" />}
              </Link>
            );
          })}
        </nav>

        <div className="m-3 rounded-xl border border-sidebar-border bg-[color:var(--sidebar-accent)]/40 p-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="h-2 w-2 rounded-full bg-[color:var(--success)] pulse-ring" />
            <span className="text-sidebar-foreground/80">System Healthy</span>
          </div>
          <div className="mt-2 text-xs text-sidebar-foreground/60">All 6 cameras online</div>
        </div>

        <button className="mx-3 mb-4 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-[color:var(--sidebar-accent)] hover:text-white">
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </aside>

      {/* Main Container */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-border bg-background/80 px-4 backdrop-blur-md md:px-8">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              placeholder="Search alerts, cameras, reports…"
              className="h-10 w-full rounded-lg border border-border bg-muted/40 pl-9 pr-3 text-sm outline-none transition-colors focus:border-primary focus:bg-background"
            />
          </div>

          <div className="hidden items-center gap-1 rounded-lg bg-muted/50 px-3 py-1.5 text-xs font-mono text-muted-foreground md:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--success)]" />
            {now ? `${now.toLocaleTimeString()} · ${now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}` : 'Loading...'}
          </div>

          {/* Restore Demo Data Button */}
          <button
            onClick={handleRestore}
            disabled={restoring}
            className="flex items-center gap-1.5 h-10 px-3 rounded-lg border border-border bg-card text-xs font-medium text-muted-foreground transition-all hover:text-foreground hover:bg-accent disabled:opacity-50"
            title="Re-seed database from dataset"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", restoring && "animate-spin")} />
            <span className="hidden sm:inline">Restore Demo Data</span>
          </button>

          {/* Engine Online/Offline Badge */}
          <span className={cn(
            "flex items-center gap-1.5 h-10 px-3 rounded-lg border text-xs font-bold uppercase",
            monitoringActive 
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
              : "bg-slate-500/10 text-slate-400 border-slate-500/20"
          )}>
            <span className={cn("h-1.5 w-1.5 rounded-full", monitoringActive ? "bg-emerald-400 animate-pulse" : "bg-slate-400")} />
            Engine {monitoringActive ? "Online" : "Offline"}
          </span>

          <button
            onClick={() => setDark((v) => !v)}
            className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Toggle theme"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button className="relative grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:text-foreground">
            <BellRing className="h-4 w-4" />
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary pulse-ring" />
          </button>

          <div className="relative">
            <button
              onClick={() => setProfileOpen((v) => !v)}
              className="flex items-center gap-2 rounded-lg border border-border bg-card py-1.5 pl-1.5 pr-2.5 text-sm transition-colors hover:bg-accent"
            >
              <div className="grid h-7 w-7 place-items-center rounded-md gradient-fire text-xs font-bold text-white">AK</div>
              <div className="hidden text-left md:block">
                <div className="text-xs font-medium leading-tight">Alex Kim</div>
                <div className="text-[10px] text-muted-foreground">Operator</div>
              </div>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </button>
            {profileOpen && (
              <div className="absolute right-0 top-12 w-48 rounded-lg border border-border bg-popover p-1 shadow-elegant animate-fade-in-up">
                {["Profile", "Preferences", "Help & Docs", "Sign out"].map((l) => (
                  <button key={l} className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent">{l}</button>
                ))}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
