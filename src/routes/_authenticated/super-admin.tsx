import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { SuperAdminShell } from "@/components/super-admin/SuperAdminShell";

export const Route = createFileRoute("/_authenticated/super-admin")({
  component: SuperAdminLayout,
});

function SuperAdminLayout() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);

  useEffect(() => {
    if (loading) return;
    if (role === "project_admin") navigate({ to: "/admin/dashboard", replace: true });
    else if (role === "beneficiary") navigate({ to: "/user/dashboard", replace: true });
  }, [loading, role, navigate]);

  if (loading || role !== "super_admin") {
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground">Loading…</div>
    );
  }

  return (
    <SuperAdminShell>
      <Outlet />
    </SuperAdminShell>
  );
}
