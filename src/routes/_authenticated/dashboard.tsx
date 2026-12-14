import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Heart, ShieldCheck, Users, FileText, Crown, Activity,
  Building2, UserCog, BarChart3, AlertTriangle, Database,
} from "lucide-react";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Compassion Care" }] }),
  component: DashboardDispatcher,
});

function DashboardDispatcher() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  useEffect(() => {
    if (loading) return;
    if (role === "super_admin") navigate({ to: "/super-admin/dashboard", replace: true });
    else if (role === "project_admin") navigate({ to: "/admin/dashboard", replace: true });
    else navigate({ to: "/user/dashboard", replace: true });
  }, [loading, role, navigate]);

  return <div className="min-h-[60vh] grid place-items-center text-muted-foreground">Loading your dashboard…</div>;
}

export function StandardDashboard({
  role, profile,
}: { role: "beneficiary" | "project_admin"; profile: { full_name: string | null; project_id: string | null } | null }) {
  const [projectName, setProjectName] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.project_id) {
      supabase.from("projects").select("project_code, project_name")
        .eq("id", profile.project_id).maybeSingle()
        .then(({ data }) => setProjectName(data ? `${data.project_code} — ${data.project_name}` : null));
    }
  }, [profile?.project_id]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="rounded-3xl p-8 md:p-10 text-primary-foreground shadow-(--shadow-elevated) relative overflow-hidden"
           style={{ background: "var(--bg-gradient-hero)" }}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,255,255,0.12),transparent_55%)]" />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-medium backdrop-blur capitalize">
            <ShieldCheck className="h-3.5 w-3.5" /> {role.replace("_", " ")}
          </span>
          <h1 className="mt-4 text-3xl md:text-4xl font-display font-semibold">
            Hello{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.
          </h1>
          <p className="mt-2 text-white/80 max-w-xl">
            {role === "beneficiary"
              ? "This is your private space. You can submit a confidential report or request counseling whenever you need to."
              : "View and respond to reports from beneficiaries in your project."}
          </p>
          {projectName && (
            <p className="mt-4 text-sm text-white/70">Project: <span className="font-medium text-white">{projectName}</span></p>
          )}
        </div>
      </div>

      <div className="mt-8 grid md:grid-cols-3 gap-5">
        {role === "beneficiary" ? (
          <>
            <ActionCard to="/reports/new" icon={FileText} title="Submit a report" body="Share what you're going through — abuse, family, school, emotional or spiritual." />
            <ActionCard to="/reports" icon={Heart} title="My reports" body="See updates and responses from your counselor." />
            <ActionCard to="/reports/new" icon={ShieldCheck} title="Anonymous mode" body="You can choose to submit without your name attached." />
          </>
        ) : (
          <>
            <ActionCard to="/reports" icon={FileText} title="Incoming reports" body="Triage and respond to new beneficiary reports for your project." />
            <ActionCard to="/users" icon={Users} title="Project users" body="Registered beneficiaries in your project with report counts." />
            <Card icon={ShieldCheck} title="Escalations" body="Urgent cases needing immediate attention." muted="Coming next" />
          </>
        )}
      </div>
    </div>
  );
}

export function SuperAdminDashboard() {
  const { profile } = useAuth();
  const [stats, setStats] = useState({
    projects: 0, users: 0, admins: 0, supers: 0, beneficiaries: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [
        { count: projects },
        { count: users },
        { data: roleRows },
      ] = await Promise.all([
        supabase.from("projects").select("*", { count: "exact", head: true }),
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("user_roles").select("role"),
      ]);
      const admins = (roleRows ?? []).filter((r) => r.role === "project_admin").length;
      const supers = (roleRows ?? []).filter((r) => r.role === "super_admin").length;
      const beneficiaries = (users ?? 0) - admins - supers;
      setStats({
        projects: projects ?? 0,
        users: users ?? 0,
        admins, supers,
        beneficiaries: Math.max(beneficiaries, 0),
      });
      setLoading(false);
    })();
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      {/* Hero — distinct dark/gold treatment for super admin */}
      <div className="rounded-3xl p-8 md:p-10 relative overflow-hidden border border-amber-400/20"
           style={{ background: "linear-gradient(135deg, #0a0a0f 0%, #1a1530 55%, #2a1f4a 100%)" }}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(251,191,36,0.18),transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_85%,rgba(168,85,247,0.18),transparent_50%)]" />
        <div className="relative text-white">
          <span className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-1 text-xs font-medium text-amber-200 backdrop-blur">
            <Crown className="h-3.5 w-3.5" /> Super Admin Control Center
          </span>
          <h1 className="mt-4 text-3xl md:text-4xl font-display font-semibold">
            Welcome back{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.
          </h1>
          <p className="mt-2 text-white/70 max-w-2xl">
            You have full platform oversight: manage projects, administrators, users, and audit
            sensitive activity across every region.
          </p>

          {/* KPI strip */}
          <div className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Projects" value={loading ? "—" : stats.projects} icon={Building2} />
            <Kpi label="Total users" value={loading ? "—" : stats.users} icon={Users} />
            <Kpi label="Project admins" value={loading ? "—" : stats.admins} icon={ShieldCheck} />
            <Kpi label="Super admins" value={loading ? "—" : stats.supers} icon={Crown} />
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <h2 className="mt-10 text-sm uppercase tracking-wider text-muted-foreground">Manage</h2>
      <div className="mt-3 grid md:grid-cols-3 gap-5">
        <ActionCard to="/super-admin/users" icon={UserCog}
          title="Users & Roles"
          body="Promote project admins, assign super admins, and link users to their projects." />
        <ActionCard to="/super-admin/projects" icon={Building2}
          title="Projects"
          body="Manage Compassion projects, codes and regional ownership." />
        <ActionCard to="/super-admin/admins" icon={ShieldCheck}
          title="Administrators"
          body="Review who has elevated access across the platform." />
      </div>

      <h2 className="mt-10 text-sm uppercase tracking-wider text-muted-foreground">Oversight</h2>
      <div className="mt-3 grid md:grid-cols-3 gap-5">
        <Card icon={BarChart3} title="Platform analytics" body="Cases, response times and engagement across all projects." muted="Coming next" />
        <Card icon={AlertTriangle} title="Escalations" body="Critical reports flagged from any project." muted="Coming next" />
        <Card icon={Activity} title="Audit logs" body="Sensitive actions: role changes, exports, deletions." muted="Coming next" />
      </div>

      <h2 className="mt-10 text-sm uppercase tracking-wider text-muted-foreground">System</h2>
      <div className="mt-3 grid md:grid-cols-3 gap-5">
        <Card icon={Database} title="Data & backups" body="Database health, exports and retention policy." muted="Coming next" />
        <Card icon={FileText} title="Reporting" body="Generate cross-project reports for stakeholders." muted="Coming next" />
        <Card icon={ShieldCheck} title="Security" body="Authentication, sessions and access reviews." muted="Coming next" />
      </div>

      <p className="mt-10 text-xs text-muted-foreground">
        {stats.beneficiaries} beneficiaries currently in the platform.
      </p>
    </div>
  );
}

function Kpi({ label, value, icon: Icon }: { label: string; value: number | string; icon: typeof Users }) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 backdrop-blur p-4">
      <div className="flex items-center gap-2 text-white/60 text-xs">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-2 text-2xl font-display font-semibold text-white">{value}</div>
    </div>
  );
}

function ActionCard({
  to, icon: Icon, title, body,
}: { to: string; icon: typeof Heart; title: string; body: string }) {
  return (
    <Link to={to} className="group rounded-2xl border border-border/60 bg-card p-6 shadow-(--shadow-soft) hover:border-accent/60 hover:shadow-(--shadow-elevated) transition">
      <div className="h-10 w-10 rounded-xl bg-accent/10 text-accent grid place-items-center group-hover:bg-accent group-hover:text-accent-foreground transition">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{body}</p>
      <p className="mt-3 text-xs font-medium text-accent">Open →</p>
    </Link>
  );
}

function Card({
  icon: Icon, title, body, muted,
}: { icon: typeof Heart; title: string; body: string; muted?: string }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-6 shadow-(--shadow-soft)">
      <div className="h-10 w-10 rounded-xl bg-accent/10 text-accent grid place-items-center">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{body}</p>
      {muted && <p className="mt-3 text-xs uppercase tracking-wide text-muted-foreground/70">{muted}</p>}
    </div>
  );
}
