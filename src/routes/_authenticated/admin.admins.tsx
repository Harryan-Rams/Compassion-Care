import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Info, RefreshCw, Search, ShieldCheck, UserCog, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { ActiveBadge } from "@/components/super-admin/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/reporting";

export const Route = createFileRoute("/_authenticated/admin/admins")({
  head: () => ({ meta: [{ title: "Manage Administrators — Project Admin" }] }),
  component: ManageProjectAdmins,
});

/** Hard cap on Project Administrators per project (must match promote_project_admin). */
const MAX_ADMINS = 3;

interface AdminRow {
  user_id: string;
  full_name: string | null;
  email: string | null;
  user_number: string | null;
  is_active: boolean;
  joined_at: string;
}

interface Candidate {
  id: string;
  full_name: string | null;
  email: string | null;
  user_number: string | null;
  is_active: boolean;
}

function ManageProjectAdmins() {
  const { profile } = useAuth();

  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [members, setMembers] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidateId, setCandidateId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    // list_project_admins is scoped to the caller's project server-side; the
    // profiles query is restricted to the same project by RLS.
    const [{ data: adminRows, error }, { data: profs }] = await Promise.all([
      supabase.rpc("list_project_admins"),
      supabase
        .from("profiles")
        .select("id, full_name, email, user_number, is_active, deleted_at")
        .order("created_at", { ascending: false }),
    ]);
    if (error) toast.error(error.message);
    setAdmins((adminRows ?? []) as AdminRow[]);
    setMembers(
      (profs ?? [])
        .filter((p) => !p.deleted_at)
        .map((p) => ({
          id: p.id,
          full_name: p.full_name,
          email: p.email,
          user_number: p.user_number,
          is_active: p.is_active,
        })),
    );
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const atCapacity = admins.length >= MAX_ADMINS;

  const candidates = useMemo(() => {
    const adminIds = new Set(admins.map((a) => a.user_id));
    const q = candidateSearch.trim().toLowerCase();
    return members
      .filter((m) => !adminIds.has(m.id) && m.is_active)
      .filter((m) =>
        !q
          ? true
          : (m.full_name ?? "").toLowerCase().includes(q) ||
            (m.email ?? "").toLowerCase().includes(q) ||
            (m.user_number ?? "").toLowerCase().includes(q),
      )
      .slice(0, 50);
  }, [members, admins, candidateSearch]);

  const openAdd = () => {
    setCandidateId(null);
    setCandidateSearch("");
    setAddOpen(true);
  };

  const promote = async () => {
    if (!candidateId) return toast.error("Select a member to promote");
    setBusy(true);
    const { error } = await supabase.rpc("promote_project_admin", { _user_id: candidateId });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Administrator added to your project");
    setAddOpen(false);
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={UserCog}
        title="Manage Administrators"
        description={`Add fellow administrators for your project. A project may have at most ${MAX_ADMINS} administrators.`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            <Button size="sm" onClick={openAdd} disabled={atCapacity}>
              <UserPlus className="mr-1.5 h-4 w-4" /> Add administrator
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={UserCog}
          label="Administrators"
          value={`${admins.length} / ${MAX_ADMINS}`}
          tone={atCapacity ? "amber" : "navy"}
          loading={loading}
        />
        <StatCard
          icon={ShieldCheck}
          label="Active"
          value={admins.filter((a) => a.is_active).length}
          tone="green"
          loading={loading}
        />
        <StatCard
          icon={UserPlus}
          label="Available slots"
          value={Math.max(0, MAX_ADMINS - admins.length)}
          tone="teal"
          loading={loading}
        />
      </div>

      {atCapacity && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-800">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Your project already has the maximum of {MAX_ADMINS} administrators. Contact the Super
          Admin to change the administrator team.
        </p>
      )}

      <div className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Administrator</TableHead>
              <TableHead>User number</TableHead>
              <TableHead>Added</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!loading && admins.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="p-0">
                  <EmptyState
                    compact
                    title="No administrators found"
                    description="Your project has no administrators."
                  />
                </TableCell>
              </TableRow>
            )}
            {admins.map((a) => (
              <TableRow key={a.user_id}>
                <TableCell>
                  <div className="font-medium text-foreground">
                    {a.full_name ?? "—"}
                    {a.user_id === profile?.id && (
                      <span className="ml-2 text-[11px] font-medium text-accent">(you)</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">{a.email ?? "—"}</div>
                </TableCell>
                <TableCell className="font-mono text-sm">{a.user_number ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {formatDate(a.joined_at)}
                </TableCell>
                <TableCell>
                  <ActiveBadge active={a.is_active} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Add administrator */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add administrator</DialogTitle>
            <DialogDescription>
              Promote an active member of your project to Project Administrator. They will be able
              to manage reports, users and cases for your project only.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Find a registered member</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder="Search name, email or number…"
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                />
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-border">
                {candidates.length === 0 && (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                    No eligible members found. Members must have registered in your project first.
                  </p>
                )}
                {candidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCandidateId(c.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition hover:bg-slate-50",
                      candidateId === c.id && "bg-accent/5 ring-1 ring-inset ring-accent/30",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-foreground">
                        {c.full_name ?? "Unnamed member"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {c.email ?? c.user_number ?? "—"}
                      </span>
                    </span>
                    {candidateId === c.id && (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5 text-xs text-sky-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Your project currently has {admins.length} of {MAX_ADMINS} administrators. This action
              is recorded in the audit trail.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={promote} disabled={busy || !candidateId}>
              {busy ? "Working…" : "Add administrator"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
