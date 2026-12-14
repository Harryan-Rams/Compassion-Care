import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpDown, Download, Eye, Info, RefreshCw, Search, ShieldAlert,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/use-auth";
import {
  CATEGORY_LABEL, REPORT_CATEGORIES, REPORT_STATUSES, REPORT_URGENCIES, STATUS_LABEL,
  formatDateTime, timeAgo,
  type ReportCategory, type ReportStatus, type ReportUrgency,
} from "@/lib/reporting";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { StatCard } from "@/components/super-admin/StatCard";
import { ConfirmDialog } from "@/components/super-admin/ConfirmDialog";
import { CategoryBadge, StatusBadge, UrgencyBadge } from "@/components/super-admin/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { logAudit } from "@/lib/audit";

interface Report {
  id: string;
  subject: string;
  body: string;
  category: string;
  status: string;
  urgency: string;
  is_anonymous: boolean;
  project_id: string;
  user_id: string;
  assigned_to: string | null;
  counselor_response: string | null;
  created_at: string;
  responded_at: string | null;
}

export interface ReportsExplorerProps {
  icon: LucideIcon;
  title: string;
  description: string;
  preset?: {
    statuses?: ReportStatus[];
    categories?: ReportCategory[];
    emergenciesOnly?: boolean;
  };
  note?: string;
}

const PAGE_SIZE = 10;
type SortKey = "newest" | "oldest" | "urgency";

export function ReportsExplorer({ icon, title, description, preset, note }: ReportsExplorerProps) {
  const { user } = useAuth();
  const search = useSearch({ strict: false }) as { q?: string };

  const [rows, setRows] = useState<Report[]>([]);
  const [authors, setAuthors] = useState<Map<string, string>>(new Map());
  const [projects, setProjects] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search_, setSearch] = useState(search.q ?? "");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [urgencyFilter, setUrgencyFilter] = useState<string>("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Report | null>(null);
  const [draftStatus, setDraftStatus] = useState<string>("new");
  const [draftAssigned, setDraftAssigned] = useState<string>("unassigned");
  const [draftResponse, setDraftResponse] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);

  useEffect(() => {
    setSearch(search.q ?? "");
  }, [search.q]);

  const load = async () => {
    setLoading(true);
    const [{ data: reports, error }, { data: profs }, { data: projs }] = await Promise.all([
      supabase.from("reports").select("*").order("created_at", { ascending: false }).limit(1000),
      supabase.from("profiles").select("id, full_name, user_number, email"),
      supabase.from("projects").select("id, project_code, project_name"),
    ]);
    if (error) toast.error(error.message);
    setRows((reports ?? []) as Report[]);
    setAuthors(
      new Map((profs ?? []).map((p) => [
        p.id,
        p.full_name ?? p.user_number ?? p.email ?? p.id.slice(0, 8),
      ])),
    );
    setProjects(new Map((projs ?? []).map((p) => [p.id, `${p.project_code} — ${p.project_name}`])));
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inPreset = useCallback(
    (r: Report) => {
      if (!preset) return true;
      if (preset.statuses && !preset.statuses.includes(r.status as ReportStatus)) return false;
      if (preset.categories && !preset.categories.includes(r.category as ReportCategory)) return false;
      if (preset.emergenciesOnly) {
        if (!(r.category === "abuse" || r.urgency === "high" || r.urgency === "critical")) return false;
      }
      return true;
    },
    [preset],
  );

  const filtered = useMemo(() => {
    const q = search_.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (!inPreset(r)) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (urgencyFilter !== "all" && r.urgency !== urgencyFilter) return false;
      if (!q) return true;
      const author = r.is_anonymous ? "anonymous" : (authors.get(r.user_id) ?? "").toLowerCase();
      return (
        r.subject.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        (r.counselor_response ?? "").toLowerCase().includes(q) ||
        author.includes(q)
      );
    });
    const urgencyRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    list.sort((a, b) => {
      if (sort === "oldest") return a.created_at.localeCompare(b.created_at);
      if (sort === "urgency") {
        const d = (urgencyRank[a.urgency] ?? 9) - (urgencyRank[b.urgency] ?? 9);
        return d !== 0 ? d : b.created_at.localeCompare(a.created_at);
      }
      return b.created_at.localeCompare(a.created_at);
    });
    return list;
  }, [rows, search_, statusFilter, categoryFilter, urgencyFilter, sort, authors, inPreset]);

  useEffect(() => {
    setPage(1);
  }, [search_, statusFilter, categoryFilter, urgencyFilter, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const scoped = rows.filter(inPreset);
  const counts = {
    total: scoped.length,
    open: scoped.filter((r) => !["resolved", "closed"].includes(r.status)).length,
    counseling: scoped.filter((r) => ["in_counseling", "responded"].includes(r.status)).length,
    emergency: scoped.filter((r) => r.category === "abuse" || ["high", "critical"].includes(r.urgency)).length,
  };

  const openDetail = (r: Report) => {
    setSelected(r);
    setDraftStatus(r.status);
    setDraftAssigned(r.assigned_to ?? "unassigned");
    setDraftResponse(r.counselor_response ?? "");
  };

  // Assignee candidates are exactly the accounts this viewer may see under RLS
  // (their project for project admins, everyone for super admins).
  const assigneeOptions = useMemo(
    () =>
      [...authors.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [authors],
  );

  const persist = async () => {
    if (!selected) return;
    setSaving(true);
    const patch: TablesUpdate<"reports"> = {
      status: draftStatus as ReportStatus,
      counselor_response: draftResponse.trim() || null,
    };
    if (draftAssigned !== (selected.assigned_to ?? "unassigned")) {
      patch.assigned_to = draftAssigned === "unassigned" ? null : draftAssigned;
    }
    if (["responded", "resolved"].includes(draftStatus)) {
      patch.responded_at = new Date().toISOString();
      patch.responded_by = user?.id ?? null;
    }
    const { error } = await supabase.from("reports").update(patch).eq("id", selected.id);
    setSaving(false);
    setConfirmSave(false);
    if (error) return toast.error(error.message);
    toast.success("Case updated");
    setSelected(null);
    load();
  };

  const requestSave = () => {
    if (!selected) return;
    const isClosing = ["resolved", "closed", "escalated"].includes(draftStatus) &&
      draftStatus !== selected.status;
    if (isClosing) setConfirmSave(true);
    else persist();
  };

  const exportCsv = () => {
    const header = ["Subject", "Category", "Urgency", "Status", "Project", "Submitted by", "Created"];
    const lines = filtered.map((r) => [
      r.subject,
      CATEGORY_LABEL[r.category as ReportCategory] ?? r.category,
      r.urgency,
      STATUS_LABEL[r.status as ReportStatus] ?? r.status,
      projects.get(r.project_id) ?? "",
      r.is_anonymous ? "Anonymous" : (authors.get(r.user_id) ?? ""),
      r.created_at,
    ]);
    const csv = [header, ...lines]
      .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compassion-cases-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    void logAudit({
      action: "data.exported",
      entityType: "report",
      metadata: { rows: filtered.length, view: title },
    });
    toast.success(`Exported ${filtered.length} rows`);
  };

  const statusOptions = preset?.statuses ?? REPORT_STATUSES;
  const categoryOptions = preset?.categories ?? REPORT_CATEGORIES;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={icon}
        title={title}
        description={description}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
              <Download className="mr-1.5 h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      {note && (
        <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{note}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={ShieldAlert} label="Total in scope" value={counts.total} tone="navy" loading={loading} />
        <StatCard icon={Eye} label="Open cases" value={counts.open} tone="amber" loading={loading} />
        <StatCard icon={ArrowUpDown} label="In counseling" value={counts.counseling} tone="violet" loading={loading} />
        <StatCard icon={ShieldAlert} label="Urgent / emergency" value={counts.emergency} tone="red" loading={loading} />
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-(--shadow-soft)">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search subject, body, author…"
              value={search_}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!preset?.statuses && (
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {statusOptions.map((s) => (
                  <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {!preset?.categories && (
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {categoryOptions.map((c) => (
                  <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
            <SelectTrigger><SelectValue placeholder="Urgency" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All urgency</SelectItem>
              {REPORT_URGENCIES.map((u) => (
                <SelectItem key={u} value={u} className="capitalize">{u}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="urgency">By urgency</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Case</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Urgency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead className="w-16 text-right">View</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Loading…</TableCell>
                </TableRow>
              )}
              {!loading && paged.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="p-0">
                    <EmptyState
                      compact
                      title="No cases match your filters"
                      description="Try clearing the search or filter selections."
                    />
                  </TableCell>
                </TableRow>
              )}
              {paged.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => openDetail(r)}>
                  <TableCell className="max-w-xs">
                    <div className="truncate font-medium text-foreground">{r.subject}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {r.is_anonymous ? "Anonymous" : authors.get(r.user_id) ?? "Unknown"}
                      {r.assigned_to && (
                        <span className="ml-1 text-sky-600">
                          · Assigned: {authors.get(r.assigned_to) ?? "—"}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell><CategoryBadge category={r.category} /></TableCell>
                  <TableCell><UrgencyBadge urgency={r.urgency} /></TableCell>
                  <TableCell><StatusBadge status={r.status} /></TableCell>
                  <TableCell className="max-w-[180px] truncate text-sm text-muted-foreground">
                    {projects.get(r.project_id) ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {timeAgo(r.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); openDetail(r); }}>
                      <Eye className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row">
          <p className="text-xs text-muted-foreground">
            Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
            {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="text-xs text-muted-foreground">Page {page} / {totalPages}</span>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* Detail dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-8">{selected.subject}</DialogTitle>
                <DialogDescription>
                  Confidential case record · {formatDateTime(selected.created_at)}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CategoryBadge category={selected.category} />
                <UrgencyBadge urgency={selected.urgency} />
                <StatusBadge status={selected.status} />
              </div>
              <div className="grid gap-1 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Submitted by</span>
                  <span className="font-medium">
                    {selected.is_anonymous ? "Anonymous" : authors.get(selected.user_id) ?? "Unknown"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Project</span>
                  <span className="font-medium text-right">{projects.get(selected.project_id) ?? "—"}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Assigned to</span>
                  <span className="font-medium text-right">
                    {selected.assigned_to ? authors.get(selected.assigned_to) ?? "—" : "Unassigned"}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <p>
                  Confidential content — visible only to authorised project personnel. Reading or changing this
                  case is restricted by Row Level Security and recorded in the audit trail.
                </p>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-slate-50 p-3 text-sm whitespace-pre-wrap">
                {selected.body}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={draftStatus} onValueChange={setDraftStatus}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {REPORT_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Assigned to</Label>
                  <Select value={draftAssigned} onValueChange={setDraftAssigned}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {assigneeOptions.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Counselor / response notes</Label>
                <Textarea
                  rows={3}
                  value={draftResponse}
                  onChange={(e) => setDraftResponse(e.target.value)}
                  placeholder="Record the response, follow-up actions or referral…"
                />
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
                <Button onClick={requestSave} disabled={saving}>
                  {saving ? "Saving…" : "Save changes"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Update case status?"
        description="This will change the case status and record the update in the audit trail."
        confirmLabel="Yes, update case"
        loading={saving}
        onConfirm={persist}
      />
    </div>
  );
}
