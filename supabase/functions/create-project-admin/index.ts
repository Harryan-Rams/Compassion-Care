// =========================================================
// create-project-admin — Supabase Edge Function
// Creates a Compassion project AND its Project Administrator in one secure,
// atomic server-side operation. The service-role key never leaves the server.
//
// Security:
//   * Requires a valid session whose user holds the `super_admin` role.
//   * Never stores passwords in plain text (delegated to Supabase Auth).
//   * Rejects duplicate project codes and duplicate emails.
//   * Rolls back partial failures so no orphaned admin / incomplete project remains.
//   * Records the action in public.audit_logs.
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
    return json({ error: "Server is not configured for privileged account creation." }, 500);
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

  const { data: roleRow } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", callerId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!roleRow) {
    return json({ error: "Only Super Admins can create projects and administrators." }, 403);
  }

  // ---- 2. Validate the payload ----
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const projectCode = String(payload.projectCode ?? "").trim().toUpperCase();
  const projectName = String(payload.projectName ?? "").trim();
  const description = payload.description ? String(payload.description).trim() : null;
  const status = payload.status === "inactive" ? "inactive" : "active";
  const adminFullName = String(payload.adminFullName ?? "").trim();
  const adminEmail = String(payload.adminEmail ?? "").trim().toLowerCase();
  const adminPassword = String(payload.adminPassword ?? "");

  if (!/^[A-Z0-9-]{2,20}$/.test(projectCode)) {
    return json({ error: "Project code must be 2–20 characters (letters, numbers or dashes)." }, 400);
  }
  if (projectName.length < 2) return json({ error: "Project name is required." }, 400);
  if (adminFullName.length < 2) return json({ error: "Administrator full name is required." }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
    return json({ error: "Enter a valid administrator email address." }, 400);
  }
  if (adminPassword.length < 8) {
    return json({ error: "Temporary password must be at least 8 characters." }, 400);
  }

  // ---- 3. Reject duplicate project code (ignoring soft-deleted projects) ----
  const { data: existingCode } = await admin
    .from("projects")
    .select("id")
    .eq("project_code", projectCode)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingCode) {
    return json({ error: `Project code ${projectCode} is already registered.` }, 409);
  }

  let createdUserId: string | null = null;
  let createdProjectId: string | null = null;

  try {
    // ---- 4. Create the administrator account (password hashed by Supabase Auth) ----
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      user_metadata: { full_name: adminFullName, must_change_password: true },
    });
    if (createErr || !created?.user) {
      const msg = createErr?.message ?? "Could not create the administrator account.";
      const duplicate = /registered|already|exists/i.test(msg);
      return json(
        { error: duplicate ? "An account with this email already exists." : msg },
        duplicate ? 409 : 400,
      );
    }
    createdUserId = created.user.id;

    // ---- 5. Create the project ----
    const { data: project, error: projErr } = await admin
      .from("projects")
      .insert({ project_code: projectCode, project_name: projectName, description, status })
      .select("id")
      .single();
    if (projErr || !project) throw new Error(projErr?.message ?? "Could not create the project.");
    createdProjectId = project.id;

    // ---- 6. Assign the administrator to the new project ----
    const { error: profileErr } = await admin
      .from("profiles")
      .update({ project_id: createdProjectId, full_name: adminFullName })
      .eq("id", createdUserId);
    if (profileErr) throw new Error(profileErr.message);

    // The signup trigger created a `beneficiary` role — replace it with project_admin.
    const { error: roleDelErr } = await admin.from("user_roles").delete().eq("user_id", createdUserId);
    if (roleDelErr) throw new Error(roleDelErr.message);

    const { error: roleInsErr } = await admin
      .from("user_roles")
      .insert({ user_id: createdUserId, role: "project_admin", project_id: createdProjectId });
    if (roleInsErr) throw new Error(roleInsErr.message);

    // ---- 7. Audit ----
    await admin.from("audit_logs").insert({
      user_id: callerId,
      action: "project.created_with_admin",
      entity_type: "project",
      entity_id: createdProjectId,
      metadata: { project_code: projectCode, admin_email: adminEmail, admin_id: createdUserId },
    });

    return json({ ok: true, projectId: createdProjectId, adminId: createdUserId });
  } catch (err) {
    // ---- Roll back: never leave an incomplete project or a half-assigned administrator ----
    if (createdProjectId) await admin.from("projects").delete().eq("id", createdProjectId);
    if (createdUserId) await admin.auth.admin.deleteUser(createdUserId);
    return json({ error: err instanceof Error ? err.message : "Unexpected error." }, 500);
  }
});
