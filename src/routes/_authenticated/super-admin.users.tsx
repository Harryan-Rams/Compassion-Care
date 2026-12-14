import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  Activity, Building2, Eye, FileText, HeartHandshake, Info, KeyRound, LifeBuoy,
  MessageCircleHeart, Pencil, RefreshCw, Search, UserCheck, UserX, Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { ConfirmDialog } from "@/components/super-admin/ConfirmDialog";
import { ActiveBadge, RoleBadge } from "@/components/super-admin/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/reporting";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/super-admin/users")({
  head: () => ({ meta: [{ title: "Manage Users — Super Admin" }] }),
  component: ManageUsers,
});

interface UserRow {
  id: string;
  full_name: string | null;
  email: string | null;
  user_number: string | null;
  project_id: string | null;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
  role: string;
  reports: number;
}

interface ActivityRow {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

/** Simplified status vocabulary shown in the Manage Users view (spec §5). */
type SimpleStatus = "pending" | "assigned" | "in_progress" | "resolved" | "closed";
const SIMPLE_STATUS_ORDER: SimpleStatus[] = ["pending", "assigned", "in_progress", "resolved", "closed"];
const SIMPLE_STATUS_LABEL: Record<SimpleStatus, string> = {
  pending: "Pending",
  assigned: "Assigned",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};
const SIMPLE_STATUS_TONE: Record<SimpleStatus, string> = {
  pending: "bg-sky-50 text-sky-700 border-sky-200",
  assigned: "bg-amber-50 text-amber-700 border-amber-200",
  in_progress: "bg-violet-50 text-violet-700 border-violet-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  closed: "bg-slate-100 text-slate-600 border-slate-200",
};

function toSimpleStatus(status: string): SimpleStatus {
  switch (status) {
    case "new":
      return "pending";
    case "in_review":
      return "assigned";
    case "in_counseling":
    case "escalated":
      return "in_progress";
    case "responded":
    case "resolved":
      return "resolved";
    case "closed":
      return "closed";
    default:
      return "pending";
  }
}

/** The four submission views derived from the confidential reports register. */
type Bucket = "reports" | "counseling" | "prayer" | "assistance";
const BUCKETS: { key: Bucket; label: string; icon: LucideIcon }[] = [
  { key: "reports", label: "Reports & cases", icon: FileText },
  { key: "counseling", label: "Counseling", icon: MessageCircleHeart },
  { key: "prayer", label: "Prayer requests", icon: HeartHandshake },
  { key: "assistance", label: "Assistance requests", icon: LifeBuoy },
];

function inBucket(status: string, category: string, bucket: Bucket): boolean {
  switch (bucket) {
    case "reports":
      return true;
    case "counseling":
      return ["in_counseling", "responded", "escalated"].includes(status);
    case "prayer":
      return category === "spiritual";
    case "assistance":
      return ["family", "other"].includes(category);
  }
}

interface BucketStat {
  count: number;
  statuses: Record<SimpleStatus, number>;
}
type UserStats = Record<Bucket, BucketStat>;

function emptyStatusRecord(): Record<SimpleStatus, number> {
  return { pending: 0, assigned: 0, in_progress: 0, resolved: 0, closed: 0 };
}

function emptyUserStats(): UserStats {
  return {
    reports: { count: 0, statuses: emptyStatusRecord() },
    counseling: { count: 0, statuses: emptyStatusRecord() },
    prayer: { count: 0, statuses: emptyStatusRecord() },
    assistance: { count: 0, statuses: emptyStatusRecord() },
  };
}

const NO_PROJECT = "__none__";
const PAGE_SIZE = 12;

function ManageUsers() {
  const { user } = useAuth();
  const [rows, setRows] = useState<UserRow[]>([]);
  const [projects, setProjects] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  // Action targets
  const [toggleTarget, setToggleTarget] = useState<UserRow | null>(null);
  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editNumber, setEditNumber] = useState("");
  const [projectTarget, setProjectTarget] = useState<UserRow | null>(null);
  const [projectValue, setProjectValue] = useState(NO_PROJECT);
  const [recoverTarget, setRecoverTarget] = useState<UserRow | null>(null);
  const [activityTarget, setActivityTarget] = useState<UserRow | null>(null);
  const [activityRows, setActivityRows] = useState<ActivityRow[] | null>(null);

  // Per-user submission counts/statuses (derived from the reports register)
  const [subStats, setSubStats] = useState<Map<string, UserStats>>(new Map());
  const [detailsTarget, setDetailsTarget] = useState<UserRow | null>(null);

  const load = async () => {
    setLoading(true);
    const [{ data: profs }, { data: roleRows }, { data: projs }, { data: reps }] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email, user_number, project_id, is_active, created_at, deleted_at")
        .order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
      supabase.from("projects").select("id, project_code, project_name"),
      supabase.from("reports").select("user_id, category, status, is_anonymous"),
    ]);
    const roleByUser = new Map<string, string>();
    (roleRows ?? []).forEach((r) => {
      const cur = roleByUser.get(r.user_id);
      // super_admin wins over project_admin wins over beneficiary
      const rank = (v?: string) => (v === "super_admin" ? 3 : v === "project_admin" ? 2 : 1);
      if (!cur || rank(r.role) > rank(cur)) roleByUser.set(r.user_id, r.role);
    });

    // Build per-user submission counts/statuses.
    // Confidentiality: anonymous reports are NEVER attributed to an identified user.
    const statsByUser = new Map<string, UserStats>();
    (reps ?? []).forEach((r) => {
      if (r.is_anonymous) return;
      let stats = statsByUser.get(r.user_id);
      if (!stats) {
        stats = emptyUserStats();
        statsByUser.set(r.user_id, stats);
      }
      const simple = toSimpleStatus(r.status);
      BUCKETS.forEach(({ key }) => {
        if (inBucket(r.status, r.category, key)) {
          stats[key].count += 1;
          stats[key].statuses[simple] += 1;
        }
      });
    });
    setSubStats(statsByUser);

    setRows((profs ?? [])
      .filter((p) => !p.deleted_at)
      .map((p) => ({
        ...p,
        deleted_at: p.deleted_at ?? null,
        role: roleByUser.get(p.id) ?? "beneficiary",
        reports: statsByUser.get(p.id)?.reports.count ?? 0,
      })));
    setProjects(new Map((projs ?? []).map((p) => [p.id, p.project_code])));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, statusFilter, projectFilter]);

  const filtered = useMemo(() => rows.filter((u) => {
    if (roleFilter !== "all" && u.role !== roleFilter) return false;
    if (statusFilter === "active" && !u.is_active) return false;
    if (statusFilter === "inactive" && u.is_active) return false;
    if (projectFilter !== "all" && (u.project_id ?? "none") !== projectFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (u.full_name ?? "").toLowerCase().includes(q)
      || (u.email ?? "").toLowerCase().includes(q)
      || (u.user_number ?? "").toLowerCase().includes(q);
  }), [rows, roleFilter, statusFilter, projectFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const stats = useMemo(() => ({
    total: rows.length,
    active: rows.filter((r) => r.is_active).length,
    inactive: rows.filter((r) => !r.is_active).length,
    beneficiaries: rows.filter((r) => r.role === "beneficiary").length,
  }), [rows]);

  const isSelf = (u: UserRow) => u.id === user?.id;

  const toggleActive = async () => {
    if (!toggleTarget) return;
    setBusy(true);
    const next = !toggleTarget.is_active;
    const { error } = await supabase
      .from("profiles").update({ is_active: next }).eq("id", toggleTarget.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({
      action: next ? "user.activated" : "user.deactivated",
      entityType: "profile",
      entityId: toggleTarget.id,
    });
    toast.success(next ? "Account activated" : "Account deactivated");
    setToggleTarget(null);
    load();
  };

  const openEdit = (u: UserRow) => {
    setEditTarget(u);
    setEditName(u.full_name ?? "");
    setEditNumber(u.user_number ?? "");
  };

  const saveProfile = async () => {
    if (!editTarget) return;
    setBusy(true);
    const patch = {
      full_name: editName.trim() || null,
      user_number: editNumber.trim() || null,
    };
    const { error } = await supabase.from("profiles").update(patch).eq("id", editTarget.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({
      action: "user.updated",
      entityType: "profile",
      entityId: editTarget.id,
      metadata: patch,
    });
    toast.success("Profile updated");
    setEditTarget(null);
    load();
  };

  const openProject = (u: UserRow) => {
    setProjectTarget(u);
    setProjectValue(u.project_id ?? NO_PROJECT);
  };

  const assignProject = async () => {
    if (!projectTarget) return;
    const target = projectValue === NO_PROJECT ? null : projectValue;
    setBusy(true);
    const [{ error: pErr }, { error: rErr }] = await Promise.all([
      supabase.from("profiles").update({ project_id: target }).eq("id", projectTarget.id),
      supabase.from("user_roles").update({ project_id: target }).eq("user_id", projectTarget.id),
    ]);
    setBusy(false);
    if (pErr || rErr) return toast.error((pErr ?? rErr)!.message);
    await logAudit({
      action: "user.project_changed",
      entityType: "profile",
      entityId: projectTarget.id,
      metadata: { project_id: target },
    });
    toast.success("Project assignment updated");
    setProjectTarget(null);
    load();
  };

  const sendRecovery = async () => {
    if (!recoverTarget) return;
    if (!recoverTarget.email) return toast.error("This account has no email on record");
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(recoverTarget.email, {
      redirectTo: `${window.location.origin}/login`,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({
      action: "user.recovery_sent",
      entityType: "auth_user",
      entityId: recoverTarget.id,
      metadata: { email: recoverTarget.email },
    });
    toast.success(`Secure recovery link sent to ${recoverTarget.email}`);
    setRecoverTarget(null);
  };

  const openActivity = async (u: UserRow) => {
    setActivityTarget(u);
    setActivityRows(null);
    const { data } = await supabase
      .from("audit_logs")
      .select("id, action, entity_type, entity_id, metadata, created_at")
      .eq("user_id", u.id)
      .order("created_at", { ascending: false })
      .limit(50);
    setActivityRows((data ?? []) as ActivityRow[]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        title="Manage Users"
        description="Every registered beneficiary, administrator and super administrator. Passwords are never displayed."
        actions={
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} /> Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} label="Total users" value={stats.total} tone="navy" loading={loading} />
        <StatCard icon={UserCheck} label="Active accounts" value={stats.active} tone="green" loading={loading} />
        <StatCard icon={UserX} label="Deactivated" value={stats.inactive} tone="red" loading={loading} />
        <StatCard icon={Users} label="Beneficiaries" value={stats.beneficiaries} tone="teal" loading={loading} />
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-(--shadow-soft)">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search name, email, number…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger><SelectValue placeholder="Role" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              <SelectItem value="beneficiary">Beneficiary</SelectItem>
              <SelectItem value="project_admin">Project admin</SelectItem>
              <SelectItem value="super_admin">Super admin</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger><SelectValue placeholder="Project" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              <SelectItem value="none">No project</SelectItem>
              {[...projects.entries()].map(([id, code]) => (
                <SelectItem key={id} value={id}>{code}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Submissions</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-64 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>
              )}
              {!loading && paged.length === 0 && (
                <TableRow><TableCell colSpan={8} className="p-0">
                  <EmptyState compact title="No users match your filters" description="Adjust the search or filters above." />
                </TableCell></TableRow>
              )}
              {paged.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">
                      {u.full_name ?? "—"}
                      {isSelf(u) && <span className="ml-2 text-[11px] font-medium text-accent">(you)</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{u.email ?? "—"}</div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{u.user_number ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {u.project_id ? projects.get(u.project_id) ?? "—" : "—"}
                  </TableCell>
                  <TableCell><RoleBadge role={u.role} /></TableCell>
                  <TableCell className="text-right tabular-nums">{u.reports}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(u.created_at)}</TableCell>
                  <TableCell><ActiveBadge active={u.is_active} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" title="View profile & submissions" onClick={() => setDetailsTarget(u)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Edit profile" onClick={() => openEdit(u)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Assign project" onClick={() => openProject(u)}>
                        <Building2 className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Account activity" onClick={() => openActivity(u)}>
                        <Activity className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Send recovery link" onClick={() => setRecoverTarget(u)}>
                        <KeyRound className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm" variant="ghost"
                        disabled={isSelf(u)}
                        title={u.is_active ? "Deactivate account" : "Activate account"}
                        onClick={() => setToggleTarget(u)}
                        className={cn(u.is_active && "text-destructive hover:text-destructive")}
                      >
                        {u.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row">
          <p className="text-xs text-muted-foreground">
            Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
            {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span className="text-xs text-muted-foreground">Page {page} / {totalPages}</span>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      </div>

      {/* Profile & submissions detail */}
      <Dialog open={!!detailsTarget} onOpenChange={(o) => !o && setDetailsTarget(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>User details</DialogTitle>
            <DialogDescription>
              Permitted profile information and submission counts. Confidential submission contents are never
              displayed here.
            </DialogDescription>
          </DialogHeader>

          {detailsTarget && (() => {
            const stats = subStats.get(detailsTarget.id) ?? emptyUserStats();
            return (
              <div className="space-y-4">
                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">Full name</span>
                    <span className="text-right font-medium text-foreground">{detailsTarget.full_name ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">Email</span>
                    <span className="text-right font-medium text-foreground">{detailsTarget.email ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">User number</span>
                    <span className="text-right font-mono font-medium text-foreground">{detailsTarget.user_number ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">Role</span>
                    <RoleBadge role={detailsTarget.role} />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">Project</span>
                    <span className="text-right font-medium text-foreground">
                      {detailsTarget.project_id ? projects.get(detailsTarget.project_id) ?? "—" : "No project"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">Account status</span>
                    <ActiveBadge active={detailsTarget.is_active} />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="text-muted-foreground">Registered</span>
                    <span className="text-right font-medium text-foreground">{formatDate(detailsTarget.created_at)}</span>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-medium text-foreground">Submissions</p>
                  <div className="space-y-2.5">
                    {BUCKETS.map(({ key, label, icon: Icon }) => {
                      const bucket = stats[key];
                      return (
                        <div key={key} className="rounded-xl border border-border/60 p-3">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                              <Icon className="h-4 w-4 text-muted-foreground" /> {label}
                            </span>
                            <span className="tabular-nums text-sm font-semibold text-foreground">{bucket.count}</span>
                          </div>
                          {bucket.count > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {SIMPLE_STATUS_ORDER.filter((s) => bucket.statuses[s] > 0).map((s) => (
                                <span
                                  key={s}
                                  className={cn(
                                    "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                    SIMPLE_STATUS_TONE[s],
                                  )}
                                >
                                  {SIMPLE_STATUS_LABEL[s]} · {bucket.statuses[s]}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Only counts and statuses are shown. Report bodies, counseling notes and messages remain
                    confidential, and anonymous reports are never linked to an identified user.
                  </p>
                </div>
              </div>
            );
          })()}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailsTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit profile */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>
              Update the permitted profile fields. Email and role are managed elsewhere and cannot be changed here.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="u-name">Full name</Label>
              <Input id="u-name" value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Full name" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-number">User number</Label>
              <Input id="u-number" value={editNumber} onChange={(e) => setEditNumber(e.target.value)} placeholder="e.g. KE0258-001" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={saveProfile} disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign project */}
      <Dialog open={!!projectTarget} onOpenChange={(o) => !o && setProjectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign to project</DialogTitle>
            <DialogDescription>
              Move {projectTarget?.full_name ?? projectTarget?.email ?? "this user"} to a project, or detach them from any project.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Project</Label>
            <Select value={projectValue} onValueChange={setProjectValue}>
              <SelectTrigger><SelectValue placeholder="Select a project" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PROJECT}>No project</SelectItem>
                {[...projects.entries()].map(([id, code]) => (
                  <SelectItem key={id} value={id}>{code}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProjectTarget(null)}>Cancel</Button>
            <Button onClick={assignProject} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Activity history */}
      <Dialog open={!!activityTarget} onOpenChange={(o) => !o && setActivityTarget(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Account activity</DialogTitle>
            <DialogDescription>
              Recent audited actions for {activityTarget?.full_name ?? activityTarget?.email ?? "this user"}.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto rounded-xl border border-border">
            {activityRows === null && (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">Loading…</p>
            )}
            {activityRows?.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">No recorded activity yet.</p>
            )}
            {activityRows?.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-4 border-b border-border/60 px-4 py-3 last:border-0">
                <div className="min-w-0">
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{a.action}</span>
                  {a.metadata && (
                    <pre className="mt-1 max-w-md overflow-x-auto whitespace-pre-wrap break-all text-[11px] text-muted-foreground">
                      {JSON.stringify(a.metadata)}
                    </pre>
                  )}
                </div>
                <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                  {formatDateTime(a.created_at)}
                </span>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActivityTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!recoverTarget}
        onOpenChange={(o) => !o && setRecoverTarget(null)}
        title="Send secure account recovery link?"
        description={`A password reset link will be emailed to ${recoverTarget?.email ?? "the account on record"}. Passwords are never displayed or set by an administrator.`}
        confirmLabel="Send recovery link"
        loading={busy}
        onConfirm={sendRecovery}
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(o) => !o && setToggleTarget(null)}
        title={toggleTarget?.is_active ? "Deactivate this account?" : "Activate this account?"}
        description={
          toggleTarget?.is_active
            ? `${toggleTarget?.full_name ?? toggleTarget?.email ?? "This user"} will no longer be able to sign in.`
            : `${toggleTarget?.full_name ?? toggleTarget?.email ?? "This user"} will regain access to the platform.`
        }
        confirmLabel={toggleTarget?.is_active ? "Deactivate" : "Activate"}
        destructive={toggleTarget?.is_active}
        loading={busy}
        onConfirm={toggleActive}
      />
    </div>
  );
}
