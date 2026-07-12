import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Save, SlidersHorizontal, Camera, Bell, Cog, Users, Trash2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Settings · Fire & Smoke Monitor" }] }),
  component: SettingsPage,
});

const tabs = [
  { id: "general", label: "General", icon: Cog },
  { id: "camera", label: "Camera", icon: Camera },
  { id: "alerts", label: "Alerts", icon: Bell },
  { id: "detection", label: "Detection", icon: SlidersHorizontal },
  { id: "users", label: "Operators", icon: Users },
] as const;

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex items-start justify-between gap-4 rounded-xl border border-border bg-card p-4 cursor-pointer transition-colors hover:bg-accent/40">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors",
          checked ? "bg-primary" : "bg-muted",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-5" : "translate-x-0.5",
          )}
        />
      </button>
    </label>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

const inputCls =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-primary";

interface DBUser {
  id: number;
  username: string;
  fullname: string;
  email: string;
  role: string;
  status: string;
  added_at: string;
}

function SettingsPage() {
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("general");
  const [toggles, setToggles] = useState({
    alerts: true,
    sound: true,
    notifications: true,
    capture: true,
  });
  const [thresholds, setThresholds] = useState({ conf: 75, fire: 80, smoke: 65 });
  const [users, setUsers] = useState<DBUser[]>([]);
  const [newUser, setNewUser] = useState({
    username: "",
    fullname: "",
    email: "",
    role: "Operator",
  });

  const fetchUsers = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(data);
      }
    } catch (e) {
      console.error("Failed to fetch operators directory:", e);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.username || !newUser.fullname || !newUser.email) return;
    try {
      const res = await fetch("http://localhost:8000/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newUser,
          username: newUser.username.toLowerCase().trim().replace(/\s+/g, "_"),
        }),
      });
      if (res.ok) {
        setNewUser({ username: "", fullname: "", email: "", role: "Operator" });
        fetchUsers();
      } else {
        const err = await res.json();
        alert(`Error: ${err.detail || "Could not register user."}`);
      }
    } catch (e) {
      console.error("Failed to create operator:", e);
    }
  };

  const handleDeleteUser = async (id: number) => {
    if (!confirm("Are you sure you want to delete this operator account?")) return;
    try {
      const res = await fetch(`http://localhost:8000/api/users/${id}`, { method: "DELETE" });
      if (res.ok) {
        fetchUsers();
      }
    } catch (e) {
      console.error("Failed to delete user:", e);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure detection, cameras, and alert preferences.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="space-y-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
                  tab === t.id
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </nav>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
          {tab === "general" && (
            <div className="space-y-4">
              <h2 className="font-semibold">General</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="System Name">
                  <input className={inputCls} defaultValue="Fire & Smoke Monitor" />
                </Field>
                <Field label="Organization">
                  <input className={inputCls} defaultValue="Acme Industrial Co." />
                </Field>
                <Field label="Timezone">
                  <select className={inputCls}>
                    <option>UTC+00:00 London</option>
                    <option>UTC-05:00 New York</option>
                    <option>UTC+05:30 Mumbai</option>
                  </select>
                </Field>
                <Field label="Language">
                  <select className={inputCls}>
                    <option>English (US)</option>
                    <option>Español</option>
                    <option>Français</option>
                  </select>
                </Field>
              </div>
              <SaveBtn />
            </div>
          )}

          {tab === "camera" && (
            <div className="space-y-4">
              <h2 className="font-semibold">Camera Settings</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Camera Source">
                  <input className={inputCls} defaultValue="rtsp://192.168.1.42:554/stream1" />
                </Field>
                <Field label="Resolution">
                  <select className={inputCls}>
                    <option>1920×1080 (Full HD)</option>
                    <option>1280×720 (HD)</option>
                    <option>3840×2160 (4K)</option>
                  </select>
                </Field>
                <Field label="FPS">
                  <select className={inputCls}>
                    <option>30</option>
                    <option>25</option>
                    <option>60</option>
                  </select>
                </Field>
                <Field label="Codec">
                  <select className={inputCls}>
                    <option>H.264</option>
                    <option>H.265 / HEVC</option>
                  </select>
                </Field>
              </div>
              <SaveBtn />
            </div>
          )}

          {tab === "alerts" && (
            <div className="space-y-4">
              <h2 className="font-semibold">Alert Settings</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Toggle
                  checked={toggles.alerts}
                  onChange={(v) => setToggles({ ...toggles, alerts: v })}
                  label="Enable Alerts"
                  hint="Show in-app notifications for detections"
                />
                <Toggle
                  checked={toggles.sound}
                  onChange={(v) => setToggles({ ...toggles, sound: v })}
                  label="Alarm Sound"
                  hint="Play audio alarm on fire detections"
                />
                <Toggle
                  checked={toggles.notifications}
                  onChange={(v) => setToggles({ ...toggles, notifications: v })}
                  label="Push Notifications"
                  hint="Send to registered mobile devices"
                />
                <Toggle
                  checked={toggles.capture}
                  onChange={(v) => setToggles({ ...toggles, capture: v })}
                  label="Screenshot Capture"
                  hint="Save snapshot frame for every alert"
                />
              </div>
              <SaveBtn />
            </div>
          )}

          {tab === "detection" && (
            <div className="space-y-5">
              <h2 className="font-semibold">Detection Settings</h2>
              {(
                [
                  {
                    key: "conf",
                    label: "Confidence Threshold",
                    hint: "Minimum confidence to trigger an alert",
                  },
                  {
                    key: "fire",
                    label: "Fire Sensitivity",
                    hint: "Higher values increase fire detection sensitivity",
                  },
                  {
                    key: "smoke",
                    label: "Smoke Sensitivity",
                    hint: "Higher values increase smoke detection sensitivity",
                  },
                ] as const
              ).map((s) => (
                <div key={s.key} className="rounded-xl border border-border p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium">{s.label}</div>
                      <div className="text-xs text-muted-foreground">{s.hint}</div>
                    </div>
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-sm text-primary">
                      {thresholds[s.key]}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={99}
                    value={thresholds[s.key]}
                    onChange={(e) => setThresholds({ ...thresholds, [s.key]: +e.target.value })}
                    className="mt-3 w-full accent-[color:var(--fire)]"
                  />
                </div>
              ))}
              <SaveBtn />
            </div>
          )}

          {tab === "users" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <h2 className="font-semibold">Operator Access Directory</h2>
                  <p className="text-xs text-muted-foreground">
                    Register and manage terminal operator roles and security clearance.
                  </p>
                </div>
              </div>

              {/* Operator Add Form */}
              <form
                onSubmit={handleAddUser}
                className="rounded-xl border border-border bg-muted/30 p-4 space-y-4"
              >
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Add New Operator
                </h3>
                <div className="grid gap-4 sm:grid-cols-4">
                  <Field label="Full Name">
                    <input
                      required
                      placeholder="e.g. Liam Foster"
                      className={inputCls}
                      value={newUser.fullname}
                      onChange={(e) => setNewUser({ ...newUser, fullname: e.target.value })}
                    />
                  </Field>
                  <Field label="Username">
                    <input
                      required
                      placeholder="e.g. liam_f"
                      className={inputCls}
                      value={newUser.username}
                      onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    />
                  </Field>
                  <Field label="Email Address">
                    <input
                      required
                      type="email"
                      placeholder="liam@predictsafe.co"
                      className={inputCls}
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    />
                  </Field>
                  <Field label="Role Level">
                    <select
                      className={inputCls}
                      value={newUser.role}
                      onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                    >
                      <option>Operator</option>
                      <option>Supervisor</option>
                      <option>Administrator</option>
                    </select>
                  </Field>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary hover:bg-primary/95 px-4 py-2 text-xs font-semibold text-white cursor-pointer shadow-elegant"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Operator
                  </button>
                </div>
              </form>

              {/* Operator Directory Table */}
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/40 text-xs text-muted-foreground uppercase border-b border-border">
                      <th className="px-4 py-3 text-left font-semibold">Operator Info</th>
                      <th className="px-4 py-3 text-left font-semibold">Role</th>
                      <th className="px-4 py-3 text-left font-semibold">System Access</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-foreground">{u.fullname}</div>
                          <div className="text-xs text-muted-foreground">
                            @{u.username} · {u.email}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-foreground">
                          <span
                            className={`inline-flex rounded px-1.5 py-0.5 ${
                              u.role === "Administrator"
                                ? "bg-indigo-500/10 text-indigo-500"
                                : u.role === "Supervisor"
                                  ? "bg-amber-500/10 text-amber-500"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 rounded-full bg-green-500/10 px-2 py-0.5 text-xs font-semibold text-green-500">
                            <span className="h-1 w-1 bg-green-500 rounded-full" />
                            {u.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            className="text-red-500 hover:text-red-600 rounded p-1.5 transition-colors cursor-pointer hover:bg-red-500/10"
                            disabled={u.username === "alex_kim"}
                            title={
                              u.username === "alex_kim"
                                ? "Protected Operator Profile"
                                : "Revoke Access"
                            }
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
          )}
        </div>
      </div>
    </div>
  );
}

function SaveBtn() {
  return (
    <button className="inline-flex items-center gap-2 rounded-lg gradient-fire px-4 py-2 text-sm font-medium text-white shadow-elegant transition-transform hover:scale-[1.02]">
      <Save className="h-4 w-4" />
      Save Changes
    </button>
  );
}
