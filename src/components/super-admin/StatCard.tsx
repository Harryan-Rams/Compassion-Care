import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatTone = "navy" | "teal" | "amber" | "red" | "green" | "violet" | "slate";

const TONES: Record<StatTone, { icon: string; ring: string; value: string }> = {
  navy: { icon: "bg-primary/10 text-primary", ring: "hover:border-primary/40", value: "text-primary" },
  teal: { icon: "bg-accent/10 text-accent", ring: "hover:border-accent/40", value: "text-accent" },
  amber: { icon: "bg-amber-100 text-amber-700", ring: "hover:border-amber-300", value: "text-amber-700" },
  red: { icon: "bg-red-100 text-red-700", ring: "hover:border-red-300", value: "text-red-700" },
  green: { icon: "bg-emerald-100 text-emerald-700", ring: "hover:border-emerald-300", value: "text-emerald-700" },
  violet: { icon: "bg-violet-100 text-violet-700", ring: "hover:border-violet-300", value: "text-violet-700" },
  slate: { icon: "bg-slate-100 text-slate-600", ring: "hover:border-slate-300", value: "text-slate-800" },
};

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: number | string;
  hint?: string;
  tone?: StatTone;
  loading?: boolean;
  to?: string;
}

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "navy",
  loading,
  to,
}: StatCardProps) {
  const t = TONES[tone];

  const inner = (
    <div
      className={cn(
        "group h-full rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft) transition-all duration-200",
        "hover:-translate-y-0.5 hover:shadow-(--shadow-elevated)",
        t.ring,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className={cn("h-11 w-11 rounded-xl grid place-items-center", t.icon)}>
          <Icon className="h-5 w-5" />
        </div>
        {hint && (
          <span className="text-[11px] font-medium text-muted-foreground text-right leading-tight">
            {hint}
          </span>
        )}
      </div>
      <div className={cn("mt-4 text-3xl font-display font-semibold tabular-nums", t.value)}>
        {loading ? "—" : value}
      </div>
      <div className="mt-1 text-sm font-medium text-muted-foreground">{label}</div>
    </div>
  );

  if (to) {
    return (
      <Link to={to as never} className="block">
        {inner}
      </Link>
    );
  }
  return inner;
}
