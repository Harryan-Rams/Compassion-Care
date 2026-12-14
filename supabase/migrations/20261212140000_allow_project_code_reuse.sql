-- =========================================================
-- Allow a soft-deleted project's code to be reused
--
-- Previously `projects.project_code` carried a table-wide UNIQUE constraint,
-- so an archived (soft-deleted) project permanently reserved its code and a
-- replacement project could not be created with the same code.
--
-- This replaces that constraint with a PARTIAL unique index that enforces
-- uniqueness only among ACTIVE (non-deleted) projects. No rows are removed.
--
-- It also hardens public.next_user_number() so that reusing a code after
-- deletion can never collide with User Numbers already issued under the
-- previous project (the sequence is now computed across ALL profiles that
-- share the code prefix, not just the current project's rows).
-- =========================================================

-- 1. Drop the legacy table-wide unique constraint on project_code.
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_project_code_key;

-- 2. Enforce uniqueness among active projects only.
CREATE UNIQUE INDEX IF NOT EXISTS uq_projects_project_code_active
  ON public.projects (project_code)
  WHERE deleted_at IS NULL;

-- 3. Continue the User-Number sequence per code prefix across projects.
CREATE OR REPLACE FUNCTION public.next_user_number(_project_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _code text;
  _next integer;
BEGIN
  SELECT project_code INTO _code FROM public.projects WHERE id = _project_id;
  IF _code IS NULL THEN
    RAISE EXCEPTION 'Unknown project: %', _project_id;
  END IF;

  SELECT COALESCE(MAX((substring(user_number from '([0-9]+)$'))::int), 0) + 1
    INTO _next
    FROM public.profiles
   WHERE user_number ~ ('^' || _code || '-[0-9]+$');

  RETURN _code || '-' || lpad(_next::text, 4, '0');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.next_user_number(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.next_user_number(uuid) TO authenticated, service_role;
