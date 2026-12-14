import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/reports/")({
  head: () => ({ meta: [{ title: "Reports — Compassion Care" }] }),
  component: ReportsPage,
});

interface Report {
  id: string;
  subject: string;
  body: string;
  category: string;
  status: string;
  is_anonymous: boolean;
  user_id: string;
  created_at: string;
  counselor_response: string | null;
}

function ReportsPage() {
  const { roles, profile } = useAuth();
  const role = primaryRole(roles);
  const isAdmin = role === "project_admin" || role === "super_admin";
  const [reports, setReports] = useState<Report[]>([]);
  const [profilesById, setProfilesById] = useState<Map<string, { full_name: string | null; user_number: string | null }>>(new Map());
  const [busy, setBusy] = useState(true);

  const load = async () => {
    setBusy(true);
    // RLS handles scoping
    const { data } = await supabase
      .from("reports")
      .select("id, subject, body, category, status, is_anonymous, user_id, created_at, counselor_response")
      .order("created_at", { ascending: false });
    setReports(data ?? []);
    if (isAdmin && data?.length) {
      const userIds = [...new Set(data.filter((r) => !r.is_anonymous).map((r) => r.user_id))];
      if (userIds.length) {
        const { data: profs } = await supabase
          .from("profiles").select("id, full_name, user_number").in("id", userIds);
        setProfilesById(new Map((profs ?? []).map((p) => [p.id, p])));
      }
    }
    setBusy(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [isAdmin]);

  const updateStatus = async (id: string, status: "new" | "in_review" | "responded" | "closed", response?: string) => {
    const patch: {
      status: "new" | "in_review" | "responded" | "closed";
      counselor_response?: string;
      responded_at?: string;
    } = { status };
    if (response !== undefined) {
      patch.counselor_response = response;
      patch.responded_at = new Date().toISOString();
    }
    const { error } = await supabase.from("reports").update(patch).eq("id", id);
    if (error) return alert(error.message);
    load();
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-accent/10 text-accent grid place-items-center">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-display font-semibold">
              {isAdmin ? "Incoming reports" : "My reports"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isAdmin
                ? `Reports from beneficiaries in your project${profile?.project_id ? "" : ""}.`
                : "Your private reports and counselor responses."}
            </p>
          </div>
        </div>
        {!isAdmin && (
          <Button asChild size="sm">
            <Link to="/reports/new" search={{ urgent: false }}><Plus className="h-4 w-4 mr-1.5" /> New report</Link>
          </Button>
        )}
      </div>

      <div className="mt-8 space-y-4">
        {busy && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!busy && reports.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center text-muted-foreground">
            No reports yet.
          </div>
        )}
        {reports.map((r) => {
          const author = profilesById.get(r.user_id);
          return (
            <article key={r.id} className="rounded-2xl border border-border/60 bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{r.subject}</h3>
                    <Badge variant="outline" className="capitalize">{r.category}</Badge>
                    <Badge className="capitalize">{r.status.replace("_", " ")}</Badge>
                    {r.is_anonymous && <Badge variant="secondary">Anonymous</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {new Date(r.created_at).toLocaleString()}
                    {isAdmin && !r.is_anonymous && author && (
                      <> · <span className="font-medium text-foreground">{author.full_name}</span> ({author.user_number})</>
                    )}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm whitespace-pre-wrap leading-relaxed">{r.body}</p>

              {r.counselor_response && (
                <div className="mt-4 rounded-xl bg-muted/50 p-4 border-l-2 border-accent">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">Counselor response</p>
                  <p className="text-sm whitespace-pre-wrap">{r.counselor_response}</p>
                </div>
              )}

              {isAdmin && (
                <AdminControls report={r} onUpdate={updateStatus} />
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function AdminControls({
  report, onUpdate,
}: { report: Report; onUpdate: (id: string, status: "new" | "in_review" | "responded" | "closed", response?: string) => void }) {
  const [response, setResponse] = useState(report.counselor_response ?? "");
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => onUpdate(report.id, "in_review")}>
        Mark in review
      </Button>
      <Button size="sm" variant="outline" onClick={() => onUpdate(report.id, "closed")}>
        Close
      </Button>
      <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)}>
        {open ? "Cancel" : "Respond"}
      </Button>
      {open && (
        <div className="w-full mt-2 space-y-2">
          <textarea
            className="w-full rounded-md border border-input bg-background p-3 text-sm"
            rows={3} value={response} onChange={(e) => setResponse(e.target.value)}
            placeholder="Write a compassionate response…"
          />
          <Button size="sm" onClick={() => { onUpdate(report.id, "responded", response); setOpen(false); }}>
            Send response
          </Button>
        </div>
      )}
    </div>
  );
}
