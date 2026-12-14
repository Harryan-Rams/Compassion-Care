-- =========================================================
-- Phase 3 — Beneficiary self-registration
-- ADDITIVE ONLY. No existing column, row or policy is modified or removed.
--
-- Adds a server-side generator for unique beneficiary User Numbers so that
-- beneficiaries never choose or type their own number (spec §4).
-- Format: <PROJECT_CODE>-<4-digit sequence>, e.g. KE0258-0001
-- =========================================================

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
   WHERE project_id = _project_id
     AND user_number ~ ('^' || _code || '-[0-9]+$');

  RETURN _code || '-' || lpad(_next::text, 4, '0');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.next_user_number(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.next_user_number(uuid) TO authenticated, service_role;

-- Guard against duplicate User Numbers (partial: NULL numbers remain allowed).
-- Wrapped defensively so a pre-existing duplicate can never block the migration.
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_user_number
    ON public.profiles (user_number)
    WHERE user_number IS NOT NULL;
EXCEPTION WHEN others THEN
  RAISE NOTICE 'Skipped uq_profiles_user_number index: %', SQLERRM;
END $$;
