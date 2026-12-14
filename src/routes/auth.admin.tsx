import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { Shield, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/auth/admin")({
  head: () => ({ meta: [{ title: "Project Admin Sign In — Compassion Care" }] }),
  component: AdminAuthPage,
});

const schema = z.object({
  project_code: z.string().trim().min(2).max(20)
    .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers, or dashes only")
    .transform((v) => v.toUpperCase()),
  email: z.string().trim().email("Enter a valid email").max(255),
  password: z.string().min(6, "Password is too short").max(200),
});

function AdminAuthPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ project_code: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);

    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email, password: parsed.data.password,
    });
    if (error || !data.user) {
      setBusy(false);
      return toast.error(error?.message ?? "Sign in failed");
    }

    // Verify role + project code
    const [{ data: roleRows }, { data: profile }, { data: project }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", data.user.id),
      supabase.from("profiles").select("project_id").eq("id", data.user.id).maybeSingle(),
      supabase.from("projects").select("id").eq("project_code", parsed.data.project_code).is("deleted_at", null).maybeSingle(),
    ]);
    const roles = (roleRows ?? []).map((r) => r.role);
    const isAdmin = roles.includes("project_admin");
    const projectMatches = project?.id && profile?.project_id === project.id;

    setBusy(false);
    if (!isAdmin || !projectMatches) {
      await supabase.auth.signOut();
      return toast.error("Access denied — this account is not a Project Admin for that project.");
    }
    toast.success("Welcome, Admin");
    navigate({ to: "/admin/dashboard" });
  };

  return (
    <div className="min-h-screen grid md:grid-cols-2 bg-background">
      <div className="hidden md:block relative bg-sky-900">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(56,189,248,0.25),transparent_60%)]" />
        <div className="relative z-10 h-full flex flex-col justify-between p-12 text-white">
          <Link to="/" className="inline-flex items-center gap-2 font-display font-semibold text-lg">
            <span className="grid place-items-center h-9 w-9 rounded-xl bg-white/15 backdrop-blur">
              <Shield className="h-4 w-4" />
            </span>
            Compassion Care
          </Link>
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-medium backdrop-blur">
              <ShieldCheck className="h-3.5 w-3.5" /> Project Admin
            </span>
            <h2 className="mt-4 text-3xl font-display font-semibold leading-tight">
              Care for your project's people.
            </h2>
            <p className="mt-4 text-white/75 max-w-md">
              Admin-only sign in. Accounts are scoped to a single Compassion project.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 md:p-12">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5">
          <div>
            <h1 className="text-2xl font-display font-semibold">Project Admin sign in</h1>
            <p className="text-sm text-muted-foreground mt-1">Admins only. No account creation here.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="apc">Project number</Label>
            <Input id="apc" placeholder="e.g. KE0258" value={form.project_code}
                   onChange={(e) => setForm({ ...form, project_code: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ae">Email</Label>
            <Input id="ae" type="email" autoComplete="email" value={form.email}
                   onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ap">Password</Label>
            <PasswordInput id="ap" autoComplete="current-password" value={form.password}
                   onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </div>

          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in as Admin"}
          </Button>

          <p className="text-xs text-muted-foreground text-center">
            Not an admin? <Link to="/auth/user" className="text-accent font-medium hover:underline">User sign in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
