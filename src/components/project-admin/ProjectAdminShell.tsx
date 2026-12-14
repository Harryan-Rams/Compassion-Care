import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Heart,
  HeartHandshake,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageCircleHeart,
  Search,
  UserCircle,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/reporting";
import {
  ADMIN_NOTIFICATIONS_KEY,
  fetchProjectAdminNotifications,
  useNotifications,
} from "@/lib/notifications";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Main menu",
    items: [
      { label: "Project Overview", to: "/admin/dashboard", icon: LayoutDashboard },
      { label: "Manage Users", to: "/admin/users", icon: Users },
      { label: "Reports & Submissions", to: "/admin/reports", icon: FileText },
      { label: "Counseling Management", to: "/admin/counseling", icon: MessageCircleHeart },
      { label: "Prayer Requests", to: "/admin/prayer", icon: HeartHandshake },
      { label: "Assistance Requests", to: "/admin/assistance", icon: LifeBuoy },
      { label: "Project Analytics", to: "/admin/analytics", icon: BarChart3 },
    ],
  },
  {
    heading: "Account",
    items: [
      { label: "Manage Administrators", to: "/admin/admins", icon: UserCog },
      { label: "Notifications", to: "/admin/notifications", icon: Bell },
      { label: "My Profile", to: "/admin/profile", icon: UserCircle },
    ],
  },
];

const COLLAPSE_KEY = "cc.project-admin.sidebar-collapsed";

/**
 * Chrome for the Project Administrator area (spec §6). Deliberately contains
 * only project-scoped destinations — no links to Super Admin settings, project
 * management or role management — so the navigation mirrors the backend
 * authorisation boundary enforced by RLS.
 */
export function ProjectAdminShell({ children }: { children: ReactNode }) {
  const { profile, user, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [project, setProject] = useState<{ project_code: string; project_name: string } | null>(
    null,
  );
  const [query, setQuery] = useState("");

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Load the administrator's own project (RLS restricts this to their project).
  useEffect(() => {
    if (!profile?.project_id) return;
    supabase
      .from("projects")
      .select("project_code, project_name")
      .eq("id", profile.project_id)
      .maybeSingle()
      .then(({ data }) => setProject(data ?? null));
  }, [profile?.project_id]);

  // Unread notification badge. Shares the read/dismissed state with the
  // Notifications page (see lib/notifications), so the badge clears as soon as
  // every message has been read or deleted. Queries are scoped to the admin's
  // project by RLS.
  const { unreadCount: notifCount } = useNotifications(
    ADMIN_NOTIFICATIONS_KEY,
    fetchProjectAdminNotifications,
    pathname,
  );

  const isActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ to: "/admin/reports", search: { q: query.trim() } as never });
  };

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  const displayName = profile?.full_name ?? "Project Admin";
  const displayEmail = profile?.email ?? user?.email ?? "";

  const sidebarBody = (
    <>
      {/* Brand */}
      <div
        className={cn(
          "flex h-16 items-center gap-3 border-b border-white/10 px-4",
          collapsed && "lg:justify-center lg:px-0",
        )}
      >
        <div className="h-9 w-9 shrink-0 rounded-xl bg-accent grid place-items-center text-accent-foreground">
          <Heart className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-semibold text-white">
              Compassion Connect
            </p>
            <p className="truncate text-[11px] text-white/60">
              {project ? project.project_code : "Project workspace"}
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            {!collapsed && (
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                {group.heading}
              </p>
            )}
            {group.items.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to as never}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    collapsed && "lg:justify-center lg:px-0",
                    active
                      ? "bg-accent text-accent-foreground shadow-sm"
                      : "text-white/70 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <item.icon className="h-[18px] w-[18px] shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                  {item.to === "/admin/notifications" && notifCount > 0 && (
                    <span
                      className={cn(
                        "ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white",
                        collapsed && "lg:absolute lg:right-2 lg:top-1.5 lg:ml-0",
                      )}
                      style={{ backgroundColor: "oklch(0.66 0.17 35)" }}
                    >
                      {notifCount > 99 ? "99+" : notifCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Account */}
      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={handleSignOut}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/70 transition-colors hover:bg-red-500/15 hover:text-white",
            collapsed && "lg:justify-center lg:px-0",
          )}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" />
          {!collapsed && "Logout"}
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col bg-primary transition-[width] duration-200 lg:flex",
          collapsed ? "w-20" : "w-64",
        )}
      >
        {sidebarBody}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-primary shadow-xl">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarBody}
          </aside>
        </div>
      )}

      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding] duration-200",
          collapsed ? "lg:pl-20" : "lg:pl-64",
        )}
      >
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-white/90 px-4 backdrop-blur md:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
          </button>

          <form onSubmit={handleSearch} className="relative hidden max-w-md flex-1 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search project cases, subjects…"
              className="h-10 w-full rounded-xl border border-border bg-slate-50 pl-9 pr-3 text-sm outline-none transition focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent/20"
            />
          </form>

          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/admin/notifications"
              className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {notifCount > 0 && (
                <span
                  className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                  style={{ backgroundColor: "oklch(0.66 0.17 35)" }}
                >
                  {notifCount > 9 ? "9+" : notifCount}
                </span>
              )}
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 rounded-xl border border-border bg-white px-2 py-1.5 text-left transition hover:bg-slate-50">
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                    {initials(displayName, "PA")}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden leading-tight md:block">
                  <p className="max-w-[140px] truncate text-sm font-medium text-slate-800">
                    {displayName}
                  </p>
                  <p className="max-w-[140px] truncate text-[11px] text-slate-500">Project admin</p>
                </div>
                <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <p className="truncate text-sm font-medium">{displayName}</p>
                  <p className="truncate text-xs text-muted-foreground">{displayEmail}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate({ to: "/admin/profile" })}>
                  <UserCircle className="mr-2 h-4 w-4" /> My profile
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleSignOut}
                  className="text-destructive focus:text-destructive"
                >
                  <LogOut className="mr-2 h-4 w-4" /> Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 md:px-6 md:py-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>

        <footer className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground md:px-6">
          Compassion Connect · Reporting &amp; Counseling Management System
        </footer>
      </div>
    </div>
  );
}
