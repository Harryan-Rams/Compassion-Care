
-- 1. Reports table
CREATE TYPE public.report_status AS ENUM ('new', 'in_review', 'responded', 'closed');
CREATE TYPE public.report_category AS ENUM ('abuse', 'family', 'school', 'emotional', 'spiritual', 'other');

CREATE TABLE public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL,
  user_id UUID NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  category public.report_category NOT NULL DEFAULT 'other',
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status public.report_status NOT NULL DEFAULT 'new',
  counselor_response TEXT,
  responded_by UUID,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO authenticated;
GRANT ALL ON public.reports TO service_role;

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Beneficiaries: own reports only
CREATE POLICY "Users view own reports" ON public.reports
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Users insert own reports" ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND project_id = public.get_user_project(auth.uid())
  );

-- Project admins: reports in their project
CREATE POLICY "Project admins view project reports" ON public.reports
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'project_admin')
    AND project_id = public.get_user_project(auth.uid())
  );

CREATE POLICY "Project admins update project reports" ON public.reports
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'project_admin')
    AND project_id = public.get_user_project(auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'project_admin')
    AND project_id = public.get_user_project(auth.uid())
  );

-- Super admins: all
CREATE POLICY "Super admins view all reports" ON public.reports
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Super admins update all reports" ON public.reports
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER reports_set_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_reports_project ON public.reports(project_id);
CREATE INDEX idx_reports_user ON public.reports(user_id);

-- 2. Update handle_new_user to persist user_number from signup metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _project_id UUID;
BEGIN
  IF NEW.raw_user_meta_data ? 'project_code' THEN
    SELECT id INTO _project_id FROM public.projects
    WHERE project_code = NEW.raw_user_meta_data->>'project_code';
  ELSIF NEW.raw_user_meta_data ? 'project_id' THEN
    _project_id := (NEW.raw_user_meta_data->>'project_id')::UUID;
  END IF;

  INSERT INTO public.profiles (id, project_id, full_name, email, user_number)
  VALUES (
    NEW.id,
    _project_id,
    NEW.raw_user_meta_data->>'full_name',
    NEW.email,
    NEW.raw_user_meta_data->>'user_number'
  );

  INSERT INTO public.user_roles (user_id, role, project_id)
  VALUES (NEW.id, 'beneficiary', _project_id);

  RETURN NEW;
END;
$function$;
