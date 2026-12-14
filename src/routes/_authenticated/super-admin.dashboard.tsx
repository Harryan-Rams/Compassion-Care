import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, Bell, Building2, CheckCircle2,
  Clock, Crown, FileText, Inbox, MessageCircleHeart, Plus, ShieldCheck,
  TrendingUp, Users,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import {
  isEmergencyReport, lastMonthKeys, monthLabel, monthKey, STATUS_LABEL, timeAgo,
  type ReportStatus,
} from "@/lib/reporting";
import { StatCard } from "@/components/super-admin/StatCard";
import { StatusBadge } from "@/components/super-admin/badges";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { initials } from "@/lib/reporting";

export const Route = createFileRoute("/_authenticated/super-admin/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard Overview — Super Admin" }] }),
  component: SuperAdminOverview,
});

const COLORS = {
  navy: "#1f3a5f",
  teal: "#3f97a5",
  amber: "#d98c1f",
  red: "#c0392b",
  violet: "#7c5cbf",
  emerald: "#2f9e7e",
  slate: "#64748b",
};

interface ReportRow {
  id: string;
  subject: string;
  category: string;
  status: string;
  urgency: string;
  project_id: string;
  created_at: string;
}

interface AuditRow {
  id: string;
  action: string;
  entity_type: string | null;
  user_id: string | null;
  created_at: string;
}

function SuperAdminOverview() {
  const { profile, roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [projectNames, setProjectNames] = useState<Map<string, string>>(new Map());
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [auditNames, setAuditNames] = useState<Map<string, string>>(new Map());
  const [counts, setCounts] = useState({
    users: 0, admins: 0, projects: 0,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (role === "project_admin") navigate({ to: "/admin/dashboard", replace: true });
    else if (role === "beneficiary") navigate({ to: "/user/dashboard", replace: true });
    if (role !== "super_admin") return;

    (async () => {
      setLoading(true);
      const [
        { data: rep },
        { data: projs },
        { data: roleRows },
        { count: users },
        { data: logs },
      ] = await Promise.all([
        supabase.from("reports").select("id, subject, category, status, urgency, project_id, created_at")
          .order("created_at", { ascending: false }).limit(2000),
        supabase.from("projects").select("id, project_code, project_name"),
        supabase.from("user_roles").select("role"),
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("audit_logs").select("id, action, entity_type, user_id, created_at")
          .order("created_at", { ascending: false }).limit(8),
      ]);

      setReports((rep ?? []) as ReportRow[]);
      setProjectNames(new Map((projs ?? []).map((p) => [p.id, p.project_code])));
      setCounts({
        users: users ?? 0,
        admins: (roleRows ?? []).filter((r) => r.role === "project_admin").length,
        projects: (projs ?? []).length,
      });
      setAudit((logs ?? []) as AuditRow[]);
      const ids = [...new Set((logs ?? []).map((l) => l.user_id).filter(Boolean))] as string[];
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles").select("id, full_name, user_number, email").in("id", ids);
        setAuditNames(new Map((profs ?? []).map((p) => [
          p.id, p.full_name ?? p.user_number ?? p.email ?? p.id.slice(0, 8),
        ])));
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, role]);

  const stats = useMemo(() => {
    const pending = reports.filter((r) => ["new", "in_review"].includes(r.status)).length;
    const counseling = reports.filter((r) => ["in_counseling", "responded"].includes(r.status)).length;
    const open = reports.filter((r) => !["resolved", "closed"].includes(r.status)).length;
    const resolved = reports.filter((r) => ["resolved", "closed"].includes(r.status)).length;
    return { total: reports.length, pending, counseling, open, resolved };
  }, [reports]);

  const series = useMemo(() => {
    const keys = lastMonthKeys(6);
    return keys.map((k) => {
      const month = reports.filter((r) => monthKey(r.created_at) === k);
      return {
        month: monthLabel(k),
        Reports: month.length,
        Counseling: month.filter((r) => ["in_counseling", "responded"].includes(r.status)).length,
      };
    });
  }, [reports]);

  const statusData = useMemo(() => {
    const map = new Map<string, number>();
    reports.forEach((r) => map.set(r.status, (map.get(r.status) ?? 0) + 1));
    return [...map.entries()].map(([k, v]) => ({
      name: STATUS_LABEL[k as ReportStatus] ?? k,
      value: v,
    }));
  }, [reports]);

  const projectData = useMemo(() => {
    const map = new Map<string, { name: string; reports: number; resolved: number }>();
    reports.forEach((r) => {
      const name = projectNames.get(r.project_id) ?? "Unknown";
      const cur = map.get(r.project_id) ?? { name, reports: 0, resolved: 0 };
      cur.reports += 1;
      if (["resolved", "closed"].includes(r.status)) cur.resolved += 1;
      map.set(r.project_id, cur);
    });
    return [...map.values()].sort((a, b) => b.reports - a.reports);
  }, [reports, projectNames]);

  const emergencies = useMemo(
    () => reports.filter((r) => isEmergencyReport(r) && !["resolved", "closed"].includes(r.status)).slice(0, 5),
    [reports],
  );

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div
        className="relative overflow-hidden rounded-3xl p-6 text-white shadow-(--shadow-elevated) md:p-8"
        style={{ background: "linear-gradient(135deg, oklch(0.25 0.07 245) 0%, oklch(0.32 0.09 230) 55%, oklch(0.55 0.10 200) 100%)" }}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(255,255,255,0.14),transparent_55%)]" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <Avatar className="h-14 w-14 border-2 border-white/30">
              <AvatarFallback className="bg-white/15 text-base font-semibold text-white">
                {initials(profile?.full_name, "SA")}
              </AvatarFallback>
            </Avatar>
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur">
                <Crown className="h-3.5 w-3.5" /> Super Admin Control Center
              </span>
              <h1 className="mt-3 text-2xl font-display font-semibold md:text-3xl">
                Welcome back{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.
              </h1>
              <p className="mt-1 text-sm text-white/75">{today}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/super-admin/reports"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-medium text-primary transition hover:bg-white/90"
            >
              <Inbox className="h-4 w-4" /> Review reports
            </Link>
            <Link
              to="/super-admin/projects"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20"
            >
              <Plus className="h-4 w-4" /> New project
            </Link>
            <Link
              to="/super-admin/notifications"
              aria-label="Notifications"
              className="relative rounded-xl border border-white/25 bg-white/10 p-2.5 backdrop-blur transition hover:bg-white/20"
            >
              <Bell className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} label="Total registered users" value={counts.users} tone="navy" loading={loading} to="/super-admin/users" />
        <StatCard icon={ShieldCheck} label="Active administrators" value={counts.admins} tone="teal" loading={loading} to="/super-admin/admins" />
        <StatCard icon={Building2} label="Total projects" value={counts.projects} tone="violet" loading={loading} to="/super-admin/projects" />
        <StatCard icon={FileText} label="Total submitted reports" value={stats.total} tone="slate" loading={loading} to="/super-admin/reports" />
        <StatCard icon={Clock} label="Pending reports" value={stats.pending} tone="amber" loading={loading} hint="New & in review" to="/super-admin/reports" />
        <StatCard icon={MessageCircleHeart} label="Counseling requests" value={stats.counseling} tone="violet" loading={loading} to="/super-admin/counseling" />
        <StatCard icon={Activity} label="Open cases" value={stats.open} tone="red" loading={loading} to="/super-admin/reports" />
        <StatCard icon={CheckCircle2} label="Resolved cases" value={stats.resolved} tone="green" loading={loading} to="/super-admin/reports" />
      </div>

      {/* Charts row 1 */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft) lg:col-span-2">
          <SectionTitle icon={TrendingUp} title="Reports & counseling over time" hint="Last 6 months" />
          <div className="mt-4 h-72 w-full">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ left: -18, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="gReports" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.navy} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={COLORS.navy} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gCounseling" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.teal} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={COLORS.teal} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e6ebf2", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="Reports" stroke={COLORS.navy} strokeWidth={2} fill="url(#gReports)" />
                  <Area type="monotone" dataKey="Counseling" stroke={COLORS.teal} strokeWidth={2} fill="url(#gCounseling)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={BarChart3} title="Cases by status" />
          <div className="mt-4 h-72 w-full">
            {mounted && statusData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={88} paddingAngle={2}>
                    {statusData.map((_, i) => (
                      <Cell key={i} fill={[COLORS.navy, COLORS.teal, COLORS.amber, COLORS.violet, COLORS.red, COLORS.emerald, COLORS.slate][i % 7]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e6ebf2", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              !loading && <EmptyState compact title="No case data yet" description="Status distribution appears once reports are submitted." />
            )}
          </div>
        </div>
      </div>

      {/* Charts row 2 */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={Building2} title="Requests by project" />
          <div className="mt-4 h-72 w-full">
            {mounted && projectData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projectData} margin={{ left: -18, right: 8, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e6ebf2", fontSize: 12 }} />
                  <Bar dataKey="reports" name="Reports" fill={COLORS.teal} radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              !loading && <EmptyState compact title="No project activity yet" description="Project comparison appears once reports arrive." />
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={BarChart3} title="Project performance" hint="Resolution rate" />
          <div className="mt-4 space-y-3">
            {projectData.length === 0 && !loading && (
              <EmptyState compact title="No data" description="Performance metrics appear once reports are submitted." />
            )}
            {projectData.map((p) => {
              const rate = p.reports ? Math.round((p.resolved / p.reports) * 100) : 0;
              return (
                <div key={p.name}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-foreground">{p.name}</span>
                    <span className="text-muted-foreground">{p.reports} reports · {rate}% resolved</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: `${rate}%`, backgroundColor: COLORS.teal }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Emergency + activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-red-200 bg-card shadow-(--shadow-soft)">
          <div className="flex items-center justify-between border-b border-red-100 bg-red-50/70 px-5 py-3">
            <div className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="h-4 w-4" />
              <h2 className="text-sm font-semibold uppercase tracking-wide">Emergency alerts</h2>
            </div>
            <Link to="/super-admin/assistance" className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline">
              Open all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-border">
            {!loading && emergencies.length === 0 && (
              <EmptyState compact title="No emergency cases" description="Abuse-related and high-urgency cases will surface here." />
            )}
            {emergencies.map((e) => (
              <Link
                key={e.id}
                to="/super-admin/reports"
                className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-red-50/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{e.subject}</p>
                  <p className="text-xs text-muted-foreground">
                    {projectNames.get(e.project_id) ?? "—"} · {timeAgo(e.created_at)}
                  </p>
                </div>
                <StatusBadge status={e.status} />
              </Link>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Recent platform activity
            </h2>
            <Link to="/super-admin/audit-logs" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              Audit logs <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-border">
            {!loading && audit.length === 0 && (
              <EmptyState compact title="No activity recorded" description="Administrative and case actions appear here." />
            )}
            {audit.map((l) => (
              <div key={l.id} className="flex items-center gap-3 px-5 py-3">
                <div className="h-8 w-8 shrink-0 rounded-lg bg-muted grid place-items-center text-muted-foreground">
                  <Activity className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">
                    <span className="font-medium">{l.user_id ? auditNames.get(l.user_id) ?? "System" : "System"}</span>
                    {" · "}
                    <span className="font-mono text-xs">{l.action}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {l.entity_type ?? "—"} · {timeAgo(l.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Quick actions */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Quick actions</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <QuickAction to="/super-admin/users" icon={Users} title="Manage users" tone="navy" />
          <QuickAction to="/super-admin/projects" icon={Building2} title="Manage projects" tone="teal" />
          <QuickAction to="/super-admin/security" icon={ShieldCheck} title="Security & permissions" tone="violet" />
          <QuickAction to="/super-admin/analytics" icon={BarChart3} title="Analytics" tone="slate" />
        </div>
      </section>
    </div>
  );
}

function SectionTitle({
  icon: Icon, title, hint,
}: { icon: typeof Activity; title: string; hint?: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-accent" />
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </div>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

function QuickAction({
  to, icon: Icon, title, tone,
}: { to: string; icon: typeof Users; title: string; tone: "navy" | "teal" | "violet" | "slate" }) {
  const tones = {
    navy: "bg-primary/5 text-primary border-primary/15 hover:bg-primary/10",
    teal: "bg-accent/5 text-accent border-accent/15 hover:bg-accent/10",
    violet: "bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100",
    slate: "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100",
  } as const;
  return (
    <Link to={to as never} className={`flex items-center gap-3 rounded-2xl border p-4 transition ${tones[tone]}`}>
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/70">
        <Icon className="h-5 w-5" />
      </div>
      <span className="text-sm font-semibold">{title}</span>
    </Link>
  );
}
