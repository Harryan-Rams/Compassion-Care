-- =========================================================
-- Phase 2 — Administrator Management
-- ADDITIVE ONLY. No existing column, row or policy is modified or removed.
--
-- Adds soft-deletion tracking to profiles so that deleting a Project
-- Administrator:
--   * immediately revokes their access (handled in the Edge Function), and
--   * preserves the profile row, their projects, beneficiaries, submissions,
--     counseling records and — crucially — audit history attribution
--     (who deleted, when, and why).
-- =========================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at      timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason text;

CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON public.profiles(deleted_at);
