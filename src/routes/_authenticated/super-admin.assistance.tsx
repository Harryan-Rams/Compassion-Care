import { createFileRoute } from "@tanstack/react-router";
import { LifeBuoy } from "lucide-react";
import { ReportsExplorer } from "@/components/super-admin/ReportsExplorer";

export const Route = createFileRoute("/_authenticated/super-admin/assistance")({
  head: () => ({ meta: [{ title: "Assistance Requests — Super Admin" }] }),
  component: () => (
    <ReportsExplorer
      icon={LifeBuoy}
      title="Assistance Requests"
      description="Requests for practical, family or welfare support."
      preset={{ categories: ["family", "other"] }}
      note="Assistance requests are derived from the confidential reports register (Family and Other categories). No separate assistance table exists yet."
    />
  ),
});
