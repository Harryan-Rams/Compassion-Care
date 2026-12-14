import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle, ArrowRight, BarChart3, Building2, CheckCircle2, Clock, FileText,
  Inbox, LayoutDashboard, MessageCircleHeart, Users,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { StatusBadge } from "@/components/super-admin/badges";
import { timeAgo, initials, isEmergencyReport } from "@/lib/reporting";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  head: () => ({ meta: [{ title: "Project Overview — Project Admin" }] }),
  component: ProjectOverview,
});

interface ReportRow {
  id: string;
  subject: string;
  category: string;
  status: string;
  urgency: string;
  is_anonymous: boolean;
  user_id: string;
  created_at: string;
}

const OPEN = (s: string) => !["resolved", "closed"].includes(s);
const COUNSELING = (s: string) => ["in_counseling", "responded", "escalated"].includes(s);

function ProjectOverview() {
  const { profile } = useAuth();

  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState<{ project_code: string; project_name: string } | null>(null);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [beneficiaries, setBeneficiaries] = useState(0);
  const [authors, setAuthors] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    (async () => {
      setLoading(true);

      if (profile?.project_id) {
        const { data: proj } = await supabase
          .from("projects")
          .select("project_code, project_name")
          .eq("id", profile.project_id)
          .maybeSingle();
        setProject(proj ?? null);
      }

      // RLS automatically scopes every query below to this admin's project.
      const [{ data: reps }, { count: memberCount }] = await Promise.all([
        supabase
          .from("reports")
          .select("id, subject, category, status, urgency, is_anonymous, user_id, created_at")
          .order("created_at", { ascending: false })
          .limit(2000),
        supabase.from("profiles").select("*", { count: "exact", head: true }),
      ]);

      const all = (reps ?? []) as ReportRow[];
      setReports(all);
      setBeneficiaries(memberCount ?? 0);

      const ids = [...new Set(all.filter((r) => !r.is_anonymous).map((r) => r.user_id))];
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name, user_number")
          .in("id", ids);
        setAuthors(
          new Map((profs ?? []).map((p) => [p.id, p.full_name ?? p.user_number ?? "Beneficiary"])),
        );
      }

      setLoading(false);
    })();
  }, [profile?.project_id]);

  const stats = useMemo(() => {
    const open = reports.filter((r) => OPEN(r.status)).length;
    const resolved = reports.filter((r) => !OPEN(r.status)).length;
    return {
      total: reports.length,
      open,
      pending: reports.filter((r) => ["new", "in_review"].includes(r.status)).length,
      counseling: reports.filter((r) => COUNSELING(r.status)).length,
      resolved,
      emergency: reports.filter((r) => isEmergencyReport(r) && OPEN(r.status)).length,
    };
  }, [reports]);

  const recent = reports.slice(0, 6);
  const emergencies = reports.filter((r) => isEmergencyReport(r) && OPEN(r.status)).slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        title="Project Overview"
        description={
          project
            ? `A live view of reports, counseling and urgent cases for ${project.project_code} — ${project.project_name}.`
            : "A live view of reports, counseling and urgent cases for your project."
        }
        actions={
          <Link
            to="/admin/reports"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
          >
            <Inbox className="h-4 w-4" /> Review reports
          </Link>
        }
      />

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={FileText} label="Total reports" value={stats.total} tone="navy" loading={loading} to="/admin/reports" />
        <StatCard icon={Clock} label="Pending cases" value={stats.pending} tone="amber" loading={loading} hint="New & in review" to="/admin/reports" />
        <StatCard icon={MessageCircleHeart} label="In counseling" value={stats.counseling} tone="violet" loading={loading} to="/admin/counseling" />
        <StatCard icon={AlertTriangle} label="Emergency cases" value={stats.emergency} tone="red" loading={loading} to="/admin/reports" />
        <StatCard icon={BarChart3} label="Open cases" value={stats.open} tone="slate" loading={loading} to="/admin/reports" />
        <StatCard icon={CheckCircle2} label="Resolved cases" value={stats.resolved} tone="green" loading={loading} to="/admin/reports" />
        <StatCard icon={Users} label="Registered users" value={beneficiaries} tone="teal" loading={loading} to="/admin/users" />
        <StatCard icon={Building2} label="Project" value={project?.project_code ?? "—"} tone="navy" loading={loading} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Emergency panel */}
        <section className="rounded-2xl border border-red-200 bg-card shadow-(--shadow-soft)">
          <div className="flex items-center justify-between border-b border-red-100 bg-red-50/70 px-5 py-3">
            <div className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="h-4 w-4" />
              <h2 className="text-sm font-semibold uppercase tracking-wide">Emergency alerts</h2>
            </div>
            <Link to="/admin/reports" className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline">
              Open all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-border">
            {loading && <p className="px-5 py-10 text-center text-sm text-muted-foreground">Loading…</p>}
            {!loading && emergencies.length === 0 && (
              <EmptyState
                compact
                icon={CheckCircle2}
                title="No emergency cases"
                description="Abuse-related and high-urgency cases will surface here for immediate attention."
              />
            )}
            {emergencies.map((e) => (
              <Link
                key={e.id}
                to="/admin/reports"
                className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-red-50/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{e.subject}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.is_anonymous ? "Anonymous" : authors.get(e.user_id) ?? "Beneficiary"} · {timeAgo(e.created_at)}
                  </p>
                </div>
                <StatusBadge status={e.status} />
              </Link>
            ))}
          </div>
        </section>

        {/* Recent reports */}
        <section className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Recent reports</h2>
            <Link to="/admin/reports" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              See all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-border">
            {loading && <p className="px-5 py-10 text-center text-sm text-muted-foreground">Loading…</p>}
            {!loading && recent.length === 0 && (
              <EmptyState
                compact
                icon={Inbox}
                title="No reports yet"
                description="Reports submitted by your project's beneficiaries will appear here."
              />
            )}
            {recent.map((r) => (
              <Link
                key={r.id}
                to="/admin/reports"
                className="flex items-center gap-3 px-5 py-3 transition hover:bg-slate-50"
              >
                <Avatar className="h-9 w-9 shrink-0">
                  <AvatarFallback className="bg-muted text-xs text-muted-foreground">
                    {r.is_anonymous ? "?" : initials(authors.get(r.user_id), "B")}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{r.subject}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.is_anonymous ? "Anonymous" : authors.get(r.user_id) ?? "Beneficiary"} · {r.category} · {timeAgo(r.created_at)}
                  </p>
                </div>
                <StatusBadge status={r.status} />
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Quick actions */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Quick actions</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <QuickAction to="/admin/reports" icon={Inbox} title="Reports & submissions" tone="navy" />
          <QuickAction to="/admin/counseling" icon={MessageCircleHeart} title="Counseling" tone="violet" />
          <QuickAction to="/admin/users" icon={Users} title="Manage users" tone="teal" />
          <QuickAction to="/admin/analytics" icon={BarChart3} title="Project analytics" tone="slate" />
        </div>
      </section>
    </div>
  );
}

function QuickAction({
  to, icon: Icon, title, tone,
}: { to: string; icon: typeof Inbox; title: string; tone: "navy" | "teal" | "violet" | "slate" }) {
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
