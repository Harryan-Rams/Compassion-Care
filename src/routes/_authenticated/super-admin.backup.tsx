import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Activity, Building2, Database, Download, FileText, HardDriveDownload,
  Info, ShieldCheck, Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { ConfirmDialog } from "@/components/super-admin/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/super-admin/backup")({
  head: () => ({ meta: [{ title: "Backup & Data Management — Super Admin" }] }),
  component: BackupPage,
});

type DatasetKey = "reports" | "profiles" | "projects" | "user_roles" | "audit_logs";

interface Dataset {
  key: DatasetKey;
  label: string;
  description: string;
  icon: LucideIcon;
}

const DATASETS: Dataset[] = [
  { key: "reports", label: "Confidential reports", description: "All case records with status, urgency and category.", icon: FileText },
  { key: "profiles", label: "User profiles", description: "Registered accounts, projects and activation status.", icon: Users },
  { key: "projects", label: "Projects", description: "Project register with codes, names and counties.", icon: Building2 },
  { key: "user_roles", label: "Role assignments", description: "Role and project mappings for every account.", icon: ShieldCheck },
  { key: "audit_logs", label: "Audit trail", description: "Administrative and case events for compliance.", icon: Activity },
];

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const header = Object.keys(rows[0]);
  const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [header.join(","), ...rows.map((r) => header.map((h) => escape(r[h])).join(","))].join("\n");
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function BackupPage() {
  const { roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  const [counts, setCounts] = useState<Record<DatasetKey, number>>({
    reports: 0, profiles: 0, projects: 0, user_roles: 0, audit_logs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<DatasetKey | null>(null);
  const [confirm, setConfirm] = useState<Dataset | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (role !== "super_admin") {
      navigate({ to: role === "project_admin" ? "/admin/dashboard" : "/user/dashboard", replace: true });
      return;
    }
    (async () => {
      setLoading(true);
      const results = await Promise.all(
        DATASETS.map((d) => supabase.from(d.key).select("*", { count: "exact", head: true })),
      );
      const next = { ...counts };
      DATASETS.forEach((d, i) => {
        next[d.key] = results[i].count ?? 0;
      });
      setCounts(next);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, role]);

  const totalRows = useMemo(
    () => Object.values(counts).reduce((a, b) => a + b, 0),
    [counts],
  );

  const runExport = async (dataset: Dataset) => {
    setConfirm(null);
    setExporting(dataset.key);
    const { data, error } = await supabase.from(dataset.key).select("*").limit(10000);
    if (error) {
      setExporting(null);
      return toast.error(error.message);
    }
    const rows = (data ?? []) as Record<string, unknown>[];
    if (!rows.length) {
      setExporting(null);
      return toast.error("Nothing to export in this dataset");
    }
    download(`compassion-${dataset.key}-${Date.now()}.csv`, toCsv(rows));
    await logAudit({
      action: "data.exported",
      entityType: dataset.key,
      metadata: { rows: rows.length },
    });
    toast.success(`Exported ${rows.length} ${dataset.label.toLowerCase()} rows`);
    setExporting(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={HardDriveDownload}
        title="Backup & Data Management"
        description="Inventory your platform data and produce compliant CSV exports. All exports are recorded in the audit trail."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Database} label="Total records" value={totalRows} tone="navy" loading={loading} />
        <StatCard icon={FileText} label="Case records" value={counts.reports} tone="teal" loading={loading} />
        <StatCard icon={Users} label="User profiles" value={counts.profiles} tone="violet" loading={loading} />
        <StatCard icon={Activity} label="Audit entries" value={counts.audit_logs} tone="slate" loading={loading} />
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-sm text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Scheduled, encrypted backups and point-in-time recovery are managed by the Supabase platform for the
          connected project. This workspace provides read-only, audited exports and never performs destructive
          operations on production data.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {DATASETS.map((d) => {
          const Icon = d.icon;
          return (
            <div key={d.key} className="flex flex-col justify-between rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
              <div className="flex items-start gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-foreground">{d.label}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{d.description}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  {loading ? "—" : counts[d.key].toLocaleString()} rows
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loading || exporting === d.key}
                  onClick={() => setConfirm(d)}
                >
                  <Download className="mr-1.5 h-4 w-4" />
                  {exporting === d.key ? "Exporting…" : "Export CSV"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {!loading && totalRows === 0 && (
        <EmptyState title="No data to back up yet" description="Once reports and users are added, exports become available here." />
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Export ${confirm?.label.toLowerCase()}?`}
        description={`This will download ${counts[confirm?.key ?? "reports"].toLocaleString()} rows as a CSV file and record the export in the audit trail. Handle the file securely as it may contain confidential information.`}
        confirmLabel="Download CSV"
        loading={!!exporting}
        onConfirm={() => confirm && runExport(confirm)}
      />
    </div>
  );
}
