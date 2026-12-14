import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { ProjectAdminShell } from "@/components/project-admin/ProjectAdminShell";

export const Route = createFileRoute("/_authenticated/admin")({
  component: ProjectAdminLayout,
});

/**
 * Layout for the Project Administrator area (spec §6).
 *
 * Access is gated here in the UI *and* by Row Level Security in the database:
 * every query an administrator runs is automatically restricted to their own
 * project, so even a crafted request cannot read another project's data.
 */
function ProjectAdminLayout() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  useEffect(() => {
    if (loading) return;
    if (role === "super_admin") navigate({ to: "/super-admin/dashboard", replace: true });
    else if (role === "beneficiary") navigate({ to: "/user/dashboard", replace: true });
  }, [loading, role, navigate]);

  if (loading || role !== "project_admin") {
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground">Loading…</div>
    );
  }

  return (
    <ProjectAdminShell>
      <Outlet />
    </ProjectAdminShell>
  );
}
