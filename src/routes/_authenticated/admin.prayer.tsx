import { createFileRoute } from "@tanstack/react-router";
import { HeartHandshake } from "lucide-react";
import { ReportsExplorer } from "@/components/super-admin/ReportsExplorer";

export const Route = createFileRoute("/_authenticated/admin/prayer")({
  head: () => ({ meta: [{ title: "Prayer Requests — Project Admin" }] }),
  component: () => (
    <ReportsExplorer
      icon={HeartHandshake}
      title="Prayer Requests"
      description="Spiritual and prayer-related requests from beneficiaries in your project."
      preset={{ categories: ["spiritual"] }}
      note="Prayer requests are captured through the confidential reports register with the “Spiritual / Prayer” category."
    />
  ),
});
