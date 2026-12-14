// =========================================================
// create-beneficiary-account — Supabase Edge Function
// Creates the Auth account for the "Project number + User number" sign-in
// style used by the User Sign In page (/auth/user).
//
// Why this exists:
//   Those beneficiaries sign in with a synthetic address such as
//   `ke0258-0152.ke0258@users.compassion.local`. Hosted Supabase Auth refuses
//   to send mail to that address: the mail-time address validator rejects the
//   reserved `.local` domain and answers 400 email_address_invalid with
//   `Email address "…" is invalid`. The browser must therefore never call
//   auth.signUp() for it, because signUp asks Auth to send a confirmation
//   email. Creating the account here with the service role and
//   `email_confirm: true` sends no mail at all, so the validator never runs
//   and the synthetic address stays a hidden implementation detail.
//
// Security:
//   * The service-role key never leaves the server.
//   * Only ACTIVE, non-deleted projects accept registrations.
//   * Passwords are never stored or logged by this function (delegated to Auth).
//   * Duplicate User Numbers / emails are rejected.
//   * Every creation is written to public.audit_logs.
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

// Must stay identical to syntheticEmail() in src/routes/auth.user.tsx.
const syntheticEmail = (projectCode: string, userNumber: string) =>
  `${userNumber.toLowerCase()}.${projectCode.toLowerCase()}@users.compassion.local`;

const ID_RE = /^[A-Za-z0-9-]{2,40}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    return json({ error: "Server is not configured for registration." }, 500);
  }

  // ---- 1. Validate the payload ----
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const projectCode = String(payload.projectCode ?? "").trim().toUpperCase();
  const userNumber = String(payload.userNumber ?? "").trim().toUpperCase();
  const fullName = String(payload.fullName ?? "").trim();
  const password = String(payload.password ?? "");

  if (!ID_RE.test(projectCode)) return json({ error: "Enter your project number." }, 400);
  if (!ID_RE.test(userNumber)) return json({ error: "Enter your user number." }, 400);
  if (fullName.length < 2) return json({ error: "Your full name is required." }, 400);
  if (password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // ---- 2. The project must exist, be active and not be archived ----
  const { data: project } = await admin
    .from("projects")
    .select("id, project_code, project_name, status")
    .eq("project_code", projectCode)
    .is("deleted_at", null)
    .maybeSingle();
  if (!project) {
    return json({ error: "Project number not found. Please check with your project staff." }, 404);
  }
  if (project.status !== "active") {
    return json({ error: "This project is not currently accepting registrations." }, 400);
  }

  // ---- 3. Reject a User Number that is already registered ----
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("user_number", userNumber)
    .maybeSingle();
  if (existing) {
    return json({ error: "That user number is already registered. Try signing in instead." }, 409);
  }

  // ---- 4. Create the account without asking Auth to send any email ----
  const email = syntheticEmail(projectCode, userNumber);
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    // No confirmation mail is sent for this address, so auto-confirm it;
    // sign-in happens with project number + user number + password.
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      project_id: project.id,
      user_number: userNumber,
    },
  });

  if (createErr || !created?.user) {
    const message = createErr?.message ?? "";
    if (/registered|already|exists|duplicate key/i.test(message)) {
      return json({ error: "That user number is already registered. Try signing in instead." }, 409);
    }
    console.error("create-beneficiary-account: createUser failed", message);
    return json({ error: "Could not create your account. Please try again." }, 500);
  }

  const createdUserId = created.user.id;

  try {
    // ---- 5. Ensure the profile carries the server-side values ----
    // (handle_new_user already created the profile + beneficiary role.)
    const { error: profileErr } = await admin
      .from("profiles")
      .update({ full_name: fullName, project_id: project.id, user_number: userNumber })
      .eq("id", createdUserId);
    if (profileErr) throw new Error(profileErr.message);

    // ---- 6. Audit ----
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
      projectCode: project.project_code,
      projectName: project.project_name,
    });
  } catch (err) {
    // Roll back so a partial registration never leaves an orphaned account.
    await admin.auth.admin.deleteUser(createdUserId);
    console.error("create-beneficiary-account: failed after create", err);
    return json({ error: "Could not create your account. Please try again." }, 500);
  }
});
