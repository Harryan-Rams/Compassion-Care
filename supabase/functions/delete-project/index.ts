// =========================================================
// delete-project — Supabase Edge Function
// Soft-deletes a Compassion project while PRESERVING every beneficiary,
// submission, counseling and audit record (spec §7 forbids deleting records).
//
// Security:
//   * Caller must be an authenticated Super Admin.
//   * Caller must re-authenticate with their password (identity verification).
//   * The project row is retained and flagged; nothing is hard-deleted.
//   * The project is set to `inactive` so no new registrations are accepted.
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
    return json({ error: "Server is not configured for privileged project operations." }, 500);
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
  if (!callerRole) return json({ error: "Only Super Admins can delete projects." }, 403);

  // ---- 2. Validate the payload ----
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }
  const projectId = String(payload.projectId ?? "").trim();
  const reason = String(payload.reason ?? "").trim();
  const password = String(payload.password ?? "");

  if (!projectId) return json({ error: "Missing project reference." }, 400);
  if (reason.length < 5) return json({ error: "A deletion reason (at least 5 characters) is required." }, 400);
  if (!password) return json({ error: "Re-authentication is required." }, 400);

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

  // ---- 4. Load the target project ----
  const { data: project } = await admin
    .from("projects")
    .select("id, project_code, project_name, status, deleted_at")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) return json({ error: "Project not found." }, 404);
  if (project.deleted_at) return json({ error: "This project has already been deleted." }, 409);

  // ---- 5. Soft-delete without erasing any records ----
  const nowIso = new Date().toISOString();
  const { error: updateErr } = await admin
    .from("projects")
    .update({
      status: "inactive",
      deleted_at: nowIso,
      deleted_by: callerId,
      deletion_reason: reason,
    })
    .eq("id", projectId);
  if (updateErr) return json({ error: updateErr.message }, 500);

  // ---- 6. Audit (who / when / why) ----
  await admin.from("audit_logs").insert({
    user_id: callerId,
    action: "project.deleted",
    entity_type: "project",
    entity_id: projectId,
    metadata: {
      reason,
      project_code: project.project_code,
      project_name: project.project_name,
    },
  });

  return json({ ok: true });
});
