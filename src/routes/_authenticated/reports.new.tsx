import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { FileText, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/reports/new")({
  head: () => ({ meta: [{ title: "Submit a report — Compassion Care" }] }),
  validateSearch: (s: Record<string, unknown>) => ({ urgent: s.urgent === "1" || s.urgent === 1 || s.urgent === true }),
  component: NewReportPage,
});

const schema = z.object({
  subject: z.string().trim().min(3, "Add a short subject").max(160),
  body: z.string().trim().min(10, "Describe what's happening (10+ chars)").max(5000),
  category: z.enum(["abuse", "family", "school", "emotional", "spiritual", "other"]),
  urgency: z.enum(["low", "medium", "high", "critical"]),
});

function NewReportPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const { urgent } = useSearch({ from: "/_authenticated/reports/new" });
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    subject: "",
    body: "",
    category: "other" as "abuse" | "family" | "school" | "emotional" | "spiritual" | "other",
    urgency: (urgent ? "critical" : "low") as "low" | "medium" | "high" | "critical",
    is_anonymous: false,
  });

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile?.project_id) {
      toast.error("Your account isn't linked to a project yet.");
      return;
    }
    const parsed = schema.safeParse(form);
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    setSubmitting(true);
    const { error } = await supabase.from("reports").insert({
      user_id: user.id,
      project_id: profile.project_id,
      subject: parsed.data.subject,
      body: parsed.data.body,
      category: parsed.data.category,
      urgency: parsed.data.urgency,
      is_anonymous: form.is_anonymous,
    });
    setSubmitting(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Report submitted. A counselor will respond soon.");
    navigate({ to: "/reports" });
  };

  return (
    <div className="bg-sky-50/40 min-h-[calc(100vh-4rem)]">
      <div className="mx-auto max-w-2xl px-5 py-8 md:py-10">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-sky-100 text-sky-700 grid place-items-center">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-display font-semibold text-slate-800">Submit a report</h1>
            <p className="text-sm text-slate-500">
              Confidential. Only counselors in your project can read this.
            </p>
          </div>
        </div>

        {urgent && (
          <div className="mt-6 rounded-xl bg-orange-50 border border-orange-200 p-4 flex gap-3 items-start">
            <AlertTriangle className="h-5 w-5 text-orange-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-orange-900">
              <p className="font-semibold">If you are in immediate danger, please reach a trusted adult or local emergency services.</p>
              <p className="mt-1 text-orange-800">This report will be marked critical and prioritized by our counselors.</p>
            </div>
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v as typeof form.category })}>
                <SelectTrigger id="category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="family">Family</SelectItem>
                  <SelectItem value="school">School</SelectItem>
                  <SelectItem value="abuse">Abuse</SelectItem>
                  <SelectItem value="emotional">Emotional distress</SelectItem>
                  <SelectItem value="spiritual">Spiritual / Prayer</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="urgency">Urgency</Label>
              <Select value={form.urgency} onValueChange={(v) => setForm({ ...form, urgency: v as typeof form.urgency })}>
                <SelectTrigger id="urgency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low — I can wait</SelectItem>
                  <SelectItem value="medium">Medium — soon please</SelectItem>
                  <SelectItem value="high">High — I need help today</SelectItem>
                  <SelectItem value="critical">Critical — emergency</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="subject">Subject</Label>
            <Input id="subject" placeholder="A few words about what's happening"
              value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
          </div>

          <div className="space-y-2">
            <Label htmlFor="body">What would you like to share?</Label>
            <Textarea id="body" rows={8} placeholder="Take your time. Share as much as you want."
              value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4 bg-slate-50/50">
            <div>
              <div className="font-medium text-sm">Submit anonymously</div>
              <div className="text-xs text-slate-500">Your name will be hidden from counselors.</div>
            </div>
            <Switch checked={form.is_anonymous}
                    onCheckedChange={(v) => setForm({ ...form, is_anonymous: v })} />
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Submitting…" : "Submit report"}
          </Button>
          <p className="text-xs text-center text-slate-500">
            Your information is confidential. You are not alone.
          </p>
        </form>
      </div>
    </div>
  );
}
