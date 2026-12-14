import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Building2, Eye, FileText, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2,
  UserCog, Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/reporting";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/super-admin/projects")({
  head: () => ({ meta: [{ title: "Projects — Super Admin" }] }),
  component: ProjectsPage,
});

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  county: string | null;
  description: string | null;
  status: string;
  deleted_at: string | null;
  created_at: string;
}

const CODE_RE = /^[A-Za-z0-9-]{2,20}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const emptyCreate = {
  project_code: "",
  project_name: "",
  description: "",
  status: "active",
  admin_name: "",
  admin_email: "",
  admin_password: "",
  admin_confirm: "",
};

function StatusPill({ status }: { status: string }) {
  const active = status !== "inactive";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium",
        active
          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
          : "bg-slate-100 text-slate-600 border-slate-200",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-emerald-500" : "bg-slate-400")} />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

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

function ProjectsPage() {
  const { roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const isSuper = roles.includes("super_admin");

  const [rows, setRows] = useState<Project[]>([]);
  const [counts, setCounts] = useState<Map<string, { users: number; reports: number }>>(new Map());
  const [admins, setAdmins] = useState<Map<string, { name: string; email: string | null }[]>>(new Map());

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ ...emptyCreate });

  const [editing, setEditing] = useState<Project | null>(null);
  const [editForm, setEditForm] = useState({
    project_code: "", project_name: "", county: "", description: "", status: "active",
  });

  const [details, setDetails] = useState<Project | null>(null);

  // Delete (soft) dialog
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  useEffect(() => {
    if (!authLoading && !isSuper) navigate({ to: "/dashboard" });
  }, [authLoading, isSuper, navigate]);

  const load = async () => {
    setLoading(true);
    const [{ data: projs }, { data: profs }, { data: reps }, { data: roleRows }] = await Promise.all([
      supabase.from("projects").select("*").order("project_code"),
      supabase.from("profiles").select("id, full_name, email, project_id"),
      supabase.from("reports").select("project_id"),
      supabase.from("user_roles").select("user_id, role, project_id"),
    ]);
    setRows((projs ?? []) as Project[]);

    const c = new Map<string, { users: number; reports: number }>();
    (profs ?? []).forEach((p) => {
      if (!p.project_id) return;
      const v = c.get(p.project_id) ?? { users: 0, reports: 0 };
      v.users += 1;
      c.set(p.project_id, v);
    });
    (reps ?? []).forEach((r) => {
      const v = c.get(r.project_id) ?? { users: 0, reports: 0 };
      v.reports += 1;
      c.set(r.project_id, v);
    });
    setCounts(c);

    const profileById = new Map((profs ?? []).map((p) => [p.id, p]));
    const adminMap = new Map<string, { name: string; email: string | null }[]>();
    (roleRows ?? []).forEach((r) => {
      if (r.role !== "project_admin" || !r.project_id) return;
      const pr = profileById.get(r.user_id);
      const list = adminMap.get(r.project_id) ?? [];
      list.push({ name: pr?.full_name ?? "Unnamed administrator", email: pr?.email ?? null });
      adminMap.set(r.project_id, list);
    });
    setAdmins(adminMap);

    setLoading(false);
  };

  useEffect(() => {
    if (isSuper) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuper]);

  const totals = useMemo(() => {
    let users = 0;
    let reports = 0;
    const deleted = new Set(rows.filter((p) => p.deleted_at).map((p) => p.id));
    counts.forEach((v, id) => {
      if (deleted.has(id)) return;
      users += v.users;
      reports += v.reports;
    });
    return { projects: rows.filter((p) => !p.deleted_at).length, users, reports };
  }, [counts, rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((p) => {
      const isDeleted = !!p.deleted_at;
      if (statusFilter === "deleted") {
        if (!isDeleted) return false;
      } else {
        if (isDeleted) return false;
        if (statusFilter !== "all" && (p.status ?? "active") !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        p.project_code.toLowerCase().includes(q) ||
        p.project_name.toLowerCase().includes(q) ||
        (p.county ?? "").toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  // ---- Create project + administrator (atomic, via Edge Function) ----
  const openCreate = () => {
    setCreateForm({ ...emptyCreate });
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    const code = createForm.project_code.trim().toUpperCase();
    const name = createForm.project_name.trim();
    const adminName = createForm.admin_name.trim();
    const adminEmail = createForm.admin_email.trim().toLowerCase();

    if (!CODE_RE.test(code)) return toast.error("Project code must be 2–20 letters, numbers or dashes.");
    if (name.length < 2) return toast.error("Project name is required.");
    if (rows.some((p) => !p.deleted_at && p.project_code.toUpperCase() === code)) {
      return toast.error(`Project code ${code} is already registered.`);
    }
    if (adminName.length < 2) return toast.error("Administrator full name is required.");
    if (!EMAIL_RE.test(adminEmail)) return toast.error("Enter a valid administrator email address.");
    if (createForm.admin_password.length < 8) {
      return toast.error("Temporary password must be at least 8 characters.");
    }
    if (createForm.admin_password !== createForm.admin_confirm) {
      return toast.error("The two passwords do not match.");
    }

    setBusy(true);
    const { data, error } = await supabase.functions.invoke("create-project-admin", {
      body: {
        projectCode: code,
        projectName: name,
        description: createForm.description.trim() || null,
        status: createForm.status,
        adminFullName: adminName,
        adminEmail,
        adminPassword: createForm.admin_password,
      },
    });
    setBusy(false);

    if (error || (data as { error?: string } | null)?.error) {
      return toast.error(await readFnError(error, data));
    }

    toast.success(`${name} (${code}) created with administrator ${adminEmail}.`);
    setCreateOpen(false);
    await load();
  };

  // ---- Edit project ----
  const openEdit = (p: Project) => {
    setEditing(p);
    setEditForm({
      project_code: p.project_code,
      project_name: p.project_name,
      county: p.county ?? "",
      description: p.description ?? "",
      status: p.status ?? "active",
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!editForm.project_code.trim() || !editForm.project_name.trim()) {
      return toast.error("Project code and name are required");
    }
    setBusy(true);
    const payload = {
      project_code: editForm.project_code.trim().toUpperCase(),
      project_name: editForm.project_name.trim(),
      county: editForm.county.trim() || null,
      description: editForm.description.trim() || null,
      status: editForm.status,
    };
    const { error } = await supabase.from("projects").update(payload).eq("id", editing.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({
      action: "project.updated",
      entityType: "project",
      entityId: editing.id,
      metadata: { project_code: payload.project_code },
    });
    toast.success("Project updated");
    setEditing(null);
    load();
  };

  // ---- Delete project (soft delete, via Edge Function) ----
  const openDelete = (p: Project) => {
    setDeleteTarget(p);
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
    const { data, error } = await supabase.functions.invoke("delete-project", {
      body: {
        projectId: deleteTarget.id,
        reason: deleteReason.trim(),
        password: deletePassword,
      },
    });
    setBusy(false);
    if (error || (data as { error?: string } | null)?.error) {
      return toast.error(await readFnError(error, data));
    }
    toast.success("Project deleted — records preserved.");
    setDeleteTarget(null);
    setDeleteReason("");
    setDeletePassword("");
    load();
  };

  if (!isSuper) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Building2}
        title="Project Management"
        description="Create Compassion projects, register their unique codes and assign a Project Administrator in one secure step."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/super-admin/admins">
                <UserCog className="mr-1.5 h-4 w-4" /> Administrators
              </Link>
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" /> New project
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard icon={Building2} label="Total projects" value={totals.projects} tone="navy" loading={loading} />
        <StatCard icon={Users} label="Assigned users" value={totals.users} tone="teal" loading={loading} />
        <StatCard icon={FileText} label="Reports received" value={totals.reports} tone="violet" loading={loading} />
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-(--shadow-soft)">
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search code, name, region…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="md:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="deleted">Deleted</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Administrator</TableHead>
                <TableHead className="text-right">Users</TableHead>
                <TableHead className="text-right">Reports</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-32 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>
              )}
              {!loading && filtered.length === 0 && (
                <TableRow><TableCell colSpan={8} className="p-0">
                  <EmptyState compact title="No projects found" description="Create your first project or adjust the filters." />
                </TableCell></TableRow>
              )}
              {filtered.map((p) => {
                const c = counts.get(p.id) ?? { users: 0, reports: 0 };
                const list = admins.get(p.id) ?? [];
                return (
                  <TableRow key={p.id}>
                    <TableCell><Badge variant="outline" className="font-mono">{p.project_code}</Badge></TableCell>
                    <TableCell className="font-medium text-foreground">{p.project_name}</TableCell>
                    <TableCell>
                      {p.deleted_at ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Deleted
                        </span>
                      ) : (
                        <StatusPill status={p.status ?? "active"} />
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {list.length === 0 ? (
                        <span className="text-amber-600">Unassigned</span>
                      ) : (
                        <span title={list.map((a) => a.email ?? a.name).join(", ")}>
                          {list[0].name}
                          {list.length > 1 && ` +${list.length - 1}`}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.users}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.reports}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(p.created_at)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" title="Project details" onClick={() => setDetails(p)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" title="Edit project" onClick={() => openEdit(p)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title={p.deleted_at ? "Project already deleted" : "Delete project"}
                          className="text-destructive hover:text-destructive"
                          disabled={!!p.deleted_at}
                          onClick={() => openDelete(p)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* ---------- Create project + administrator ---------- */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create new project</DialogTitle>
            <DialogDescription>
              Register the project and its Project Administrator together. The administrator will only be able
              to access this project.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6">
            <section className="space-y-4 rounded-xl border border-border/60 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Building2 className="h-4 w-4 text-primary" /> Project information
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Project name</Label>
                  <Input placeholder="Nairobi Youth Center" value={createForm.project_name}
                    onChange={(e) => setCreateForm({ ...createForm, project_name: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Project code</Label>
                  <Input placeholder="KE0258" value={createForm.project_code}
                    onChange={(e) => setCreateForm({ ...createForm, project_code: e.target.value.toUpperCase() })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Project description</Label>
                <Textarea rows={3} placeholder="A short description of the project's purpose and community…"
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} />
              </div>
              <div className="space-y-2 sm:max-w-xs">
                <Label>Project status</Label>
                <Select value={createForm.status} onValueChange={(v) => setCreateForm({ ...createForm, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </section>

            <section className="space-y-4 rounded-xl border border-border/60 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ShieldCheck className="h-4 w-4 text-accent" /> Assign Project Administrator
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Administrator full name</Label>
                  <Input placeholder="Jane Doe" value={createForm.admin_name}
                    onChange={(e) => setCreateForm({ ...createForm, admin_name: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Administrator email</Label>
                  <Input type="email" placeholder="jane@example.org" value={createForm.admin_email}
                    onChange={(e) => setCreateForm({ ...createForm, admin_email: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Temporary password</Label>
                  <PasswordInput placeholder="At least 8 characters" value={createForm.admin_password}
                    onChange={(e) => setCreateForm({ ...createForm, admin_password: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Confirm temporary password</Label>
                  <PasswordInput placeholder="Re-enter password" value={createForm.admin_confirm}
                    onChange={(e) => setCreateForm({ ...createForm, admin_confirm: e.target.value })} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                The administrator will be asked to change this temporary password at first sign-in. Passwords
                are stored only as secure hashes and are never displayed.
              </p>
            </section>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submitCreate} disabled={busy}>
              {busy ? "Creating…" : "Create Project & Administrator"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Edit project ---------- */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit project</DialogTitle>
            <DialogDescription>Update the project's details. Codes must stay unique.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Project name</Label>
                <Input value={editForm.project_name}
                  onChange={(e) => setEditForm({ ...editForm, project_name: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Project code</Label>
                <Input value={editForm.project_code}
                  onChange={(e) => setEditForm({ ...editForm, project_code: e.target.value.toUpperCase() })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>County / Region</Label>
              <Input placeholder="Nairobi" value={editForm.county}
                onChange={(e) => setEditForm({ ...editForm, county: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Project description</Label>
              <Textarea rows={3} value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />
            </div>
            <div className="space-y-2 sm:max-w-xs">
              <Label>Status</Label>
              <Select value={editForm.status} onValueChange={(v) => setEditForm({ ...editForm, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={saveEdit} disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Project details ---------- */}
      <Dialog open={!!details} onOpenChange={(o) => !o && setDetails(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              {details?.project_name}
            </DialogTitle>
            <DialogDescription>Project overview and assigned administrator.</DialogDescription>
          </DialogHeader>
          {details && (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Project code</span>
                <Badge variant="outline" className="font-mono">{details.project_code}</Badge>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Status</span>
                <StatusPill status={details.status ?? "active"} />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Users</span>
                <span className="tabular-nums">{counts.get(details.id)?.users ?? 0}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-muted-foreground">Reports received</span>
                <span className="tabular-nums">{counts.get(details.id)?.reports ?? 0}</span>
              </div>
              {details.description && (
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Description</p>
                  <p className="rounded-xl border border-border/60 p-3 text-muted-foreground">{details.description}</p>
                </div>
              )}
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Administrator</p>
                {(admins.get(details.id) ?? []).length === 0 ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-700">
                    No administrator is assigned to this project.
                  </p>
                ) : (
                  (admins.get(details.id) ?? []).map((a, i) => (
                    <p key={i} className="rounded-xl border border-border/60 p-3">
                      {a.name}
                      <span className="ml-2 text-muted-foreground">{a.email ?? "—"}</span>
                    </p>
                  ))
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetails(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Delete project (soft) ---------- */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> Delete project
            </DialogTitle>
            <DialogDescription>
              This deactivates the project and hides it from active views. All beneficiary records,
              submissions, counseling records and audit history are preserved and recoverable.
            </DialogDescription>
          </DialogHeader>

          {deleteTarget && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/60 p-3 text-sm">
                <p className="font-medium text-foreground">{deleteTarget.project_name}</p>
                <p className="font-mono text-muted-foreground">{deleteTarget.project_code}</p>
                <p className="mt-2 text-muted-foreground">
                  Assigned users:{" "}
                  <span className="font-medium text-foreground">
                    {counts.get(deleteTarget.id)?.users ?? 0}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Reports on record:{" "}
                  <span className="font-medium text-foreground">
                    {counts.get(deleteTarget.id)?.reports ?? 0}
                  </span>
                </p>
              </div>

              <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  No new registrations will be accepted for this project. Records are retained, not erased.
                </div>
              </div>

              <div className="space-y-2">
                <Label>Reason for deletion (required)</Label>
                <Textarea
                  rows={3}
                  placeholder="Why is this project being deleted?"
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
              {busy ? "Deleting…" : "Delete project"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
