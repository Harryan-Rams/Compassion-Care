import { supabase } from "@/integrations/supabase/client";

/**
 * Records an administrative action in the shared audit trail.
 *
 * RLS allows an authenticated user to insert a row only when `user_id` matches
 * their own id, so the actor is always derived from the live session rather than
 * passed in. Failures are intentionally swallowed — audit logging must never
 * block the primary operation the administrator requested.
 */
export async function logAudit(params: {
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    await supabase.from("audit_logs").insert({
      user_id: user?.id ?? null,
      action: params.action,
      entity_type: params.entityType ?? null,
      entity_id: params.entityId ?? null,
      metadata: (params.metadata ?? null) as never,
    });
  } catch {
    /* never surface logging failures to the caller */
  }
}
