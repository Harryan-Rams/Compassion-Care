import { cn } from "@/lib/utils";
import {
  CATEGORY_LABEL,
  CATEGORY_TONE,
  STATUS_LABEL,
  STATUS_TONE,
  URGENCY_LABEL,
  URGENCY_TONE,
  type ReportCategory,
  type ReportStatus,
  type ReportUrgency,
} from "@/lib/reporting";

function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const key = status as ReportStatus;
  return (
    <Pill className={STATUS_TONE[key] ?? "bg-slate-100 text-slate-600 border-slate-200"}>
      {STATUS_LABEL[key] ?? status}
    </Pill>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  const key = category as ReportCategory;
  return (
    <Pill className={CATEGORY_TONE[key] ?? "bg-slate-100 text-slate-600 border-slate-200"}>
      {CATEGORY_LABEL[key] ?? category}
    </Pill>
  );
}

export function UrgencyBadge({ urgency }: { urgency: string }) {
  const key = urgency as ReportUrgency;
  return (
    <Pill className={URGENCY_TONE[key] ?? "bg-slate-100 text-slate-600 border-slate-200"}>
      {URGENCY_LABEL[key] ?? urgency}
    </Pill>
  );
}

const ROLE_TONE: Record<string, string> = {
  super_admin: "bg-primary/10 text-primary border-primary/20",
  project_admin: "bg-accent/10 text-accent border-accent/20",
  beneficiary: "bg-slate-100 text-slate-600 border-slate-200",
};

const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super admin",
  project_admin: "Project admin",
  beneficiary: "Beneficiary",
};

export function RoleBadge({ role }: { role: string }) {
  return (
    <Pill className={ROLE_TONE[role] ?? "bg-slate-100 text-slate-600 border-slate-200"}>
      {ROLE_LABEL[role] ?? role}
    </Pill>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <Pill
      className={
        active
          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
          : "bg-slate-100 text-slate-500 border-slate-200"
      }
    >
      <span
        className={cn(
          "mr-1.5 h-1.5 w-1.5 rounded-full",
          active ? "bg-emerald-500" : "bg-slate-400",
        )}
      />
      {active ? "Active" : "Inactive"}
    </Pill>
  );
}
