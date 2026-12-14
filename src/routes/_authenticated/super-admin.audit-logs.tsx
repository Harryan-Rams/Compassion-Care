import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Activity, FileText, RefreshCw, Search, ShieldCheck, UserCog } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDateTime, timeAgo } from "@/lib/reporting";

export const Route = createFileRoute("/_authenticated/super-admin/audit-logs")({
  head: () => ({ meta: [{ title: "Audit Logs — Super Admin" }] }),
  component: AuditLogsPage,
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

function category(action: string): "report" | "admin" | "project" | "other" {
  if (action.startsWith("report.")) return "report";
  if (action.startsWith("admin.")) return "admin";
  if (action.startsWith("project.")) return "project";
  return "other";
}

const CATEGORY_TONE: Record<string, string> = {
  report: "bg-sky-50 text-sky-700 border-sky-200",
  admin: "bg-violet-50 text-violet-700 border-violet-200",
  project: "bg-teal-50 text-teal-700 border-teal-200",
  other: "bg-slate-100 text-slate-600 border-slate-200",
};

function AuditLogsPage() {
  const { roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const isSuper = roles.includes("super_admin");
  const [rows, setRows] = useState<LogRow[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!authLoading && !isSuper) navigate({ to: "/dashboard" });
  }, [authLoading, isSuper, navigate]);

  const load = async () => {
    setBusy(true);
    const { data } = await supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    setRows((data ?? []) as LogRow[]);
    const ids = [...new Set((data ?? []).map((r) => r.user_id).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles").select("id, full_name, user_number, email").in("id", ids);
      setNames(new Map((profs ?? []).map((p) => [
        p.id, p.full_name ?? p.user_number ?? p.email ?? p.id.slice(0, 8),
      ])));
    }
    setBusy(false);
  };

  useEffect(() => {
    if (isSuper) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuper]);

  const stats = useMemo(
    () => ({
      total: rows.length,
      reports: rows.filter((r) => category(r.action) === "report").length,
      admin: rows.filter((r) => category(r.action) === "admin").length,
      other: rows.filter((r) => ["project", "other"].includes(category(r.action))).length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && category(r.action) !== filter) return false;
      if (!q) return true;
      return (
        r.action.toLowerCase().includes(q) ||
        (r.entity_type ?? "").toLowerCase().includes(q) ||
        (r.user_id ? names.get(r.user_id) ?? "" : "").toLowerCase().includes(q) ||
        JSON.stringify(r.metadata ?? {}).toLowerCase().includes(q)
      );
    });
  }, [rows, search, filter, names]);

  if (!isSuper) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Activity}
        title="Audit Logs"
        description="An append-only record of case submissions, status changes, administrative actions and data exports."
        actions={
          <Button variant="outline" size="sm" onClick={load} disabled={busy}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", busy && "animate-spin")} /> Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Activity} label="Total events" value={stats.total} tone="navy" loading={busy} />
        <StatCard icon={FileText} label="Case events" value={stats.reports} tone="teal" loading={busy} />
        <StatCard icon={ShieldCheck} label="Security / admin" value={stats.admin} tone="violet" loading={busy} />
        <StatCard icon={UserCog} label="Other events" value={stats.other} tone="slate" loading={busy} />
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-(--shadow-soft)">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search action, actor or metadata…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              <SelectItem value="report">Case events</SelectItem>
              <SelectItem value="admin">Administrator events</SelectItem>
              <SelectItem value="project">Project events</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead className="min-w-[220px]">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {busy && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>}
              {!busy && filtered.length === 0 && (
                <TableRow><TableCell colSpan={5} className="p-0">
                  <EmptyState compact title="No audit events found" description="Try a different search or category." />
                </TableCell></TableRow>
              )}
              {filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={formatDateTime(r.created_at)}>
                    {timeAgo(r.created_at)}
                  </TableCell>
                  <TableCell className="text-sm">{r.user_id ? names.get(r.user_id) ?? r.user_id.slice(0, 8) : "System"}</TableCell>
                  <TableCell>
                    <span className={cn(
                      "inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs font-medium",
                      CATEGORY_TONE[category(r.action)],
                    )}>
                      {r.action}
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
        <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
          Showing {filtered.length} of {rows.length} most recent events. Logs are protected against modification — administrators
          may only append.
        </div>
      </div>
    </div>
  );
}
