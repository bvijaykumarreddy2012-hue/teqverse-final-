-- =========================================================================
-- TEQVERSE SCHOOL MANAGEMENT ERP — ROLLBACK MIGRATION 005
-- Reversible Rollback for Centralized Identity & Policies
-- =========================================================================

BEGIN;

-- 1. Remove indices
DROP INDEX IF EXISTS idx_user_sessions_token;
DROP INDEX IF EXISTS idx_user_sessions_user;
DROP INDEX IF EXISTS idx_user_audit_inst;

-- 2. Drop dependent tables
DROP TABLE IF EXISTS user_sessions CASCADE;
DROP TABLE IF EXISTS user_audit_events CASCADE;
DROP TABLE IF EXISTS identity_policies CASCADE;

-- 3. Drop appended columns from users
ALTER TABLE users DROP COLUMN IF EXISTS linked_entity_type;
ALTER TABLE users DROP COLUMN IF EXISTS linked_entity_id;
ALTER TABLE users DROP COLUMN IF EXISTS linked_student_ids;
ALTER TABLE users DROP COLUMN IF EXISTS activation_token;
ALTER TABLE users DROP COLUMN IF EXISTS activation_expires_at;
ALTER TABLE users DROP COLUMN IF EXISTS reset_token;
ALTER TABLE users DROP COLUMN IF EXISTS reset_expires_at;
ALTER TABLE users DROP COLUMN IF EXISTS is_locked;
ALTER TABLE users DROP COLUMN IF EXISTS failed_attempts;

COMMIT;
