import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Activity, BarChart3, Building2, CheckCircle2, FileText, TrendingUp,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { lastMonthKeys, monthKey, monthLabel, STATUS_LABEL, type ReportStatus } from "@/lib/reporting";

export const Route = createFileRoute("/_authenticated/super-admin/analytics")({
  head: () => ({ meta: [{ title: "Analytics & Reports — Super Admin" }] }),
  component: AnalyticsPage,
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

const PIE_COLORS = [
  COLORS.navy, COLORS.teal, COLORS.amber, COLORS.violet, COLORS.red, COLORS.emerald, COLORS.slate,
];

interface ReportRow {
  id: string;
  category: string;
  status: string;
  urgency: string;
  project_id: string;
  created_at: string;
}

const OPEN = (s: string) => !["resolved", "closed"].includes(s);
const COUNSELING = (s: string) => ["in_counseling", "responded"].includes(s);

function AnalyticsPage() {
  const { roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [audit, setAudit] = useState<{ created_at: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_code: string; project_name: string }[]>([]);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (authLoading) return;
    if (role !== "super_admin") {
      navigate({ to: role === "project_admin" ? "/admin/dashboard" : "/user/dashboard", replace: true });
      return;
    }
    (async () => {
      setLoading(true);
      const [{ data: rep }, { data: logs }, { data: projs }] = await Promise.all([
        supabase.from("reports").select("id, category, status, urgency, project_id, created_at")
          .order("created_at", { ascending: false }).limit(4000),
        supabase.from("audit_logs").select("created_at").order("created_at", { ascending: false }).limit(4000),
        supabase.from("projects").select("id, project_code, project_name").order("project_code"),
      ]);
      setReports((rep ?? []) as ReportRow[]);
      setAudit((logs ?? []) as { created_at: string }[]);
      setProjects(projs ?? []);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, role]);

  const months = useMemo(() => lastMonthKeys(12), []);
  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.project_code])), [projects]);

  const totals = useMemo(() => {
    const open = reports.filter((r) => OPEN(r.status)).length;
    const resolved = reports.filter((r) => !OPEN(r.status)).length;
    return {
      reports: reports.length,
      open,
      resolved,
      counseling: reports.filter((r) => COUNSELING(r.status)).length,
      resolutionRate: reports.length ? Math.round((resolved / reports.length) * 100) : 0,
    };
  }, [reports]);

  const overTime = useMemo(
    () =>
      months.map((k) => {
        const monthly = reports.filter((r) => monthKey(r.created_at) === k);
        return {
          month: monthLabel(k),
          Reports: monthly.length,
          Counseling: monthly.filter((r) => COUNSELING(r.status)).length,
          Resolved: monthly.filter((r) => !OPEN(r.status)).length,
        };
      }),
    [months, reports],
  );

  const activity = useMemo(
    () =>
      months.map((k) => ({
        month: monthLabel(k),
        "Case actions": audit.filter((a) => monthKey(a.created_at) === k).length,
      })),
    [months, audit],
  );

  const statusData = useMemo(() => {
    const map = new Map<string, number>();
    reports.forEach((r) => map.set(r.status, (map.get(r.status) ?? 0) + 1));
    return [...map.entries()].map(([k, v]) => ({ name: STATUS_LABEL[k as ReportStatus] ?? k, value: v }));
  }, [reports]);

  const projectData = useMemo(() => {
    const map = new Map<string, { code: string; reports: number; resolved: number; open: number }>();
    reports.forEach((r) => {
      const code = projectName.get(r.project_id) ?? "Unknown";
      const cur = map.get(r.project_id) ?? { code, reports: 0, resolved: 0, open: 0 };
      cur.reports += 1;
      if (OPEN(r.status)) cur.open += 1;
      else cur.resolved += 1;
      map.set(r.project_id, cur);
    });
    return [...map.values()].sort((a, b) => b.reports - a.reports);
  }, [reports, projectName]);

  const axis = { fontSize: 12, fill: "#64748b" };
  const tooltip = { borderRadius: 12, border: "1px solid #e6ebf2", fontSize: 12 };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart3}
        title="Analytics & Reports"
        description="Platform-wide trends across every Compassion project, computed from live case data."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={FileText} label="Reports submitted" value={totals.reports} tone="navy" loading={loading} />
        <StatCard icon={Activity} label="Open cases" value={totals.open} tone="amber" loading={loading} />
        <StatCard icon={CheckCircle2} label="Resolution rate" value={`${totals.resolutionRate}%`} tone="green" loading={loading} />
        <StatCard icon={TrendingUp} label="In counseling" value={totals.counseling} tone="violet" loading={loading} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft) lg:col-span-2">
          <SectionTitle icon={TrendingUp} title="Reports & outcomes over time" hint="Last 12 months" />
          <div className="mt-4 h-80 w-full">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overTime} margin={{ left: -18, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="anReports" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.navy} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={COLORS.navy} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="anResolved" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.emerald} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={COLORS.emerald} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltip} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="Reports" stroke={COLORS.navy} strokeWidth={2} fill="url(#anReports)" />
                  <Area type="monotone" dataKey="Resolved" stroke={COLORS.emerald} strokeWidth={2} fill="url(#anResolved)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={BarChart3} title="Cases by status" />
          <div className="mt-4 h-80 w-full">
            {mounted && statusData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                    {statusData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltip} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              !loading && <EmptyState compact title="No case data yet" description="Status distribution appears once reports are submitted." />
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={Building2} title="Requests by project" />
          <div className="mt-4 h-72 w-full">
            {mounted && projectData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projectData} margin={{ left: -18, right: 8, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="code" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltip} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="open" name="Open" stackId="a" fill={COLORS.amber} radius={[0, 0, 0, 0]} maxBarSize={48} />
                  <Bar dataKey="resolved" name="Resolved" stackId="a" fill={COLORS.teal} radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              !loading && <EmptyState compact title="No project activity yet" description="Project comparison appears once reports arrive." />
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={Activity} title="Monthly system activity" hint="Audited case actions" />
          <div className="mt-4 h-72 w-full">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={activity} margin={{ left: -18, right: 8, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltip} />
                  <Line type="monotone" dataKey="Case actions" stroke={COLORS.violet} strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
        <SectionTitle icon={Building2} title="Project performance" hint="Resolution rate" />
        <div className="mt-4 space-y-4">
          {projectData.length === 0 && !loading && (
            <EmptyState compact title="No data" description="Performance metrics appear once reports are submitted." />
          )}
          {projectData.map((p) => {
            const rate = p.reports ? Math.round((p.resolved / p.reports) * 100) : 0;
            return (
              <div key={p.code}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">{p.code}</span>
                  <span className="text-muted-foreground">
                    {p.reports} reports · {p.open} open · {rate}% resolved
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full transition-all" style={{ width: `${rate}%`, backgroundColor: COLORS.teal }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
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
