-- =========================================================
-- Phase 1 — Project Management
-- ADDITIVE ONLY. No existing column, row or policy is modified or removed.
-- Adds the two fields required by the "Create Project" form:
--   * description — optional long-form project description
--   * status      — 'active' | 'inactive' (defaults to active)
-- =========================================================

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

DO $$
BEGIN
  ALTER TABLE public.projects
    ADD CONSTRAINT projects_status_check CHECK (status IN ('active', 'inactive'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
