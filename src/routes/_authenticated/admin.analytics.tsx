import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity, BarChart3, CheckCircle2, FileText, TrendingUp,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import {
  CATEGORY_LABEL, URGENCY_LABEL, lastMonthKeys, monthKey, monthLabel,
  STATUS_LABEL, type ReportCategory, type ReportStatus, type ReportUrgency,
} from "@/lib/reporting";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  head: () => ({ meta: [{ title: "Project Analytics — Project Admin" }] }),
  component: ProjectAnalytics,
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
  created_at: string;
}

const OPEN = (s: string) => !["resolved", "closed"].includes(s);
const COUNSELING = (s: string) => ["in_counseling", "responded", "escalated"].includes(s);

function ProjectAnalytics() {
  const { profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [reports, setReports] = useState<ReportRow[]>([]);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      // RLS scopes this to the administrator's own project.
      const { data } = await supabase
        .from("reports")
        .select("id, category, status, urgency, created_at")
        .order("created_at", { ascending: false })
        .limit(4000);
      setReports((data ?? []) as ReportRow[]);
      setLoading(false);
    })();
  }, [profile?.project_id]);

  const months = useMemo(() => lastMonthKeys(12), []);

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

  const statusData = useMemo(() => {
    const map = new Map<string, number>();
    reports.forEach((r) => map.set(r.status, (map.get(r.status) ?? 0) + 1));
    return [...map.entries()].map(([k, v]) => ({ name: STATUS_LABEL[k as ReportStatus] ?? k, value: v }));
  }, [reports]);

  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    reports.forEach((r) => map.set(r.category, (map.get(r.category) ?? 0) + 1));
    return [...map.entries()]
      .map(([k, v]) => ({ name: CATEGORY_LABEL[k as ReportCategory] ?? k, value: v }))
      .sort((a, b) => b.value - a.value);
  }, [reports]);

  const urgencyData = useMemo(() => {
    const order: ReportUrgency[] = ["low", "medium", "high", "critical"];
    const map = new Map<string, number>();
    reports.forEach((r) => map.set(r.urgency, (map.get(r.urgency) ?? 0) + 1));
    return order.map((u) => ({ name: URGENCY_LABEL[u], value: map.get(u) ?? 0 }));
  }, [reports]);

  const axis = { fontSize: 12, fill: "#64748b" };
  const tooltip = { borderRadius: 12, border: "1px solid #e6ebf2", fontSize: 12 };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart3}
        title="Project Analytics"
        description="Trends and outcomes for your project, computed from live case data. Only your project's reports are included."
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
                    <linearGradient id="paReports" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.navy} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={COLORS.navy} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="paResolved" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS.emerald} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={COLORS.emerald} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltip} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="Reports" stroke={COLORS.navy} strokeWidth={2} fill="url(#paReports)" />
                  <Area type="monotone" dataKey="Resolved" stroke={COLORS.emerald} strokeWidth={2} fill="url(#paResolved)" />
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
          <SectionTitle icon={FileText} title="Requests by category" />
          <div className="mt-4 h-72 w-full">
            {mounted && categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} layout="vertical" margin={{ left: 40, right: 12, top: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" horizontal={false} />
                  <XAxis type="number" tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" tick={axis} axisLine={false} tickLine={false} width={110} />
                  <Tooltip contentStyle={tooltip} />
                  <Bar dataKey="value" name="Reports" fill={COLORS.teal} radius={[0, 6, 6, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              !loading && <EmptyState compact title="No category data yet" description="Category breakdown appears once reports arrive." />
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
          <SectionTitle icon={Activity} title="Cases by urgency" />
          <div className="mt-4 h-72 w-full">
            {mounted && reports.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={urgencyData} margin={{ left: -18, right: 8, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6ebf2" vertical={false} />
                  <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltip} />
                  <Bar dataKey="value" name="Reports" fill={COLORS.amber} radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              !loading && <EmptyState compact title="No urgency data yet" description="Urgency distribution appears once reports arrive." />
            )}
          </div>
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
