import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { Shield, Heart } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";

export const Route = createFileRoute("/auth/user")({
  head: () => ({ meta: [{ title: "User Sign In — Compassion Care" }] }),
  component: UserAuthPage,
});

// Beneficiaries sign in with Project Number + User Number + Password.
// We synthesise a stable, unique email from those values so Supabase Auth
// (which requires email) stays a hidden implementation detail.
const projectCode = z
  .string()
  .trim()
  .min(2, "Enter your project number")
  .max(20)
  .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers, or dashes only")
  .transform((v) => v.toUpperCase());

const userNumber = z
  .string()
  .trim()
  .min(2, "Enter your user number")
  .max(40)
  .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers, or dashes only")
  .transform((v) => v.toUpperCase());

const loginSchema = z.object({
  project_code: projectCode,
  user_number: userNumber,
  password: z.string().min(6, "Password is too short").max(200),
});

const signupSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(120),
  project_code: projectCode,
  user_number: userNumber,
  password: z.string().min(8, "Use at least 8 characters").max(200),
});

const syntheticEmail = (projectCode: string, userNumber: string) =>
  `${userNumber.toLowerCase()}.${projectCode.toLowerCase()}@users.compassion.local`;

// Edge Functions report failures as { error } in the body; surface that first.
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

function UserAuthPage() {
  const navigate = useNavigate();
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
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-medium backdrop-blur">
              <Heart className="h-3.5 w-3.5" /> User access
            </span>
            <h2 className="mt-4 text-3xl font-display font-semibold leading-tight">
              A safe space, just for you.
            </h2>
            <p className="mt-4 text-white/75 max-w-md">
              Sign in with your project number and user number — no email required.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-sm">
          <Tabs defaultValue="login">
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="login">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Create account</TabsTrigger>
            </TabsList>
            <TabsContent value="login">
              <LoginForm navigate={navigate} />
            </TabsContent>
            <TabsContent value="signup">
              <SignupForm navigate={navigate} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

function LoginForm({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  const [form, setForm] = useState({ project_code: "", user_number: "", password: "" });
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = loginSchema.safeParse(form);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);

    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: syntheticEmail(parsed.data.project_code, parsed.data.user_number),
      password: parsed.data.password,
    });
    if (error || !data.user) {
      setBusy(false);
      return toast.error("Invalid project number, user number, or password.");
    }
    const { data: roleRows } = await supabase
      .from("user_roles").select("role").eq("user_id", data.user.id);
    const roles = (roleRows ?? []).map((r) => r.role);
    setBusy(false);
    if (roles.includes("super_admin") || roles.includes("project_admin")) {
      await supabase.auth.signOut();
      return toast.error("This sign-in is for beneficiaries only. Use the Admin or Super Admin page.");
    }
    toast.success("Welcome back");
    navigate({ to: "/user/dashboard" });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <h1 className="text-2xl font-display font-semibold">Welcome back</h1>
        <p className="text-sm text-muted-foreground mt-1">Sign in to your account.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="lpc">Project number</Label>
        <Input id="lpc" placeholder="e.g. KE0258" value={form.project_code}
               onChange={(e) => setForm({ ...form, project_code: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="lun">User number</Label>
        <Input id="lun" placeholder="e.g. KE0258-0142" value={form.user_number}
               onChange={(e) => setForm({ ...form, user_number: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="lp">Password</Label>
        <PasswordInput id="lp" autoComplete="current-password" value={form.password}
               onChange={(e) => setForm({ ...form, password: e.target.value })} required />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

function SignupForm({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  const [form, setForm] = useState({
    full_name: "", project_code: "", user_number: "", password: "",
  });
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = signupSchema.safeParse(form);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);

    setBusy(true);
    // The account is created server-side: the synthetic beneficiary address
    // cannot receive mail, so Auth must never be asked to send a confirmation
    // email for it (that is what produced "Email address … is invalid").
    const { data, error } = await supabase.functions.invoke("create-beneficiary-account", {
      body: {
        projectCode: parsed.data.project_code,
        userNumber: parsed.data.user_number,
        fullName: parsed.data.full_name,
        password: parsed.data.password,
      },
    });
    if (error || (data as { error?: string } | null)?.error) {
      setBusy(false);
      return toast.error(await readFnError(error, data));
    }

    // Auto sign-in after the account is created.
    const email = syntheticEmail(parsed.data.project_code, parsed.data.user_number);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    });
    setBusy(false);
    if (signInError) {
      toast.success("Account created. Please sign in.");
      return;
    }
    toast.success("Welcome to Compassion Care");
    navigate({ to: "/user/dashboard" });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <h1 className="text-2xl font-display font-semibold">Create your account</h1>
        <p className="text-sm text-muted-foreground mt-1">For beneficiaries, guardians and youth.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="sfn">Full name</Label>
        <Input id="sfn" value={form.full_name}
               onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="spc">Project number</Label>
        <Input id="spc" placeholder="e.g. KE0258" value={form.project_code}
               onChange={(e) => setForm({ ...form, project_code: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="sun">User number</Label>
        <Input id="sun" placeholder="e.g. KE0258-0142" value={form.user_number}
               onChange={(e) => setForm({ ...form, user_number: e.target.value })} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="sp">Password</Label>
        <PasswordInput id="sp" autoComplete="new-password" value={form.password}
               onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <p className="text-xs text-muted-foreground">At least 8 characters.</p>
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
