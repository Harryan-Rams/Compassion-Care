import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/admin/")({
  // `/admin` itself has no screen — send administrators to the overview.
  beforeLoad: () => {
    throw redirect({ to: "/admin/dashboard" });
  },
});
