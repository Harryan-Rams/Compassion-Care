import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  Eye, FileText, HeartHandshake, Info, LifeBuoy, MessageCircleHeart, RefreshCw,
  Search, Users, UserCheck, UserX,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { ConfirmDialog } from "@/components/super-admin/ConfirmDialog";
import { ActiveBadge } from "@/components/super-admin/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { formatDate } from "@/lib/reporting";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/admin/users")({
  head: () => ({ meta: [{ title: "Manage Users — Project Admin" }] }),
  component: ManageProjectUsers,
});

/** Simplified status vocabulary shown to administrators (spec §5/§6). */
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

type Bucket = "reports" | "counseling" | "prayer" | "assistance";

const BUCKETS: { key: Bucket; label: string; icon: LucideIcon }[] = [
  { key: "reports", label: "Reports", icon: FileText },
  { key: "counseling", label: "Counseling", icon: MessageCircleHeart },
  { key: "prayer", label: "Prayer", icon: HeartHandshake },
  { key: "assistance", label: "Assistance", icon: LifeBuoy },
];

function inBucket(category: string, bucket: Bucket): boolean {
  switch (bucket) {
    case "reports":
      return true;
    case "prayer":
      return category === "spiritual";
    case "assistance":
      return category === "family" || category === "other";
    default:
      return false;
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

interface UserRow {
  id: string;
  full_name: string | null;
  email: string | null;
  user_number: string | null;
  project_id: string | null;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
}

function ManageProjectUsers() {
  const { profile } = useAuth();

  const [rows, setRows] = useState<UserRow[]>([]);
  const [stats, setStats] = useState<Map<string, UserStats>>(new Map());
  const [projectCode, setProjectCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<UserRow | null>(null);
  const [toggleTarget, setToggleTarget] = useState<UserRow | null>(null);

  const load = async () => {
    setLoading(true);
    // RLS scopes both queries to the administrator's own project.
    const [{ data: profs }, { data: reports }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, email, user_number, project_id, is_active, deleted_at, created_at")
        .order("created_at", { ascending: false }),
      supabase.from("reports").select("user_id, category, status, is_anonymous"),
    ]);

    const statsByUser = new Map<string, UserStats>();
    (reports ?? []).forEach((r) => {
      // Confidentiality (spec §5): anonymous submissions are never attributed
      // to an identifiable user, so they are excluded from per-user counts.
      if (r.is_anonymous) return;
      const current = statsByUser.get(r.user_id) ?? emptyUserStats();
      const simple = toSimpleStatus(r.status);
      BUCKETS.forEach((b) => {
        if (!inBucket(r.category, b.key)) return;
        current[b.key].count += 1;
        current[b.key].statuses[simple] += 1;
      });
      statsByUser.set(r.user_id, current);
    });

    setRows(((profs ?? []) as UserRow[]).filter((p) => !p.deleted_at));
    setStats(statsByUser);
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!profile?.project_id) return;
    supabase
      .from("projects")
      .select("project_code")
      .eq("id", profile.project_id)
      .maybeSingle()
      .then(({ data }) => setProjectCode(data?.project_code ?? null));
  }, [profile?.project_id]);

  const totals = useMemo(() => {
    const active = rows.filter((u) => u.is_active).length;
    let submissions = 0;
    rows.forEach((u) => {
      const s = stats.get(u.id);
      if (s) submissions += s.reports.count;
    });
    return { total: rows.length, active, inactive: rows.length - active, submissions };
  }, [rows, stats]);

  const filtered = rows.filter((u) => {
    if (statusFilter === "active" && !u.is_active) return false;
    if (statusFilter === "inactive" && u.is_active) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (u.full_name ?? "").toLowerCase().includes(q) ||
      (u.user_number ?? "").toLowerCase().includes(q) ||
      (u.email ?? "").toLowerCase().includes(q)
    );
  });

  const setActive = async (target: UserRow, next: boolean) => {
    setBusy(target.id);
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: next })
      .eq("id", target.id);
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logAudit({
      action: next ? "user.activated" : "user.deactivated",
      entityType: "profile",
      entityId: target.id,
    });
    toast.success(next ? "User activated" : "User deactivated");
    setToggleTarget(null);
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        title="Manage Users"
        description={`Beneficiaries registered in your project${projectCode ? ` (${projectCode})` : ""}. Only permitted profile details and submission counts are shown.`}
        actions={
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} label="Total users" value={totals.total} tone="navy" loading={loading} />
        <StatCard icon={UserCheck} label="Active" value={totals.active} tone="green" loading={loading} />
        <StatCard icon={UserX} label="Inactive" value={totals.inactive} tone="slate" loading={loading} />
        <StatCard icon={FileText} label="Total submissions" value={totals.submissions} tone="teal" loading={loading} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search by name, number or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
          <SelectTrigger className="h-10 w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active only</SelectItem>
            <SelectItem value="inactive">Inactive only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden shadow-(--shadow-soft)">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>User number</TableHead>
              <TableHead>Registered</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Submissions</TableHead>
              <TableHead className="w-48 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>
            )}
            {!loading && filtered.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                No users match your filters.
              </TableCell></TableRow>
            )}
            {filtered.map((u) => {
              const submissionCount = stats.get(u.id)?.reports.count ?? 0;
              return (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-medium">{u.full_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">{u.user_number ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDate(u.created_at)}</TableCell>
                  <TableCell><ActiveBadge active={u.is_active} /></TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{submissionCount}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        title="View profile & submissions"
                        onClick={() => setDetailsTarget(u)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title={u.is_active ? "Deactivate user" : "Activate user"}
                        disabled={busy === u.id || u.id === profile?.id}
                        onClick={() => setToggleTarget(u)}
                      >
                        {u.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* User details */}
      <Dialog open={!!detailsTarget} onOpenChange={(open) => !open && setDetailsTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{detailsTarget?.full_name ?? "User profile"}</DialogTitle>
            <DialogDescription>
              Permitted profile information and submission counts for this beneficiary.
            </DialogDescription>
          </DialogHeader>

          {detailsTarget && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Detail label="Full name" value={detailsTarget.full_name ?? "—"} />
                <Detail label="Email" value={detailsTarget.email ?? "—"} />
                <Detail label="User number" value={detailsTarget.user_number ?? "—"} mono />
                <Detail label="Project" value={projectCode ?? "—"} />
                <div className="space-y-1">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Account status</p>
                  <ActiveBadge active={detailsTarget.is_active} />
                </div>
                <Detail label="Registered" value={formatDate(detailsTarget.created_at)} />
              </div>

              <div className="rounded-xl border border-border bg-slate-50/60 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Submissions
                </p>
                <div className="space-y-3">
                  {BUCKETS.map((b) => {
                    const stat = stats.get(detailsTarget.id)?.[b.key];
                    return (
                      <div key={b.key} className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <b.icon className="h-4 w-4 text-muted-foreground" />
                          {b.label}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <span className="mr-1 text-sm font-semibold tabular-nums text-foreground">
                            {stat?.count ?? 0}
                          </span>
                          {stat &&
                            SIMPLE_STATUS_ORDER.filter((s) => stat.statuses[s] > 0).map((s) => (
                              <span
                                key={s}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                  SIMPLE_STATUS_TONE[s],
                                )}
                              >
                                {SIMPLE_STATUS_LABEL[s]}
                                <span className="tabular-nums">{stat.statuses[s]}</span>
                              </span>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5 text-xs text-sky-800">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                For confidentiality, only submission counts and statuses are shown here. Report
                contents, counseling notes and other beneficiaries' messages are never displayed.
                Anonymous reports are not linked to any identified user.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailsTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Activate / deactivate confirmation */}
      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={toggleTarget?.is_active ? "Deactivate this user?" : "Activate this user?"}
        description={
          toggleTarget?.is_active
            ? `${toggleTarget?.full_name ?? "This user"} will no longer be able to sign in. Their records are preserved and can be reactivated at any time.`
            : `${toggleTarget?.full_name ?? "This user"} will regain access to submit and view their own reports.`
        }
        confirmLabel={toggleTarget?.is_active ? "Deactivate" : "Activate"}
        loading={busy === toggleTarget?.id}
        destructive={toggleTarget?.is_active}
        onConfirm={() => toggleTarget && setActive(toggleTarget, !toggleTarget.is_active)}
      />
    </div>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-1">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("text-sm font-medium text-foreground", mono && "font-mono")}>{value}</p>
    </div>
  );
}
