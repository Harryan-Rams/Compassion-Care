import { Link, useNavigate } from "@tanstack/react-router";
import { Shield, LogOut, ShieldCheck, Users, FileText } from "lucide-react";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  const { user, signOut, roles } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);
  const isSuper = role === "super_admin";
  const isAdmin = role === "project_admin" || isSuper;

  return (
    <header className="border-b border-border/60 bg-background/80 backdrop-blur sticky top-0 z-40">
      <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-display font-semibold text-lg text-foreground">
          <span className="grid place-items-center h-9 w-9 rounded-xl bg-primary text-primary-foreground">
            <Shield className="h-4 w-4" />
          </span>
          Compassion Care
        </Link>
        <nav className="flex items-center gap-1">
          {user ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => navigate({ to: isSuper ? "/super-admin/dashboard" : isAdmin ? "/admin/dashboard" : "/user/dashboard" })}>
                Dashboard
              </Button>
              <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/reports" })}>
                <FileText className="h-4 w-4 mr-1.5" /> Reports
              </Button>
              {isAdmin && (
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/users" })}>
                  <Users className="h-4 w-4 mr-1.5" /> Users
                </Button>
              )}
              {isSuper && (
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/super-admin/projects" })}>
                  <ShieldCheck className="h-4 w-4 mr-1.5" /> Projects
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="ml-2"
                onClick={async () => {
                  await signOut();
                  navigate({ to: "/" });
                }}
              >
                <LogOut className="h-4 w-4 mr-1.5" /> Sign out
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/auth/user" })}>
                User
              </Button>
              <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/auth/admin" })}>
                Admin
              </Button>
              <Button size="sm" onClick={() => navigate({ to: "/auth/super-admin" })}>
                Super Admin
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
