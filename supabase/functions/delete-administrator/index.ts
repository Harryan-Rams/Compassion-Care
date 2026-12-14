// =========================================================
// delete-administrator — Supabase Edge Function
// Securely removes a Project Administrator's access while PRESERVING every
// project, beneficiary, submission, counseling and audit record.
//
// Security:
//   * Caller must be an authenticated Super Admin.
//   * Caller must re-authenticate with their password (identity verification).
//   * The last active Super Admin cannot be deleted.
//   * A Super Admin cannot delete their own account.
//   * Access is revoked immediately (roles removed + account banned).
//   * Nothing is hard-deleted, so audit history attribution is preserved.
//   * The action is recorded in public.audit_logs with who / when / why.
// =========================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE || !ANON_KEY) {
    return json({ error: "Server is not configured for privileged account operations." }, 500);
  }

  // ---- 1. Authenticate the caller and confirm they are a Super Admin ----
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) return json({ error: "Missing authorization header." }, 401);

  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Your session is invalid or has expired." }, 401);
  const callerId = userData.user.id;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  const { data: callerRole } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", callerId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!callerRole) return json({ error: "Only Super Admins can delete administrators." }, 403);

  // ---- 2. Validate the payload ----
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }
  const targetUserId = String(payload.targetUserId ?? "").trim();
  const reason = String(payload.reason ?? "").trim();
  const password = String(payload.password ?? "");

  if (!targetUserId) return json({ error: "Missing administrator reference." }, 400);
  if (reason.length < 5) return json({ error: "A deletion reason (at least 5 characters) is required." }, 400);
  if (!password) return json({ error: "Re-authentication is required." }, 400);
  if (targetUserId === callerId) return json({ error: "You cannot delete your own account." }, 400);

  // ---- 3. Re-authenticate the Super Admin (identity verification) ----
  const { data: callerUser } = await admin.auth.admin.getUserById(callerId);
  const callerEmail = callerUser?.user?.email;
  if (!callerEmail) return json({ error: "Could not verify your identity." }, 400);

  const reauthClient = createClient(SUPABASE_URL, ANON_KEY);
  const { error: reauthErr } = await reauthClient.auth.signInWithPassword({
    email: callerEmail,
    password,
  });
  if (reauthErr) return json({ error: "Re-authentication failed. Check your password and try again." }, 401);

  // ---- 4. Load the target and confirm they are an administrator ----
  const { data: targetRoles } = await admin
    .from("user_roles")
    .select("role, project_id")
    .eq("user_id", targetUserId);
  const roles = targetRoles ?? [];
  const isAdmin = roles.some((r) => r.role === "project_admin" || r.role === "super_admin");
  if (!isAdmin) return json({ error: "This account is not an administrator." }, 400);

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, email, full_name, project_id, is_active, deleted_at")
    .eq("id", targetUserId)
    .maybeSingle();
  if (!targetProfile) return json({ error: "Administrator not found." }, 404);
  if (targetProfile.deleted_at) return json({ error: "This administrator has already been deleted." }, 409);

  // ---- 5. Guard: never delete the last active Super Admin ----
  if (roles.some((r) => r.role === "super_admin")) {
    const { data: superRoleRows } = await admin.from("user_roles").select("user_id").eq("role", "super_admin");
    const superIds = (superRoleRows ?? []).map((r) => r.user_id);
    const { data: activeSupers } = await admin
      .from("profiles")
      .select("id")
      .in("id", superIds)
      .eq("is_active", true)
      .is("deleted_at", null);
    if ((activeSupers?.length ?? 0) <= 1) {
      return json(
        { error: "You cannot delete the last active Super Admin. Assign another Super Admin first." },
        409,
      );
    }
  }

  // ---- 6. Revoke access without erasing any records ----
  const nowIso = new Date().toISOString();

  // 6a. Mark the profile as deleted (row preserved for audit attribution).
  const { error: profileErr } = await admin
    .from("profiles")
    .update({
      is_active: false,
      deleted_at: nowIso,
      deleted_by: callerId,
      deletion_reason: reason,
    })
    .eq("id", targetUserId);
  if (profileErr) return json({ error: profileErr.message }, 500);

  // 6b. Remove all role assignments → the account can no longer act on the platform.
  const { error: roleErr } = await admin.from("user_roles").delete().eq("user_id", targetUserId);
  if (roleErr) return json({ error: roleErr.message }, 500);

  // 6c. Ban the account so it cannot sign in (reversible, non-destructive).
  const { error: banErr } = await admin.auth.admin.updateUserById(targetUserId, {
    ban_duration: "876000h",
  });
  if (banErr) {
    // Roles + profile are already revoked; report the partial failure honestly.
    return json(
      { error: `Access was revoked but the account ban could not be applied: ${banErr.message}` },
      500,
    );
  }

  // ---- 7. Audit (who / when / why / project) ----
  await admin.from("audit_logs").insert({
    user_id: callerId,
    action: "admin.deleted",
    entity_type: "profile",
    entity_id: targetUserId,
    metadata: {
      reason,
      email: targetProfile.email,
      project_id: targetProfile.project_id,
      roles: roles.map((r) => r.role),
    },
  });

  return json({ ok: true });
});
