import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Heart, FileText, MessageCircleHeart, Sparkles, LifeBuoy,
  ShieldCheck, Clock, CheckCircle2,
} from "lucide-react";
import { useAuth, primaryRole } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/user/dashboard")({
  head: () => ({ meta: [{ title: "Your Dashboard — Compassion Care" }] }),
  component: UserDashboardPage,
});

interface MyReport {
  id: string; subject: string; category: string; status: string;
  created_at: string; counselor_response: string | null;
}

function UserDashboardPage() {
  const { profile, roles, user, loading } = useAuth();
  const navigate = useNavigate();
  const role = primaryRole(roles);
  const [reports, setReports] = useState<MyReport[]>([]);
  const [projectCode, setProjectCode] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (role === "super_admin") navigate({ to: "/super-admin/dashboard", replace: true });
    else if (role === "project_admin") navigate({ to: "/admin/dashboard", replace: true });
  }, [loading, role, navigate]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from("reports")
        .select("id, subject, category, status, created_at, counselor_response")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5);
      setReports(data ?? []);
      if (profile?.project_id) {
        const { data: p } = await supabase
          .from("projects").select("project_code").eq("id", profile.project_id).maybeSingle();
        if (p) setProjectCode(p.project_code);
      }
    })();
  }, [user, profile?.project_id]);

  if (loading || role !== "beneficiary") {
    return <div className="min-h-[60vh] grid place-items-center text-slate-500">Loading…</div>;
  }

  const firstName = profile?.full_name?.split(" ")[0] ?? "friend";
  const pending = reports.filter((r) => r.status === "new" || r.status === "in_review").length;
  const responded = reports.filter((r) => r.counselor_response).length;

  return (
    <div className="bg-gradient-to-b from-sky-50/70 to-white min-h-[calc(100vh-4rem)]">
      <div className="mx-auto max-w-4xl px-5 py-8 md:py-10 space-y-8">
        {/* Welcome */}
        <div className="rounded-3xl bg-white border border-sky-100 p-6 md:p-8 shadow-sm">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
            <ShieldCheck className="h-3.5 w-3.5" /> You are safe here
          </span>
          <h1 className="mt-3 text-2xl md:text-3xl font-display font-semibold text-slate-800">
            Welcome back, {firstName}.
          </h1>
          <p className="mt-2 text-slate-600 max-w-lg">
            This is your private space. Share what you're going through — we are here to listen and support you.
          </p>
          {projectCode && (
            <p className="mt-3 text-xs text-slate-500">
              Project <span className="font-mono font-medium text-slate-700">{projectCode}</span>
              {profile?.user_number ? ` · #${profile.user_number}` : ""}
            </p>
          )}
        </div>

        {/* Quick actions */}
        <section>
          <h2 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-3">How can we support you today?</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
            <ActionCard
              to="/reports/new"
              icon={FileText} title="Report a challenge"
              body="Share a family, school, abuse or emotional concern."
              tone="sky"
            />
            <ActionCard
              to="/reports/new"
              icon={MessageCircleHeart} title="Request counseling"
              body="Talk to a counselor who cares about you."
              tone="green"
            />
            <ActionCard
              to="/reports/new"
              icon={Sparkles} title="Prayer request"
              body="Ask for prayer or spiritual support."
              tone="lavender"
            />
            <ActionCard
              to="/reports/new"
              search={{ urgent: true }}
              icon={LifeBuoy} title="Emergency help"
              body="If you are in danger or need help right now."
              tone="alert"
            />
          </div>
        </section>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3">
          <Stat icon={FileText} label="My reports" value={reports.length} />
          <Stat icon={Clock} label="Awaiting" value={pending} />
          <Stat icon={CheckCircle2} label="Responses" value={responded} />
        </div>

        {/* Recent reports */}
        <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">My reports</h2>
            <Link to="/reports" className="text-xs font-medium text-sky-700 hover:underline">See all</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {reports.length === 0 && (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                You haven't submitted any reports yet. When you do, you'll see counselor responses here.
              </div>
            )}
            {reports.map((r) => (
              <Link key={r.id} to="/reports" className="block px-5 py-4 hover:bg-sky-50/40 transition">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{r.subject}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span className="capitalize">{r.category}</span> · {new Date(r.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusChip status={r.status} />
                </div>
                {r.counselor_response && (
                  <p className="mt-2 text-xs text-emerald-700 bg-emerald-50 rounded-md px-2 py-1 inline-block">
                    💬 You have a response
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>

        <footer className="text-center text-xs text-slate-500 py-4 flex items-center justify-center gap-1.5">
          <Heart className="h-3.5 w-3.5 text-rose-400" />
          Your information is confidential. You are not alone.
        </footer>
      </div>
    </div>
  );
}

function ActionCard({
  to, search, icon: Icon, title, body, tone,
}: { to: string; search?: Record<string, unknown>; icon: typeof Heart; title: string; body: string; tone: "sky" | "green" | "lavender" | "alert" }) {
  const tones = {
    sky: "bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-900",
    green: "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900",
    lavender: "bg-violet-50 hover:bg-violet-100 border-violet-200 text-violet-900",
    alert: "bg-orange-50 hover:bg-orange-100 border-orange-300 text-orange-900 ring-1 ring-orange-200",
  } as const;
  const iconBg = {
    sky: "bg-white text-sky-700",
    green: "bg-white text-emerald-700",
    lavender: "bg-white text-violet-700",
    alert: "bg-white text-orange-700",
  } as const;
  return (
    <Link
      to={to}
      search={search as never}
      className={`rounded-2xl border p-5 flex items-start gap-4 transition shadow-sm ${tones[tone]}`}
    >
      <div className={`h-12 w-12 rounded-xl grid place-items-center flex-shrink-0 ${iconBg[tone]}`}>
        <Icon className="h-6 w-6" />
      </div>
      <div className="min-w-0">
        <h3 className="font-semibold text-base">{title}</h3>
        <p className="text-sm opacity-80 mt-0.5">{body}</p>
      </div>
    </Link>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Heart; label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-4 text-center">
      <Icon className="h-4 w-4 mx-auto text-slate-400" />
      <div className="mt-1 text-2xl font-display font-semibold text-slate-800">{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    new: "bg-sky-100 text-sky-800",
    in_review: "bg-amber-100 text-amber-800",
    in_counseling: "bg-violet-100 text-violet-800",
    responded: "bg-emerald-100 text-emerald-800",
    resolved: "bg-emerald-100 text-emerald-800",
    escalated: "bg-orange-100 text-orange-800",
    closed: "bg-slate-200 text-slate-700",
  };
  return (
    <span className={`text-xs font-medium px-2 py-1 rounded-full capitalize whitespace-nowrap ${map[status] ?? "bg-slate-100 text-slate-700"}`}>
      {status.replace("_", " ")}
    </span>
  );
}
