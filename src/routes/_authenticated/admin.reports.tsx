import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { ReportsExplorer } from "@/components/super-admin/ReportsExplorer";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  head: () => ({ meta: [{ title: "Reports & Submissions — Project Admin" }] }),
  component: () => (
    <ReportsExplorer
      icon={FileText}
      title="Reports & Submissions"
      description="Every confidential report submitted by beneficiaries in your project."
      note="Only reports belonging to your project are shown. This is enforced by database Row Level Security, not just by this screen."
    />
  ),
});
