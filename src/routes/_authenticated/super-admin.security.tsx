import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Activity, Check, KeyRound, Lock, LockKeyhole, ShieldCheck, UserCog, Users, X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { formatDateTime, timeAgo } from "@/lib/reporting";

export const Route = createFileRoute("/_authenticated/super-admin/security")({
  head: () => ({ meta: [{ title: "Security & Permissions — Super Admin" }] }),
  component: SecurityPage,
});

interface LogRow {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

/** Security-relevant audit actions, grouped for the monitoring feed. */
const SECURITY_ACTIONS = [
  "admin.granted", "admin.revoked", "admin.project_changed",
  "admin.activated", "admin.deactivated", "admin.recovery_sent",
  "data.exported", "report.status_changed", "report.assigned", "report.responded", "report.created",
];

const MATRIX: {
  capability: string;
  beneficiary: boolean;
  project_admin: boolean;
  super_admin: boolean;
  note: string;
}[] = [
  { capability: "Browse project directory", beneficiary: true, project_admin: true, super_admin: true, note: "Any authenticated user may list projects." },
  { capability: "Create / edit projects", beneficiary: false, project_admin: false, super_admin: true, note: "Super admin only." },
  { capability: "Submit confidential reports", beneficiary: true, project_admin: false, super_admin: false, note: "Beneficiaries only, within their own project." },
  { capability: "Read cases (own project)", beneficiary: false, project_admin: true, super_admin: true, note: "Project admins are scoped to their project; super admins see all." },
  { capability: "Update case status / respond", beneficiary: false, project_admin: true, super_admin: true, note: "Project admins within project scope; super admins platform-wide." },
  { capability: "Assign cases to a handler", beneficiary: false, project_admin: true, super_admin: true, note: "Routing signal only — assignment never grants read access, which stays governed by RLS." },
  { capability: "Manage users & roles", beneficiary: false, project_admin: false, super_admin: true, note: "Role assignment is super-admin only via RLS." },
  { capability: "Activate / deactivate accounts", beneficiary: false, project_admin: true, super_admin: true, note: "Project admins within project; super admins platform-wide." },
  { capability: "Read the audit trail", beneficiary: false, project_admin: false, super_admin: true, note: "Audit logs are super-admin read-only." },
  { capability: "Write audit entries", beneficiary: true, project_admin: true, super_admin: true, note: "Actors may only log entries attributed to themselves." },
];

function SecurityPage() {
  const { roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  const [rows, setRows] = useState<LogRow[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [counts, setCounts] = useState({ users: 0, admins: 0, supers: 0, inactive: 0 });
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (role !== "super_admin") {
      navigate({ to: role === "project_admin" ? "/admin/dashboard" : "/user/dashboard", replace: true });
      return;
    }
    (async () => {
      setBusy(true);
      const [{ data: logs }, { data: profs }, { data: roleRows }] = await Promise.all([
        supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(400),
        supabase.from("profiles").select("id, full_name, email, user_number, is_active"),
        supabase.from("user_roles").select("role"),
      ]);
      setRows((logs ?? []) as LogRow[]);
      const ids = [...new Set((logs ?? []).map((l) => l.user_id).filter(Boolean))] as string[];
      setNames(
        new Map((profs ?? []).map((p) => [
          p.id,
          p.full_name ?? p.user_number ?? p.email ?? p.id.slice(0, 8),
        ])),
      );
      void ids;
      setCounts({
        users: (profs ?? []).length,
        admins: (roleRows ?? []).filter((r) => r.role === "project_admin").length,
        supers: (roleRows ?? []).filter((r) => r.role === "super_admin").length,
        inactive: (profs ?? []).filter((p) => !p.is_active).length,
      });
      setBusy(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, role]);

  const feed = useMemo(() => {
    const security = rows.filter((r) => SECURITY_ACTIONS.includes(r.action));
    const q = search.trim().toLowerCase();
    if (!q) return security;
    return security.filter((r) =>
      r.action.toLowerCase().includes(q) ||
      (r.entity_type ?? "").toLowerCase().includes(q) ||
      JSON.stringify(r.metadata ?? {}).toLowerCase().includes(q),
    );
  }, [rows, search]);

  const actionLabel = (a: string) => a.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ShieldCheck}
        title="Security & Permissions"
        description="Access control posture, the enforced permission matrix and a protected feed of security-relevant events."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} label="Total accounts" value={counts.users} tone="navy" loading={busy} />
        <StatCard icon={UserCog} label="Project admins" value={counts.admins} tone="teal" loading={busy} />
        <StatCard icon={KeyRound} label="Super admins" value={counts.supers} tone="violet" loading={busy} />
        <StatCard icon={Lock} label="Deactivated accounts" value={counts.inactive} tone="red" loading={busy} />
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-4 text-sm text-teal-900">
        <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Access is enforced in the database with Supabase Row Level Security — not merely hidden in the
          interface. Frontend visibility is a convenience layer; every request is authorised server-side against
          the policies below.
        </p>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="border-b border-border px-5 py-3">
          <h2 className="text-sm font-semibold text-foreground">Enforced permission matrix</h2>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[280px]">Capability</TableHead>
                <TableHead className="text-center">Beneficiary</TableHead>
                <TableHead className="text-center">Project admin</TableHead>
                <TableHead className="text-center">Super admin</TableHead>
                <TableHead className="min-w-[220px]">Policy basis</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {MATRIX.map((row) => (
                <TableRow key={row.capability}>
                  <TableCell className="font-medium text-foreground">{row.capability}</TableCell>
                  {(["beneficiary", "project_admin", "super_admin"] as const).map((r) => (
                    <TableCell key={r} className="text-center">
                      {row[r] ? (
                        <Check className="mx-auto h-4 w-4 text-emerald-600" />
                      ) : (
                        <X className="mx-auto h-4 w-4 text-slate-300" />
                      )}
                    </TableCell>
                  ))}
                  <TableCell className="text-xs text-muted-foreground">{row.note}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-foreground">Security event feed</h2>
            <span className="text-xs text-muted-foreground">Immutable · last 400 events</span>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Input placeholder="Search events…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead className="min-w-[220px]">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {busy && (
                <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>
              )}
              {!busy && feed.length === 0 && (
                <TableRow><TableCell colSpan={5} className="p-0">
                  <EmptyState compact title="No security events recorded"
                    description="Permission changes, account status changes and data exports will be listed here." />
                </TableCell></TableRow>
              )}
              {feed.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={formatDateTime(r.created_at)}>
                    {timeAgo(r.created_at)}
                  </TableCell>
                  <TableCell className="text-sm">{r.user_id ? names.get(r.user_id) ?? r.user_id.slice(0, 8) : "System"}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {actionLabel(r.action)}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{r.entity_type ?? "—"}</TableCell>
                  <TableCell className="max-w-md truncate font-mono text-xs text-muted-foreground">
                    {r.metadata ? JSON.stringify(r.metadata) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
