import { createFileRoute } from "@tanstack/react-router";
import { MessageCircleHeart } from "lucide-react";
import { ReportsExplorer } from "@/components/super-admin/ReportsExplorer";

export const Route = createFileRoute("/_authenticated/super-admin/counseling")({
  head: () => ({ meta: [{ title: "Counseling Management — Super Admin" }] }),
  component: () => (
    <ReportsExplorer
      icon={MessageCircleHeart}
      title="Counseling Management"
      description="Cases that are in, or awaiting, a counseling response."
      preset={{ statuses: ["in_counseling", "responded", "escalated"] }}
      note="Counseling cases are derived from the confidential reports register (status: in counseling, responded or escalated). No separate counseling table exists yet."
    />
  ),
});
