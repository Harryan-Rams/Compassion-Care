import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  Bell,
  BellRing,
  CheckCheck,
  FileText,
  Inbox,
  MessageCircleHeart,
  ShieldAlert,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth, hasRole, primaryRole } from "@/hooks/use-auth";
import {
  SUPER_ADMIN_NOTIFICATIONS_KEY,
  fetchSuperAdminNotifications,
  useNotifications,
  type NotifType,
} from "@/lib/notifications";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { StatCard } from "@/components/super-admin/StatCard";
import { EmptyState } from "@/components/super-admin/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/reporting";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/super-admin/notifications")({
  head: () => ({ meta: [{ title: "Notifications — Super Admin" }] }),
  component: NotificationsPage,
});

const TYPE_META: Record<NotifType, { label: string; icon: LucideIcon; tone: string }> = {
  report: { label: "New report", icon: FileText, tone: "bg-sky-50 text-sky-700" },
  counseling: {
    label: "Counseling",
    icon: MessageCircleHeart,
    tone: "bg-violet-50 text-violet-700",
  },
  assignment: { label: "Pending assignment", icon: Inbox, tone: "bg-amber-50 text-amber-700" },
  registration: { label: "Registration", icon: UserPlus, tone: "bg-teal-50 text-teal-700" },
  security: { label: "Security", icon: ShieldAlert, tone: "bg-red-50 text-red-700" },
  admin: { label: "Administrative", icon: Activity, tone: "bg-slate-100 text-slate-700" },
};

function NotificationsPage() {
  const { roles, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  const { items, read, unreadCount, loading, markRead, markAllRead, dismiss } = useNotifications(
    SUPER_ADMIN_NOTIFICATIONS_KEY,
    fetchSuperAdminNotifications,
    role === "super_admin" ? "super_admin" : null,
  );

  const [tab, setTab] = useState<"all" | "unread">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | NotifType>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (role !== "super_admin") {
      navigate({
        to: role === "project_admin" ? "/admin/dashboard" : "/user/dashboard",
        replace: true,
      });
    }
  }, [authLoading, role, navigate]);

  // Only Super Administrators and Project Administrators may delete messages.
  const canDelete = hasRole(roles, "super_admin") || hasRole(roles, "project_admin");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((n) => {
      if (tab === "unread" && read.has(n.id)) return false;
      if (typeFilter !== "all" && n.type !== typeFilter) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.description.toLowerCase().includes(q);
    });
  }, [items, tab, typeFilter, search, read]);

  const grouped = useMemo(() => {
    const groups = new Map<string, typeof filtered>();
    filtered.forEach((n) => {
      const day = n.at.slice(0, 10);
      const arr = groups.get(day) ?? [];
      arr.push(n);
      groups.set(day, arr);
    });
    return [...groups.entries()];
  }, [filtered]);

  const handleDelete = (id: string, title: string) => {
    dismiss(id);
    toast.success("Notification deleted", { description: title });
  };

  const dayLabel = (day: string) => {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (day === today) return "Today";
    if (day === yesterday) return "Yesterday";
    return new Date(day).toLocaleDateString(undefined, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Bell}
        title="Notification Centre"
        description="Everything that needs your attention, derived live from reports, registrations and the audit trail."
        actions={
          <Button variant="outline" size="sm" onClick={markAllRead} disabled={unreadCount === 0}>
            <CheckCheck className="mr-1.5 h-4 w-4" /> Mark all read
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={BellRing} label="Unread" value={unreadCount} tone="red" loading={loading} />
        <StatCard
          icon={FileText}
          label="New reports"
          value={items.filter((n) => n.type === "report").length}
          tone="navy"
          loading={loading}
        />
        <StatCard
          icon={UserPlus}
          label="New registrations"
          value={items.filter((n) => n.type === "registration").length}
          tone="teal"
          loading={loading}
        />
        <StatCard
          icon={ShieldAlert}
          label="Security alerts"
          value={items.filter((n) => n.type === "security").length}
          tone="amber"
          loading={loading}
        />
      </div>

      <div className="rounded-2xl border border-border/60 bg-card shadow-(--shadow-soft)">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "unread"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium capitalize transition",
                  tab === t
                    ? "bg-primary text-primary-foreground"
                    : "text-slate-600 hover:bg-slate-100",
                )}
              >
                {t}
                {t === "unread" && unreadCount > 0 && (
                  <span className="ml-1.5 rounded-full bg-white/20 px-1.5 text-[11px]">
                    {unreadCount}
                  </span>
                )}
              </button>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | NotifType)}
              className="h-9 rounded-lg border border-border bg-white px-2 text-sm outline-none focus:border-accent"
            >
              <option value="all">All types</option>
              {Object.entries(TYPE_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative w-full lg:max-w-xs">
            <Input
              placeholder="Search notifications…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div>
          {loading && <p className="px-5 py-12 text-center text-muted-foreground">Loading…</p>}
          {!loading && filtered.length === 0 && (
            <EmptyState
              icon={Bell}
              title={tab === "unread" ? "You're all caught up" : "No notifications"}
              description={
                tab === "unread"
                  ? "There are no unread notifications right now."
                  : "Activity across the platform will appear here."
              }
            />
          )}
          {!loading &&
            grouped.map(([day, group]) => (
              <div key={day}>
                <p className="border-b border-border/60 bg-slate-50/70 px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {dayLabel(day)}
                </p>
                <div className="divide-y divide-border">
                  {group.map((n) => {
                    const meta = TYPE_META[n.type];
                    const Icon = meta.icon;
                    const isUnread = !read.has(n.id);
                    return (
                      <div
                        key={n.id}
                        className={cn(
                          "group flex items-start gap-3 px-5 py-3.5 transition hover:bg-slate-50",
                          isUnread && "bg-accent/[0.04]",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            markRead(n.id);
                            navigate({ to: n.to as never });
                          }}
                          className="flex min-w-0 flex-1 items-start gap-3 text-left"
                        >
                          <span
                            className={cn(
                              "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                              meta.tone,
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span
                                className={cn(
                                  "truncate text-sm",
                                  isUnread
                                    ? "font-semibold text-foreground"
                                    : "font-medium text-slate-600",
                                )}
                              >
                                {n.title}
                              </span>
                              {isUnread && (
                                <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                              )}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {n.description}
                            </span>
                          </span>
                        </button>
                        <span className="shrink-0 whitespace-nowrap pt-0.5 text-xs text-muted-foreground">
                          {timeAgo(n.at)}
                        </span>
                        {canDelete && (
                          <button
                            type="button"
                            aria-label="Delete notification"
                            title="Delete notification"
                            onClick={() => handleDelete(n.id, n.title)}
                            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
