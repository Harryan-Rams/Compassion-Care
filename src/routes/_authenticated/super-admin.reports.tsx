import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { ReportsExplorer } from "@/components/super-admin/ReportsExplorer";

export const Route = createFileRoute("/_authenticated/super-admin/reports")({
  head: () => ({ meta: [{ title: "Reports & Cases — Super Admin" }] }),
  component: () => (
    <ReportsExplorer
      icon={FileText}
      title="Reports & Cases"
      description="Every confidential report submitted across all Compassion projects."
    />
  ),
});
