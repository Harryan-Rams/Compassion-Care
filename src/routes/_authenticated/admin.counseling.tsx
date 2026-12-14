import { createFileRoute } from "@tanstack/react-router";
import { MessageCircleHeart } from "lucide-react";
import { ReportsExplorer } from "@/components/super-admin/ReportsExplorer";

export const Route = createFileRoute("/_authenticated/admin/counseling")({
  head: () => ({ meta: [{ title: "Counseling Management — Project Admin" }] }),
  component: () => (
    <ReportsExplorer
      icon={MessageCircleHeart}
      title="Counseling Management"
      description="Cases in your project that are in, or awaiting, a counseling response."
      preset={{ statuses: ["in_counseling", "responded", "escalated"] }}
      note="Counseling cases are derived from the confidential reports register (status: in counseling, responded or escalated). Only your project's cases are visible."
    />
  ),
});
