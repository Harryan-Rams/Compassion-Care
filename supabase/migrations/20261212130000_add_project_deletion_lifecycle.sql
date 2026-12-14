-- =========================================================
-- Project deletion lifecycle (soft delete / archive)
--
-- Purpose: let Super Admins "delete" a project WITHOUT destroying any
-- beneficiary, submission, counseling or audit record (spec §7 forbids
-- deleting project records). The project row is retained and flagged as
-- deleted so it is hidden from active views but fully recoverable and its
-- history stays attributable.
--
-- This migration is purely additive and non-destructive.
-- =========================================================

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS deleted_at      timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason text;

CREATE INDEX IF NOT EXISTS idx_projects_deleted_at ON public.projects(deleted_at);
