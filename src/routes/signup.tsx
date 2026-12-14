import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Building2, CheckCircle2, Copy, Info, Loader2, Shield,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create account — Compassion Care" },
      { name: "description", content: "Register as a beneficiary within your Compassion project." },
    ],
  }),
  component: SignupPage,
});

interface ProjectOption {
  id: string;
  project_code: string;
  project_name: string;
}

interface RegistrationResult {
  userNumber: string;
  projectName: string;
  projectCode: string;
  emailSent: boolean;
}

async function readFnError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === "object" && "error" in data && (data as { error?: unknown }).error) {
    return String((data as { error: unknown }).error);
  }
  const ctx = (error as { context?: { json?: () => Promise<unknown> } })?.context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const body = (await ctx.json()) as { error?: unknown };
      if (body?.error) return String(body.error);
    } catch {
      /* ignore */
    }
  }
  return (error as { message?: string })?.message ?? "The request could not be completed.";
}

function SignupPage() {
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RegistrationResult | null>(null);

  const [form, setForm] = useState({
    project_id: "",
    full_name: "",
    email: "",
    password: "",
    confirm_password: "",
  });

  useEffect(() => {
    (async () => {
      setProjectsLoading(true);
      // Only active projects are offered for registration.
      const { data } = await supabase
        .from("projects")
        .select("id, project_code, project_name")
        .eq("status", "active")
        .order("project_code", { ascending: true });
      setProjects((data ?? []) as ProjectOption[]);
      setProjectsLoading(false);
    })();
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.project_id) return toast.error("Please select your Compassion project.");
    if (form.full_name.trim().length < 2) return toast.error("Please enter your full name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) {
      return toast.error("Please enter a valid email address.");
    }
    if (form.password.length < 8) return toast.error("Use a password of at least 8 characters.");
    if (form.password !== form.confirm_password) return toast.error("The passwords do not match.");

    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke("register-beneficiary", {
      body: {
        projectId: form.project_id,
        fullName: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        redirectTo: `${window.location.origin}/login`,
      },
    });
    setSubmitting(false);

    if (error || (data as { error?: string } | null)?.error) {
      return toast.error(await readFnError(error, data));
    }
    const ok = data as RegistrationResult & { ok: boolean };
    setResult({
      userNumber: ok.userNumber,
      projectName: ok.projectName,
      projectCode: ok.projectCode,
      emailSent: ok.emailSent,
    });
  };

  const copyNumber = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.userNumber);
      toast.success("User Number copied");
    } catch {
      toast.error("Could not copy — please write it down.");
    }
  };

  return (
    <div className="min-h-screen grid md:grid-cols-2 bg-background">
      <div className="hidden md:block relative" style={{ background: "var(--bg-gradient-hero)" }}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.12),transparent_60%)]" />
        <div className="relative z-10 h-full flex flex-col justify-between p-12 text-primary-foreground">
          <Link to="/" className="inline-flex items-center gap-2 font-display font-semibold text-lg">
            <span className="grid place-items-center h-9 w-9 rounded-xl bg-white/15 backdrop-blur">
              <Shield className="h-4 w-4" />
            </span>
            Compassion Care
          </Link>
          <div>
            <h2 className="text-3xl font-display font-semibold leading-tight">
              Join your project's safe support space.
            </h2>
            <p className="mt-4 text-white/75 max-w-md">
              Your information stays within your Compassion project. Counselors from other projects
              cannot see your data.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 md:p-12">
        {result ? (
          <div className="w-full max-w-sm space-y-5">
            <div className="flex flex-col items-center text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h1 className="mt-4 text-2xl font-display font-semibold">Registration successful</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Your account has been created within your project.
              </p>
            </div>

            <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="text-muted-foreground">Project</span>
                <span className="text-right font-medium">
                  {result.projectCode} — {result.projectName}
                </span>
              </div>
              <div className="rounded-xl border border-accent/30 bg-accent/5 p-4 text-center">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Your User Number
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold tracking-wide text-foreground">
                  {result.userNumber}
                </p>
                <Button variant="outline" size="sm" className="mt-3" onClick={copyNumber}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy number
                </Button>
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Please keep this User Number safe — it identifies you to your project. Your password is
                  never shown and only you know it.
                </p>
              </div>
              {result.emailSent && (
                <p className="text-xs text-muted-foreground">
                  We've emailed you a verification link. Confirm it, then sign in with your email and password.
                </p>
              )}
            </div>

            <Link to="/login" className="block">
              <Button className="w-full">Continue to sign in</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5">
            <div>
              <h1 className="text-2xl font-display font-semibold">Create your account</h1>
              <p className="text-sm text-muted-foreground mt-1">It only takes a moment.</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project">Compassion project</Label>
              <Select
                value={form.project_id}
                onValueChange={(v) => setForm({ ...form, project_id: v })}
                disabled={projectsLoading || projects.length === 0}
              >
                <SelectTrigger id="project">
                  <SelectValue
                    placeholder={projectsLoading ? "Loading projects…" : "Select your project"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.project_code} — {p.project_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!projectsLoading && projects.length === 0 && (
                <p className="flex items-center gap-1.5 text-xs text-amber-700">
                  <Building2 className="h-3.5 w-3.5" />
                  No active projects are accepting registrations right now.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="full_name">Full name</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <PasswordInput
                id="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm_password">Confirm password</Label>
              <PasswordInput
                id="confirm_password"
                autoComplete="new-password"
                value={form.confirm_password}
                onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                required
              />
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>Your User Number is generated automatically and assigned to your project. You don't choose it.</p>
            </div>

            <Button type="submit" className="w-full" disabled={submitting || projects.length === 0}>
              {submitting ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Creating account…
                </>
              ) : (
                "Create account"
              )}
            </Button>

            <p className="text-sm text-muted-foreground text-center">
              Already have an account?{" "}
              <Link to="/login" className="text-accent font-medium hover:underline">Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
