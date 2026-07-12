import { createFileRoute } from "@tanstack/react-router";
import { Eye, Download, Flame, Cloud, Images } from "lucide-react";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/gallery")({
  head: () => ({ meta: [{ title: "Screenshots Gallery · PredictSafe Fire & Smoke Monitor" }] }),
  component: GalleryPage,
});

interface ScreenshotItem {
  filename: string;
  url: string;
  timestamp: string;
  date: string;
  time: string;
  type: string;
  camera: string;
  risk_level: string;
  confidence: number;
  severity: number;
}

function GalleryPage() {
  const [filter, setFilter] = useState<"all" | "fire" | "smoke">("all");
  const [items, setItems] = useState<ScreenshotItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchScreenshots = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/screenshots");
      if (res.ok) {
        const data = await res.json();
        setItems(data);
      }
    } catch (err) {
      console.error("Error loading screenshots gallery:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchScreenshots();

    // Listen to real-time events to refresh gallery when a new screenshot is saved
    const ws = new WebSocket("ws://localhost:8000/api/ws");
    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.event === "detection_update") {
          // If detection is active, a screenshot might have been saved. Refresh list.
          if (payload.data.risk !== "SAFE") {
            fetchScreenshots();
          }
        }
      } catch (err) {
        console.error("Error updating screenshot gallery on WS frame:", err);
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  const filteredItems = items.filter(
    (item) => filter === "all" || item.type.toLowerCase() === filter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Screenshots Gallery</h1>
          <p className="text-sm text-muted-foreground">
            Captured detection frames from monitored camera feeds.
          </p>
        </div>
        <div className="flex gap-1 rounded-lg border border-border bg-card p-1 shadow-card">
          {(["all", "fire", "smoke"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-md px-4 py-1.5 text-sm font-medium capitalize transition-all",
                filter === f
                  ? "gradient-fire text-white shadow-elegant"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-sm text-muted-foreground">
          Loading screenshot gallery...
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredItems.map((a, idx) => (
            <div
              key={idx}
              className="group overflow-hidden rounded-2xl border border-border bg-card shadow-card transition-all hover:shadow-elegant hover:-translate-y-0.5"
            >
              <div className="relative aspect-video overflow-hidden bg-muted">
                <img
                  src={a.url}
                  alt="Detection Frame"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
                <div className="absolute left-3 top-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur",
                      a.type === "fire"
                        ? "bg-[color:var(--fire)]/90"
                        : "bg-[color:var(--smoke)]/90",
                    )}
                  >
                    {a.type === "fire" ? (
                      <Flame className="h-3 w-3" />
                    ) : (
                      <Cloud className="h-3 w-3" />
                    )}
                    {a.type}
                  </span>
                </div>
                <div className="absolute bottom-3 left-3 right-3 flex translate-y-2 gap-1.5 opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 rounded-md bg-white/95 px-2 py-1.5 text-xs font-medium text-slate-900 hover:bg-white text-center"
                  >
                    <Eye className="mx-auto h-3.5 w-3.5" />
                  </a>
                  <a
                    href={a.url}
                    download={a.filename}
                    className="flex-1 rounded-md bg-white/95 px-2 py-1.5 text-xs font-medium text-slate-900 hover:bg-white text-center"
                  >
                    <Download className="mx-auto h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <div className="truncate text-sm font-semibold">
                    {a.camera || "Uploaded Media"}
                  </div>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                      a.risk_level === "CRITICAL" && "bg-red-500/10 text-red-500",
                      a.risk_level === "DANGER" && "bg-orange-500/10 text-orange-500",
                      a.risk_level === "WARNING" && "bg-yellow-500/10 text-yellow-600",
                      a.risk_level === "SAFE" && "bg-green-500/10 text-green-500",
                    )}
                  >
                    {a.risk_level}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-mono text-[10px]">
                    Conf: {((a.confidence || 0.9) * 100).toFixed(0)}%
                  </span>
                  <span>
                    {a.date} · {a.time}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-border bg-card py-20 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-muted">
        <Images className="h-7 w-7 text-muted-foreground" />
      </div>
      <h3 className="mt-4 font-semibold">No screenshots found</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Captured frames from fire and smoke alerts will appear here once monitoring begins.
      </p>
    </div>
  );
}
