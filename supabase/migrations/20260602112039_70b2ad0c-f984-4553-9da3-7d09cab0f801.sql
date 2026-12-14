
-- 1. Urgency enum + column
DO $$ BEGIN
  CREATE TYPE public.report_urgency AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION WHEN duplicate_object THEN null; END $$;

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS urgency public.report_urgency NOT NULL DEFAULT 'low';

-- 2. Extend report_status enum with new states (idempotent)
DO $$ BEGIN
  ALTER TYPE public.report_status ADD VALUE IF NOT EXISTS 'in_counseling';
EXCEPTION WHEN others THEN null; END $$;

DO $$ BEGIN
  ALTER TYPE public.report_status ADD VALUE IF NOT EXISTS 'escalated';
EXCEPTION WHEN others THEN null; END $$;

DO $$ BEGIN
  ALTER TYPE public.report_status ADD VALUE IF NOT EXISTS 'resolved';
EXCEPTION WHEN others THEN null; END $$;

-- 3. Indexes for dashboard queries
CREATE INDEX IF NOT EXISTS idx_reports_project_status ON public.reports(project_id, status);
CREATE INDEX IF NOT EXISTS idx_reports_urgency ON public.reports(urgency);
CREATE INDEX IF NOT EXISTS idx_reports_created_at ON public.reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles(role);

-- 4. Audit trigger on reports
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

-- 5. Allow project admins to update profiles in their project (for activate/deactivate)
DROP POLICY IF EXISTS "Project admins update profiles in their project" ON public.profiles;
CREATE POLICY "Project admins update profiles in their project"
ON public.profiles
FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'project_admin') AND project_id = public.get_user_project(auth.uid()))
WITH CHECK (public.has_role(auth.uid(), 'project_admin') AND project_id = public.get_user_project(auth.uid()));

-- 6. assign_project_admin function (super admin only)
CREATE OR REPLACE FUNCTION public.assign_project_admin(_user_id uuid, _project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only super admins can assign project admins';
  END IF;

  -- Update the user's primary project
  UPDATE public.profiles SET project_id = _project_id WHERE id = _user_id;

  -- Replace beneficiary role with project_admin
  DELETE FROM public.user_roles WHERE user_id = _user_id AND role IN ('beneficiary', 'project_admin');
  INSERT INTO public.user_roles (user_id, role, project_id) VALUES (_user_id, 'project_admin', _project_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_project_admin(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.assign_project_admin(uuid, uuid) TO authenticated;
