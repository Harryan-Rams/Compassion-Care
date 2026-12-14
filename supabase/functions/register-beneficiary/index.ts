// =========================================================
// register-beneficiary — Supabase Edge Function
// Public beneficiary self-registration. Creates the auth account, generates a
// unique User Number server-side, associates the chosen project and notifies
// the project's administrator.
//
// Security:
//   * Callable without a session (self-registration) but the service-role key
//     never leaves the server.
//   * Only ACTIVE projects accept registrations.
//   * The User Number is generated server-side — beneficiaries cannot choose it.
//   * Passwords are never stored or logged in plain text (delegated to Auth).
//   * Duplicate emails are rejected.
//   * The registration is recorded in public.audit_logs (notifies the admin).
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
    return json({ error: "Server is not configured for registration." }, 500);
  }

  // ---- 1. Validate the payload ----
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const projectId = String(payload.projectId ?? "").trim();
  const fullName = String(payload.fullName ?? "").trim();
  const email = String(payload.email ?? "").trim().toLowerCase();
  const password = String(payload.password ?? "");
  const redirectTo = payload.redirectTo ? String(payload.redirectTo) : undefined;

  if (!projectId) return json({ error: "Please select your Compassion project." }, 400);
  if (fullName.length < 2) return json({ error: "Your full name is required." }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ error: "Enter a valid email address." }, 400);
  }
  if (password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // ---- 2. The project must exist and be active ----
  const { data: project } = await admin
    .from("projects")
    .select("id, project_code, project_name, status")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) return json({ error: "The selected project could not be found." }, 404);
  if (project.status !== "active") {
    return json({ error: "This project is not currently accepting registrations." }, 400);
  }

  // ---- 3. Create the account, retrying if a User Number collides ----
  let createdUserId: string | null = null;
  let userNumber = "";
  let createErrMsg = "Could not create your account.";

  for (let attempt = 0; attempt < 3 && !createdUserId; attempt++) {
    const { data: numData, error: numErr } = await admin.rpc("next_user_number", {
      _project_id: project.id,
    });
    if (numErr || !numData) {
      return json({ error: "Could not generate your User Number. Please try again." }, 500);
    }
    userNumber = String(numData);

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      // Email confirmation is preserved: the beneficiary verifies before signing in.
      email_confirm: false,
      user_metadata: {
        full_name: fullName,
        project_id: project.id,
        user_number: userNumber,
      },
    });

    if (createErr || !created?.user) {
      createErrMsg = createErr?.message ?? createErrMsg;
      const duplicate = /registered|already|exists/i.test(createErrMsg);
      if (duplicate) {
        return json({ error: "An account with this email already exists." }, 409);
      }
      // A User Number collision is the only retryable case; otherwise stop.
      if (!/duplicate key|unique/i.test(createErrMsg)) {
        return json({ error: createErrMsg }, 400);
      }
      continue;
    }
    createdUserId = created.user.id;
  }

  if (!createdUserId) {
    return json({ error: "Could not create your account. Please try again." }, 500);
  }

  try {
    // ---- 4. Ensure the profile carries the server-generated values ----
    // (handle_new_user already created the profile + beneficiary role.)
    const { error: profileErr } = await admin
      .from("profiles")
      .update({ full_name: fullName, project_id: project.id, user_number: userNumber })
      .eq("id", createdUserId);
    if (profileErr) throw new Error(profileErr.message);

    // ---- 5. Send the email verification link (best effort, server-side) ----
    let emailSent = false;
    try {
      const anon = createClient(SUPABASE_URL, ANON_KEY);
      const { error: resendErr } = await anon.auth.resend({
        type: "signup",
        email,
        options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
      });
      emailSent = !resendErr;
    } catch {
      emailSent = false;
    }

    // ---- 6. Audit — this is what surfaces to the Project Administrator ----
    await admin.from("audit_logs").insert({
      user_id: createdUserId,
      action: "beneficiary.registered",
      entity_type: "profile",
      entity_id: createdUserId,
      metadata: {
        email,
        full_name: fullName,
        project_id: project.id,
        project_code: project.project_code,
        user_number: userNumber,
      },
    });

    return json({
      ok: true,
      userNumber,
      projectName: project.project_name,
      projectCode: project.project_code,
      emailSent,
    });
  } catch (err) {
    // Roll back so a partial registration never leaves an orphaned account.
    await admin.auth.admin.deleteUser(createdUserId);
    return json(
      { error: err instanceof Error ? err.message : "Registration failed. Please try again." },
      500,
    );
  }
});
