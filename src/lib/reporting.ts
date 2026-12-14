// Shared presentation helpers for the Compassion Connect dashboards.
// Values mirror the Postgres enums exactly so labels never drift from the data.

export type ReportStatus =
  | "new"
  | "in_review"
  | "in_counseling"
  | "responded"
  | "escalated"
  | "resolved"
  | "closed";

export type ReportCategory =
  | "abuse"
  | "family"
  | "school"
  | "emotional"
  | "spiritual"
  | "other";

export type ReportUrgency = "low" | "medium" | "high" | "critical";

export const REPORT_STATUSES: ReportStatus[] = [
  "new",
  "in_review",
  "in_counseling",
  "responded",
  "escalated",
  "resolved",
  "closed",
];

export const REPORT_CATEGORIES: ReportCategory[] = [
  "abuse",
  "family",
  "school",
  "emotional",
  "spiritual",
  "other",
];

export const REPORT_URGENCIES: ReportUrgency[] = ["low", "medium", "high", "critical"];

export const STATUS_LABEL: Record<ReportStatus, string> = {
  new: "New",
  in_review: "In review",
  in_counseling: "In counseling",
  responded: "Responded",
  escalated: "Escalated",
  resolved: "Resolved",
  closed: "Closed",
};

export const CATEGORY_LABEL: Record<ReportCategory, string> = {
  abuse: "Abuse & protection",
  family: "Family",
  school: "School",
  emotional: "Emotional wellbeing",
  spiritual: "Spiritual / Prayer",
  other: "Other",
};

export const URGENCY_LABEL: Record<ReportUrgency, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

export const STATUS_TONE: Record<ReportStatus, string> = {
  new: "bg-sky-50 text-sky-700 border-sky-200",
  in_review: "bg-amber-50 text-amber-700 border-amber-200",
  in_counseling: "bg-violet-50 text-violet-700 border-violet-200",
  responded: "bg-teal-50 text-teal-700 border-teal-200",
  escalated: "bg-red-50 text-red-700 border-red-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  closed: "bg-slate-100 text-slate-600 border-slate-200",
};

export const URGENCY_TONE: Record<ReportUrgency, string> = {
  low: "bg-slate-100 text-slate-600 border-slate-200",
  medium: "bg-sky-50 text-sky-700 border-sky-200",
  high: "bg-amber-50 text-amber-700 border-amber-200",
  critical: "bg-red-50 text-red-700 border-red-200",
};

export const CATEGORY_TONE: Record<ReportCategory, string> = {
  abuse: "bg-red-50 text-red-700 border-red-200",
  family: "bg-indigo-50 text-indigo-700 border-indigo-200",
  school: "bg-sky-50 text-sky-700 border-sky-200",
  emotional: "bg-violet-50 text-violet-700 border-violet-200",
  spiritual: "bg-teal-50 text-teal-700 border-teal-200",
  other: "bg-slate-100 text-slate-600 border-slate-200",
};

/** A report is treated as an emergency when it is abuse-related or high/critical urgency. */
export function isEmergencyReport(r: { category: string; urgency: string }): boolean {
  return r.category === "abuse" || r.urgency === "high" || r.urgency === "critical";
}

export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** Groups an ISO timestamp into a `YYYY-MM` bucket key. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
}

/** Returns the last `count` month keys (inclusive of the current month), oldest first. */
export function lastMonthKeys(count: number): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = count - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export function initials(name: string | null | undefined, fallback = "?"): string {
  if (!name) return fallback;
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || fallback;
}
