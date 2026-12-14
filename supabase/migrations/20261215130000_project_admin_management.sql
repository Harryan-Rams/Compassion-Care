-- =========================================================
-- Project Administrator self-service management
--
--   * A Project Administrator may promote an existing, active
--     member of their OWN project to Project Administrator.
--   * A project may hold at most 3 Project Administrators.
--   * The acting project, the role and the cap are all enforced
--     server-side inside SECURITY DEFINER functions, so the client
--     can never widen its own privileges.
--   * Super Admin accounts can never be created through this path.
--
-- RLS on public.user_roles is unchanged: project administrators still
-- cannot write roles directly — they must go through promote_project_admin().
-- =========================================================

-- List the Project Administrators of the caller's own project.
CREATE OR REPLACE FUNCTION public.list_project_admins()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  email text,
  user_number text,
  is_active boolean,
  joined_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.email, p.user_number, p.is_active, ur.created_at
  FROM public.user_roles ur
  JOIN public.profiles p ON p.id = ur.user_id
  WHERE public.has_role(auth.uid(), 'project_admin')
    AND ur.role = 'project_admin'
    AND ur.project_id = public.get_user_project(auth.uid())
  ORDER BY ur.created_at;
$$;

-- Promote an existing active member of the caller's project to Project Administrator.
CREATE OR REPLACE FUNCTION public.promote_project_admin(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _project uuid;
  _target_project uuid;
  _target_active boolean;
  _count int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;

  IF NOT public.has_role(auth.uid(), 'project_admin') THEN
    RAISE EXCEPTION 'Only project administrators can add administrators.';
  END IF;

  _project := public.get_user_project(auth.uid());
  IF _project IS NULL THEN
    RAISE EXCEPTION 'Your account is not linked to a project.';
  END IF;

  IF _user_id = auth.uid() THEN
    RAISE EXCEPTION 'You are already an administrator.';
  END IF;

  SELECT project_id, is_active INTO _target_project, _target_active
  FROM public.profiles WHERE id = _user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That user does not exist.';
  END IF;
  IF _target_project IS DISTINCT FROM _project THEN
    RAISE EXCEPTION 'You can only add administrators from your own project.';
  END IF;
  IF NOT _target_active THEN
    RAISE EXCEPTION 'That user account is deactivated.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'super_admin'
  ) THEN
    RAISE EXCEPTION 'That account is a platform administrator.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'project_admin' AND project_id = _project
  ) THEN
    RAISE EXCEPTION 'That user is already a project administrator.';
  END IF;

  SELECT count(*) INTO _count
  FROM public.user_roles
  WHERE role = 'project_admin' AND project_id = _project;
  IF _count >= 3 THEN
    RAISE EXCEPTION 'This project already has the maximum of 3 administrators.';
  END IF;

  -- The member stops being a beneficiary and becomes a project administrator.
  DELETE FROM public.user_roles WHERE user_id = _user_id AND role = 'beneficiary';

  INSERT INTO public.user_roles (user_id, role, project_id)
  VALUES (_user_id, 'project_admin', _project)
  ON CONFLICT (user_id, role, project_id) DO NOTHING;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'admin.granted_by_project_admin', 'user_role', _user_id,
          jsonb_build_object('role', 'project_admin', 'project_id', _project));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.list_project_admins() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_project_admins() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.promote_project_admin(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.promote_project_admin(uuid) TO authenticated;
