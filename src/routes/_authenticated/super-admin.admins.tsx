import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity, AlertTriangle, Info, KeyRound, RefreshCw, Search, ShieldCheck, Trash2, UserCog,
  UserPlus, UserX, Users,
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
import { Textarea } from "@/components/ui/textarea";
import { PasswordInput } from "@/components/ui/password-input";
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
import { formatDate, formatDateTime, timeAgo } from "@/lib/reporting";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/super-admin/admins")({
  head: () => ({ meta: [{ title: "Manage Administrators — Super Admin" }] }),
  component: ManageAdministrators,
});

interface Row {
  id: string;
  full_name: string | null;
  email: string | null;
  user_number: string | null;
  project_id: string | null;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
  role: string;
  lastActivity: string | null;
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

const PAGE_SIZE = 10;

async function readFnError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === "object" && "error" in data && (data as { error?: unknown }).error) {
    return String((data as { error: unknown }).error);
  }
  const ctx = (error as { context?: { json?: () => Promise<unknown> } })?.context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const body = (await ctx.json()) as { error?: unknown };
      if (body?.error) return String(body.error);
    } catch {
      /* ignore */
    }
  }
  return (error as { message?: string })?.message ?? "The request could not be completed.";
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

function rank(role?: string) {
  return role === "super_admin" ? 3 : role === "project_admin" ? 2 : 1;
}

function ManageAdministrators() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [projects, setProjects] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [busy, setBusy] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<Row | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Row | null>(null);

  // Promotion (add administrator) dialog
  const [addOpen, setAddOpen] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [addProject, setAddProject] = useState("");
  const [recoverEmail, setRecoverEmail] = useState("");

  // Change project dialog
  const [moveTarget, setMoveTarget] = useState<Row | null>(null);
  const [moveProject, setMoveProject] = useState("");

  // Activity history dialog
  const [activityTarget, setActivityTarget] = useState<Row | null>(null);
  const [activityRows, setActivityRows] = useState<ActivityRow[] | null>(null);

  // Details dialog
  const [detailsTarget, setDetailsTarget] = useState<Row | null>(null);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  // Open (unresolved) case counts per project
  const [openReports, setOpenReports] = useState<Map<string, number>>(new Map());

  const load = async () => {
    setLoading(true);
    const [{ data: profs }, { data: roleRows }, { data: projs }, { data: reps }, { data: logs }] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("user_roles").select("user_id, role, project_id"),
        supabase.from("projects").select("id, project_code, project_name"),
        supabase.from("reports").select("user_id, project_id, status"),
        supabase.from("audit_logs").select("user_id, created_at").order("created_at", { ascending: false }).limit(3000),
      ]);

    const roleByUser = new Map<string, string>();
    (roleRows ?? []).forEach((r) => {
      const cur = roleByUser.get(r.user_id);
      if (!cur || rank(r.role) > rank(cur)) roleByUser.set(r.user_id, r.role);
    });
    const reportCount = new Map<string, number>();
    (reps ?? []).forEach((r) => reportCount.set(r.user_id, (reportCount.get(r.user_id) ?? 0) + 1));
    const openByProject = new Map<string, number>();
    (reps ?? []).forEach((r) => {
      if (r.status === "resolved" || r.status === "closed") return;
      openByProject.set(r.project_id, (openByProject.get(r.project_id) ?? 0) + 1);
    });
    setOpenReports(openByProject);
    const lastActivity = new Map<string, string>();
    (logs ?? []).forEach((l) => {
      if (l.user_id && !lastActivity.has(l.user_id)) lastActivity.set(l.user_id, l.created_at);
    });

    setRows(
      (profs ?? []).map((p) => ({
        ...p,
        deleted_at: p.deleted_at ?? null,
        role: roleByUser.get(p.id) ?? "beneficiary",
        reports: reportCount.get(p.id) ?? 0,
        lastActivity: lastActivity.get(p.id) ?? null,
      })),
    );
    setProjects(new Map((projs ?? []).map((p) => [p.id, `${p.project_code} — ${p.project_name}`])));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, statusFilter, projectFilter]);

  const administrators = useMemo(
    () => rows.filter((r) => rank(r.role) >= 2 && !r.deleted_at),
    [rows],
  );
  const candidates = useMemo(
    () => rows.filter((r) => rank(r.role) < 2 && r.is_active && !r.deleted_at),
    [rows],
  );

  /** True when the target is the only remaining administrator of their project. */
  const lastAdminOfProject = (r: Row) =>
    r.project_id != null &&
    !administrators.some((a) => a.id !== r.id && a.project_id === r.project_id);

  const filtered = useMemo(
    () =>
      administrators.filter((r) => {
        if (roleFilter !== "all" && r.role !== roleFilter) return false;
        if (statusFilter === "active" && !r.is_active) return false;
        if (statusFilter === "inactive" && r.is_active) return false;
        if (projectFilter !== "all" && (r.project_id ?? "none") !== projectFilter) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          (r.full_name ?? "").toLowerCase().includes(q) ||
          (r.email ?? "").toLowerCase().includes(q) ||
          (r.user_number ?? "").toLowerCase().includes(q)
        );
      }),
    [administrators, roleFilter, statusFilter, projectFilter, search],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const stats = useMemo(
    () => ({
      total: administrators.length,
      projectAdmins: administrators.filter((r) => r.role === "project_admin").length,
      superAdmins: administrators.filter((r) => r.role === "super_admin").length,
      active: administrators.filter((r) => r.is_active).length,
    }),
    [administrators],
  );

  const candidateResults = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    const list = candidates.filter((c) =>
      !q
        ? true
        : (c.full_name ?? "").toLowerCase().includes(q) ||
          (c.email ?? "").toLowerCase().includes(q) ||
          (c.user_number ?? "").toLowerCase().includes(q),
    );
    return list.slice(0, 40);
  }, [candidates, candidateSearch]);

  const openAdd = () => {
    setCandidateId(null);
    setCandidateSearch("");
    setAddProject("");
    setRecoverEmail("");
    setAddOpen(true);
  };

  const promote = async () => {
    if (!candidateId || !addProject) {
      toast.error("Select a user and a project");
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("assign_project_admin", {
      _user_id: candidateId,
      _project_id: addProject,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({
      action: "admin.granted",
      entityType: "user_role",
      entityId: candidateId,
      metadata: { role: "project_admin", project_id: addProject },
    });
    toast.success("Administrator access granted");
    setAddOpen(false);
    load();
  };

  const sendRecovery = async () => {
    const email = recoverEmail.trim();
    if (!email) return toast.error("Enter the administrator's email address");
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({ action: "admin.recovery_sent", entityType: "auth_user", metadata: { email } });
    toast.success(`Secure recovery link sent to ${email}`);
  };

  const openMove = (r: Row) => {
    setMoveTarget(r);
    setMoveProject(r.project_id ?? "");
  };

  const changeProject = async () => {
    if (!moveTarget || !moveProject) return;
    setBusy(true);
    const [{ error: roleErr }, { error: profErr }] = await Promise.all([
      supabase
        .from("user_roles")
        .update({ project_id: moveProject })
        .eq("user_id", moveTarget.id)
        .eq("role", "project_admin"),
      supabase.from("profiles").update({ project_id: moveProject }).eq("id", moveTarget.id),
    ]);
    setBusy(false);
    if (roleErr || profErr) return toast.error((roleErr ?? profErr)!.message);
    await logAudit({
      action: "admin.project_changed",
      entityType: "user_role",
      entityId: moveTarget.id,
      metadata: { project_id: moveProject },
    });
    toast.success("Project assignment updated");
    setMoveTarget(null);
    load();
  };

  const revokeAccess = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    const projectId = revokeTarget.project_id;
    const { error: delErr } = await supabase
      .from("user_roles")
      .delete()
      .eq("user_id", revokeTarget.id)
      .eq("role", "project_admin");
    if (delErr) {
      setBusy(false);
      return toast.error(delErr.message);
    }
    const { error: insErr } = await supabase
      .from("user_roles")
      .insert({ user_id: revokeTarget.id, role: "beneficiary", project_id: projectId });
    setBusy(false);
    if (insErr) return toast.error(insErr.message);
    await logAudit({
      action: "admin.revoked",
      entityType: "user_role",
      entityId: revokeTarget.id,
      metadata: { project_id: projectId },
    });
    toast.success("Administrator access revoked");
    setRevokeTarget(null);
    load();
  };

  const toggleActive = async () => {
    if (!toggleTarget) return;
    setBusy(true);
    const next = !toggleTarget.is_active;
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: next })
      .eq("id", toggleTarget.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({
      action: next ? "admin.activated" : "admin.deactivated",
      entityType: "profile",
      entityId: toggleTarget.id,
    });
    toast.success(next ? "Account activated" : "Account deactivated");
    setToggleTarget(null);
    load();
  };

  const isSelf = (r: Row) => r.id === user?.id;

  const openActivity = async (r: Row) => {
    setActivityTarget(r);
    setActivityRows(null);
    const { data } = await supabase
      .from("audit_logs")
      .select("id, action, entity_type, entity_id, metadata, created_at")
      .eq("user_id", r.id)
      .order("created_at", { ascending: false })
      .limit(50);
    setActivityRows((data ?? []) as ActivityRow[]);
  };

  const openDelete = (r: Row) => {
    setDeleteTarget(r);
    setDeleteReason("");
    setDeletePassword("");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteReason.trim().length < 5) {
      return toast.error("Please provide a reason (at least 5 characters).");
    }
    if (!deletePassword) return toast.error("Enter your password to confirm this deletion.");
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("delete-administrator", {
      body: {
        targetUserId: deleteTarget.id,
        reason: deleteReason.trim(),
        password: deletePassword,
      },
    });
    setBusy(false);
    if (error || (data as { error?: string } | null)?.error) {
      return toast.error(await readFnError(error, data));
    }
    toast.success("Administrator deleted — access revoked and records preserved.");
    setDeleteTarget(null);
    setDeleteReason("");
    setDeletePassword("");
    load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={UserCog}
        title="Manage Administrators"
        description="Grant, move, suspend and audit administrator access across projects. Passwords are never displayed or stored in plain text."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            <Button size="sm" onClick={openAdd}>
              <UserPlus className="mr-1.5 h-4 w-4" /> Add administrator
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={ShieldCheck} label="Total administrators" value={stats.total} tone="navy" loading={loading} />
        <StatCard icon={UserCog} label="Project admins" value={stats.projectAdmins} tone="teal" loading={loading} />
        <StatCard icon={Users} label="Super admins" value={stats.superAdmins} tone="violet" loading={loading} />
        <StatCard icon={KeyRound} label="Active accounts" value={stats.active} tone="green" loading={loading} />
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-(--shadow-soft)">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search name, email, number…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger><SelectValue placeholder="Role" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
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
              {[...projects.entries()].map(([id, name]) => (
                <SelectItem key={id} value={id}>{name}</SelectItem>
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
                <TableHead>Administrator</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Last activity</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-52 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>
              )}
              {!loading && paged.length === 0 && (
                <TableRow><TableCell colSpan={7} className="p-0">
                  <EmptyState compact title="No administrators match your filters"
                    description="Adjust the filters or add a new administrator." />
                </TableCell></TableRow>
              )}
              {paged.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">
                      {r.full_name ?? "—"}
                      {isSelf(r) && <span className="ml-2 text-[11px] font-medium text-accent">(you)</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{r.email ?? "—"}</div>
                  </TableCell>
                  <TableCell><RoleBadge role={r.role} /></TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {r.project_id ? projects.get(r.project_id) ?? "—" : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {r.lastActivity ? timeAgo(r.lastActivity) : "No activity"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(r.created_at)}</TableCell>
                  <TableCell><ActiveBadge active={r.is_active} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="ghost" title="View details" onClick={() => setDetailsTarget(r)}>
                        <Info className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Activity history" onClick={() => openActivity(r)}>
                        <Activity className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="outline" disabled={isSelf(r)} onClick={() => openMove(r)}>
                        Move
                      </Button>
                      <Button
                        size="sm" variant="outline"
                        disabled={isSelf(r)}
                        onClick={() => setRevokeTarget(r)}
                        className="text-amber-700 hover:text-amber-800"
                      >
                        Revoke
                      </Button>
                      <Button
                        size="sm" variant={r.is_active ? "ghost" : "outline"}
                        disabled={isSelf(r)}
                        onClick={() => setToggleTarget(r)}
                        className={cn(r.is_active && "text-destructive hover:text-destructive")}
                      >
                        {r.is_active ? <UserX className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                      </Button>
                      <Button
                        size="sm" variant="ghost" title="Delete administrator"
                        disabled={isSelf(r)}
                        onClick={() => openDelete(r)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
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

      {/* Add administrator */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add administrator</DialogTitle>
            <DialogDescription>
              Promote a registered user to Project Administrator and assign them to a project. The user must
              have registered already.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Find a registered user</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input className="pl-9" placeholder="Search name, email or number…"
                  value={candidateSearch} onChange={(e) => setCandidateSearch(e.target.value)} />
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-border">
                {candidateResults.length === 0 && (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                    No eligible users found. Users must sign up before they can be promoted.
                  </p>
                )}
                {candidateResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCandidateId(c.id);
                      setRecoverEmail(c.email ?? "");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition hover:bg-slate-50",
                      candidateId === c.id && "bg-accent/5 ring-1 ring-inset ring-accent/30",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-foreground">{c.full_name ?? "Unnamed user"}</span>
                      <span className="block truncate text-xs text-muted-foreground">{c.email ?? c.user_number ?? "—"}</span>
                    </span>
                    {candidateId === c.id && <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Assign to project</Label>
              <Select value={addProject} onValueChange={setAddProject}>
                <SelectTrigger><SelectValue placeholder="Select a project" /></SelectTrigger>
                <SelectContent>
                  {[...projects.entries()].map(([id, name]) => (
                    <SelectItem key={id} value={id}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-slate-50 p-3">
              <Label className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" /> Send secure account recovery link
              </Label>
              <p className="text-xs text-muted-foreground">
                Passwords are never displayed. Send the administrator a Supabase recovery link so they can set
                their own password.
              </p>
              <div className="flex gap-2 pt-1">
                <Input placeholder="name@example.com" value={recoverEmail} onChange={(e) => setRecoverEmail(e.target.value)} />
                <Button variant="outline" onClick={sendRecovery} disabled={busy}>Send</Button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={promote} disabled={busy || !candidateId || !addProject}>
              {busy ? "Working…" : "Grant administrator access"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change project */}
      <Dialog open={!!moveTarget} onOpenChange={(o) => !o && setMoveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move administrator</DialogTitle>
            <DialogDescription>
              Reassign {moveTarget?.full_name ?? moveTarget?.email ?? "this administrator"} to a different project.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Project</Label>
            <Select value={moveProject} onValueChange={setMoveProject}>
              <SelectTrigger><SelectValue placeholder="Select a project" /></SelectTrigger>
              <SelectContent>
                {[...projects.entries()].map(([id, name]) => (
                  <SelectItem key={id} value={id}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveTarget(null)}>Cancel</Button>
            <Button onClick={changeProject} disabled={busy || !moveProject}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Activity history */}
      <Dialog open={!!activityTarget} onOpenChange={(o) => !o && setActivityTarget(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Administrator activity</DialogTitle>
            <DialogDescription>
              Recent audited actions for {activityTarget?.full_name ?? activityTarget?.email ?? "this administrator"}.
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

      {/* Administrator details */}
      <Dialog open={!!detailsTarget} onOpenChange={(o) => !o && setDetailsTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Administrator details</DialogTitle>
            <DialogDescription>Profile, project assignment and account status.</DialogDescription>
          </DialogHeader>
          {detailsTarget && (
            <div className="space-y-2.5 text-sm">
              <DetailRow label="Full name" value={detailsTarget.full_name ?? "—"} />
              <DetailRow label="Email" value={detailsTarget.email ?? "—"} />
              <DetailRow label="User number" value={detailsTarget.user_number ?? "—"} />
              <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Role</span>
                <RoleBadge role={detailsTarget.role} />
              </div>
              <DetailRow
                label="Assigned project"
                value={
                  detailsTarget.project_id
                    ? projects.get(detailsTarget.project_id) ?? "—"
                    : "No project"
                }
              />
              <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Account status</span>
                <ActiveBadge active={detailsTarget.is_active} />
              </div>
              <DetailRow label="Reports received" value={String(detailsTarget.reports)} />
              <DetailRow
                label="Open cases in project"
                value={String(openReports.get(detailsTarget.project_id ?? "") ?? 0)}
              />
              <DetailRow label="Joined" value={formatDate(detailsTarget.created_at)} />
              <DetailRow
                label="Last activity"
                value={detailsTarget.lastActivity ? formatDateTime(detailsTarget.lastActivity) : "No activity"}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailsTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete administrator */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> Delete administrator
            </DialogTitle>
            <DialogDescription>
              This immediately revokes the administrator's access. Projects, beneficiary records,
              submissions, counseling records and audit history are preserved.
            </DialogDescription>
          </DialogHeader>

          {deleteTarget && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/60 p-3 text-sm">
                <p className="font-medium text-foreground">
                  {deleteTarget.full_name ?? deleteTarget.email ?? "Administrator"}
                </p>
                <p className="text-muted-foreground">{deleteTarget.email ?? "—"}</p>
                <p className="mt-2 text-muted-foreground">
                  Assigned project:{" "}
                  {deleteTarget.project_id ? projects.get(deleteTarget.project_id) ?? "—" : "None"}
                </p>
                <p className="text-muted-foreground">
                  Open cases in project:{" "}
                  <span className="font-medium text-foreground">
                    {openReports.get(deleteTarget.project_id ?? "") ?? 0}
                  </span>
                </p>
              </div>

              {lastAdminOfProject(deleteTarget) && (
                <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    This is the only administrator for the project. Assign a replacement administrator first so
                    open cases stay covered.
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => {
                        const pid = deleteTarget.project_id ?? "";
                        setDeleteTarget(null);
                        openAdd();
                        setAddProject(pid);
                      }}
                    >
                      Assign a replacement administrator
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Reason for deletion (required)</Label>
                <Textarea
                  rows={3}
                  placeholder="Why is this administrator being removed?"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label>Confirm with your password</Label>
                <PasswordInput
                  placeholder="Your Super Admin password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Re-authentication is required for this sensitive action and it is recorded in the audit log.
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={busy || deleteReason.trim().length < 5 || !deletePassword}
            >
              {busy ? "Deleting…" : "Delete administrator"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!revokeTarget}
        onOpenChange={(o) => !o && setRevokeTarget(null)}
        title="Revoke administrator access?"
        description={`${revokeTarget?.full_name ?? revokeTarget?.email ?? "This administrator"} will be returned to a standard beneficiary account and lose project administration rights.`}
        confirmLabel="Revoke access"
        destructive
        loading={busy}
        onConfirm={revokeAccess}
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(o) => !o && setToggleTarget(null)}
        title={toggleTarget?.is_active ? "Deactivate this account?" : "Activate this account?"}
        description={
          toggleTarget?.is_active
            ? `${toggleTarget?.full_name ?? toggleTarget?.email ?? "This administrator"} will no longer be able to sign in.`
            : `${toggleTarget?.full_name ?? toggleTarget?.email ?? "This administrator"} will regain access to the platform.`
        }
        confirmLabel={toggleTarget?.is_active ? "Deactivate" : "Activate"}
        destructive={toggleTarget?.is_active}
        loading={busy}
        onConfirm={toggleActive}
      />
    </div>
  );
}
