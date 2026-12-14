-- =========================================================
-- Phase 5 — Submissions & Security
-- Adds case assignment (spec §7 "assignment").
--
-- This migration is ADDITIVE and NON-DESTRUCTIVE:
--   * adds one nullable column to public.reports
--   * adds one index
--   * replaces the existing audit trigger to also record assignment changes
-- No columns are dropped, no rows are rewritten and no existing RLS policy is
-- weakened. The new column only records a routing/handler signal; it does not
-- grant any read access — access remains governed by the existing reports RLS
-- policies (own project for project admins, platform-wide for super admins).
-- =========================================================

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reports_assigned_to ON public.reports(assigned_to);

-- ---------------------------------------------------------
-- Extend the report audit trigger with assignment tracking.
-- Mirrors the previous definition in
-- 20260602112039_...sql with one additional branch.
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_report_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
    VALUES (NEW.user_id, 'report.created', 'report', NEW.id,
      jsonb_build_object('project_id', NEW.project_id, 'category', NEW.category, 'urgency', NEW.urgency));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
      VALUES (auth.uid(), 'report.status_changed', 'report', NEW.id,
        jsonb_build_object('from', OLD.status, 'to', NEW.status, 'project_id', NEW.project_id));
    END IF;
    IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
      INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
      VALUES (auth.uid(), 'report.assigned', 'report', NEW.id,
        jsonb_build_object('from', OLD.assigned_to, 'to', NEW.assigned_to, 'project_id', NEW.project_id));
    END IF;
    IF NEW.counselor_response IS DISTINCT FROM OLD.counselor_response AND NEW.counselor_response IS NOT NULL THEN
      INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
      VALUES (auth.uid(), 'report.responded', 'report', NEW.id,
        jsonb_build_object('project_id', NEW.project_id));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_report_change ON public.reports;
CREATE TRIGGER trg_log_report_change
AFTER INSERT OR UPDATE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.log_report_change();
