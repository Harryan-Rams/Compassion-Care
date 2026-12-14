import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Building2, Globe, RotateCcw, Save, Settings, SlidersHorizontal } from "lucide-react";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/super-admin/settings")({
  head: () => ({ meta: [{ title: "System Settings — Super Admin" }] }),
  component: SettingsPage,
});

const STORE_KEY = "cc.sa.settings";

interface Prefs {
  workspaceName: string;
  defaultLanding: string;
  pageSize: string;
  timezone: string;
  denseTables: boolean;
  emailAlerts: boolean;
  weeklyDigest: boolean;
  securityAlerts: boolean;
}

const DEFAULTS: Prefs = {
  workspaceName: "Compassion Connect",
  defaultLanding: "/super-admin/dashboard",
  pageSize: "10",
  timezone: "Africa/Nairobi",
  denseTables: false,
  emailAlerts: true,
  weeklyDigest: true,
  securityAlerts: true,
};

const TIMEZONES = ["Africa/Nairobi", "Africa/Kampala", "Africa/Dar_es_Salaam", "UTC", "Europe/London"];

function SettingsPage() {
  const { roles, user, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saved, setSaved] = useState<Prefs>(DEFAULTS);

  useEffect(() => {
    if (authLoading) return;
    if (role !== "super_admin") {
      navigate({ to: role === "project_admin" ? "/admin/dashboard" : "/user/dashboard", replace: true });
      return;
    }
  }, [authLoading, role, navigate]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORE_KEY);
      if (stored) {
        const parsed = { ...DEFAULTS, ...(JSON.parse(stored) as Partial<Prefs>) };
        setPrefs(parsed);
        setSaved(parsed);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved);

  const save = () => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(prefs));
      setSaved(prefs);
      toast.success("Workspace preferences saved");
    } catch {
      toast.error("Could not save preferences on this device");
    }
  };

  const reset = () => {
    setPrefs(DEFAULTS);
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(DEFAULTS));
      setSaved(DEFAULTS);
    } catch {
      /* ignore */
    }
    toast.success("Preferences reset to defaults");
  };

  const env = import.meta.env.MODE === "production" ? "Production" : "Development";
  let supabaseHost = "Not configured";
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    if (url) supabaseHost = new URL(url).host;
  } catch {
    /* ignore */
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Settings}
        title="System Settings"
        description="Workspace preferences for this administration console, plus read-only environment information."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={reset} disabled={!dirty}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Reset
            </Button>
            <Button size="sm" onClick={save} disabled={!dirty}>
              <Save className="mr-1.5 h-4 w-4" /> Save changes
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
            <div className="mb-4 flex items-center gap-2">
              <Building2 className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-foreground">Workspace</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Workspace display name</Label>
                <Input value={prefs.workspaceName} onChange={(e) => setPrefs({ ...prefs, workspaceName: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Default landing page</Label>
                <Select value={prefs.defaultLanding} onValueChange={(v) => setPrefs({ ...prefs, defaultLanding: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="/super-admin/dashboard">Dashboard overview</SelectItem>
                    <SelectItem value="/super-admin/reports">Reports & cases</SelectItem>
                    <SelectItem value="/super-admin/admins">Administrators</SelectItem>
                    <SelectItem value="/super-admin/analytics">Analytics</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Rows per page</Label>
                <Select value={prefs.pageSize} onValueChange={(v) => setPrefs({ ...prefs, pageSize: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["10", "20", "25", "50"].map((n) => (
                      <SelectItem key={n} value={n}>{n} rows</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Display timezone</Label>
                <Select value={prefs.timezone} onValueChange={(v) => setPrefs({ ...prefs, timezone: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz} value={tz}>{tz.replace("_", " ")}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between rounded-xl border border-border/60 bg-slate-50/60 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">Compact tables</p>
                <p className="text-xs text-muted-foreground">Reduce row padding to fit more records on screen.</p>
              </div>
              <Switch checked={prefs.denseTables} onCheckedChange={(v) => setPrefs({ ...prefs, denseTables: v })} />
            </div>
          </section>

          <section className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
            <div className="mb-4 flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-foreground">Notifications</h2>
            </div>
            <div className="space-y-3">
              <Toggle
                label="Email alerts for new reports"
                description="Receive an email when a new confidential report is submitted."
                checked={prefs.emailAlerts}
                onChange={(v) => setPrefs({ ...prefs, emailAlerts: v })}
              />
              <Toggle
                label="Weekly activity digest"
                description="A weekly summary of cases, resolutions and registrations."
                checked={prefs.weeklyDigest}
                onChange={(v) => setPrefs({ ...prefs, weeklyDigest: v })}
              />
              <Toggle
                label="Security alerts"
                description="Notify on permission changes, account status changes and exports."
                checked={prefs.securityAlerts}
                onChange={(v) => setPrefs({ ...prefs, securityAlerts: v })}
              />
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
            <div className="mb-4 flex items-center gap-2">
              <Globe className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-foreground">Environment</h2>
            </div>
            <dl className="space-y-3 text-sm">
              <Info label="Signed in as" value={profile?.full_name ?? user?.email ?? "—"} />
              <Info label="Role" value="Super administrator" />
              <Info label="Environment" value={env} />
              <Info label="Supabase host" value={supabaseHost} mono />
            </dl>
            <p className="mt-4 rounded-xl border border-border/60 bg-slate-50/60 px-3 py-2 text-xs text-muted-foreground">
              Secrets and service-role keys are never exposed to the browser. Only the public anon key is used.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Toggle({
  label, description, checked, onChange,
}: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-slate-50/60 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "truncate font-mono text-xs" : "truncate font-medium text-foreground"}>{value}</dd>
    </div>
  );
}
