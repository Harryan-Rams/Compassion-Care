import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  BadgeCheck, Building2, Info, KeyRound, Mail, Save, ShieldCheck, UserCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/super-admin/PageHeader";
import { RoleBadge } from "@/components/super-admin/badges";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { initials } from "@/lib/reporting";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/admin/profile")({
  head: () => ({ meta: [{ title: "My Profile — Project Admin" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user, profile, refresh } = useAuth();

  const [fullName, setFullName] = useState("");
  const [project, setProject] = useState<{ project_code: string; project_name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");

  useEffect(() => {
    setFullName(profile?.full_name ?? "");
  }, [profile]);

  useEffect(() => {
    if (!profile?.project_id) return;
    supabase
      .from("projects")
      .select("project_code, project_name")
      .eq("id", profile.project_id)
      .maybeSingle()
      .then(({ data }) => setProject(data ?? null));
  }, [profile?.project_id]);

  const dirty = useMemo(() => fullName !== (profile?.full_name ?? ""), [fullName, profile]);

  const saveProfile = async () => {
    if (!user?.id) return;
    if (!fullName.trim()) return toast.error("Name cannot be empty");
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName.trim() })
      .eq("id", user.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({ action: "profile.updated", entityType: "profile", entityId: user.id });
    toast.success("Profile updated");
    await refresh();
  };

  const changePassword = async () => {
    if (pwd.length < 8) return toast.error("Password must be at least 8 characters");
    if (pwd !== pwd2) return toast.error("Passwords do not match");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pwd });
    setBusy(false);
    if (error) return toast.error(error.message);
    await logAudit({ action: "profile.password_changed", entityType: "auth_user", entityId: user?.id ?? null });
    toast.success("Password updated");
    setPwdOpen(false);
    setPwd("");
    setPwd2("");
  };

  const displayName = profile?.full_name ?? "Project Admin";

  return (
    <div className="space-y-6">
      <PageHeader
        icon={UserCircle}
        title="My Profile"
        description="Your administrator identity and contact details for this project."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <div
            className="relative overflow-hidden rounded-3xl p-6 text-white shadow-(--shadow-elevated)"
            style={{ background: "linear-gradient(135deg, oklch(0.25 0.07 245) 0%, oklch(0.32 0.09 230) 55%, oklch(0.55 0.10 200) 100%)" }}
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgba(255,255,255,0.14),transparent_55%)]" />
            <div className="relative flex flex-col items-center gap-3 text-center">
              <Avatar className="h-20 w-20 border-2 border-white/30">
                <AvatarFallback className="bg-white/15 text-xl font-semibold text-white">
                  {initials(displayName, "PA")}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-lg font-display font-semibold">{displayName}</p>
                <p className="text-sm text-white/70">{profile?.email ?? user?.email ?? "—"}</p>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur">
                <BadgeCheck className="h-3.5 w-3.5" /> Project administrator
              </div>
            </div>

            <div className="relative mt-6 space-y-3 border-t border-white/15 pt-5 text-sm">
              <MetaRow icon={Mail} label="Email" value={profile?.email ?? user?.email ?? "—"} />
              <MetaRow
                icon={Building2}
                label="Project"
                value={project ? `${project.project_code} — ${project.project_name}` : "—"}
              />
            </div>

            <div className="relative mt-5">
              <Button
                variant="secondary"
                className="w-full bg-white/15 text-white hover:bg-white/25"
                onClick={() => setPwdOpen(true)}
              >
                <KeyRound className="mr-1.5 h-4 w-4" /> Change password
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-border/60 bg-card p-5 shadow-(--shadow-soft)">
            <h2 className="text-sm font-semibold text-foreground">Profile details</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Full name</Label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>User number</Label>
                <Input value={profile?.user_number ?? "—"} disabled />
                <p className="text-xs text-muted-foreground">Assigned by the system and read-only.</p>
              </div>
              <div className="space-y-2">
                <Label>Email address</Label>
                <Input value={profile?.email ?? user?.email ?? ""} disabled />
                <p className="text-xs text-muted-foreground">Email is managed by authentication and is read-only.</p>
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <div className="flex h-10 items-center gap-2 rounded-md border border-input px-3">
                  <RoleBadge role="project_admin" />
                </div>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <Button onClick={saveProfile} disabled={!dirty || busy}>
                <Save className="mr-1.5 h-4 w-4" /> {busy ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </section>

          <section className="flex items-start gap-2 rounded-2xl border border-border/60 bg-slate-50/70 px-4 py-3.5 text-sm text-muted-foreground shadow-(--shadow-soft)">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <p>
              Your role, permissions and project assignment are managed by a Super Administrator
              and cannot be changed here. For security, all account changes you make are recorded
              in the audit trail.
            </p>
          </section>
        </div>
      </div>

      <Dialog open={pwdOpen} onOpenChange={setPwdOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>Choose a strong password of at least 8 characters.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>New password</Label>
              <PasswordInput value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" />
            </div>
            <div className="space-y-2">
              <Label>Confirm password</Label>
              <PasswordInput value={pwd2} onChange={(e) => setPwd2(e.target.value)} autoComplete="new-password" />
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Passwords are never stored in plain text — they are handled entirely by the
              authentication service.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwdOpen(false)}>Cancel</Button>
            <Button onClick={changePassword} disabled={busy}>{busy ? "Updating…" : "Update password"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MetaRow({
  icon: Icon, label, value,
}: { icon: typeof Mail; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-white/80">
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="text-xs uppercase tracking-wide text-white/50">{label}</span>
      <span className="ml-auto truncate font-medium text-white">{value}</span>
    </div>
  );
}
