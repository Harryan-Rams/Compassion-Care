import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { Shield, Crown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/auth/super-admin")({
  head: () => ({ meta: [{ title: "Super Admin Sign In — Compassion Care" }] }),
  component: SuperAdminAuthPage,
});

const schema = z.object({
  email: z.string().trim().email("Enter a valid email").max(255),
  password: z.string().min(6, "Password is too short").max(200),
});

function SuperAdminAuthPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);

    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error || !data.user) {
      setBusy(false);
      return toast.error(error?.message ?? "Sign in failed");
    }
    const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
    const isSuper = (roleRows ?? []).some((r) => r.role === "super_admin");
    setBusy(false);
    if (!isSuper) {
      await supabase.auth.signOut();
      return toast.error("Access denied — this account is not a Super Admin.");
    }
    toast.success("Welcome, Super Admin");
    navigate({ to: "/super-admin/dashboard" });
  };

  return (
    <div className="min-h-screen grid md:grid-cols-2 bg-background">
      <div className="hidden md:block relative" style={{ background: "linear-gradient(135deg, #0a0a0f 0%, #1a1530 55%, #2a1f4a 100%)" }}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(251,191,36,0.2),transparent_55%)]" />
        <div className="relative z-10 h-full flex flex-col justify-between p-12 text-white">
          <Link to="/" className="inline-flex items-center gap-2 font-display font-semibold text-lg">
            <span className="grid place-items-center h-9 w-9 rounded-xl bg-amber-400/20 border border-amber-400/40 backdrop-blur">
              <Shield className="h-4 w-4 text-amber-200" />
            </span>
            Compassion Care
          </Link>
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-1 text-xs font-medium text-amber-200 backdrop-blur">
              <Crown className="h-3.5 w-3.5" /> Super Admin
            </span>
            <h2 className="mt-4 text-3xl font-display font-semibold leading-tight">
              Platform control center.
            </h2>
            <p className="mt-4 text-white/70 max-w-md">
              Full oversight across all Compassion projects. Access is restricted to authorized platform administrators.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 md:p-12">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5">
          <div>
            <h1 className="text-2xl font-display font-semibold">Super Admin sign in</h1>
            <p className="text-sm text-muted-foreground mt-1">Restricted access.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="se">Email</Label>
            <Input id="se" type="email" autoComplete="email" value={email}
                   onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sp">Password</Label>
            <PasswordInput id="sp" autoComplete="current-password" value={password}
                   onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in as Super Admin"}
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            Wrong page? <Link to="/auth/user" className="text-accent font-medium hover:underline">User</Link>
            {" · "}<Link to="/auth/admin" className="text-accent font-medium hover:underline">Project Admin</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
