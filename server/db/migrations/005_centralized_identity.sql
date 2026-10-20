-- =========================================================================
-- TEQVERSE SCHOOL MANAGEMENT ERP — MIGRATION 005
-- Centralized Identity, Identity Policy & User Session Revocation
-- =========================================================================

BEGIN;

-- 1. Ensure users table has entity linking, activation, and lockout attributes
ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_entity_type VARCHAR(32) DEFAULT 'None';
ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_entity_id VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_student_ids JSONB DEFAULT '[]'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS activation_token VARCHAR(128);
ALTER TABLE users ADD COLUMN IF NOT EXISTS activation_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(128);
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_attempts INTEGER DEFAULT 0;

-- 2. Create institution identity policies table
CREATE TABLE IF NOT EXISTS identity_policies (
  institution_id VARCHAR(64) PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
  student_prefix VARCHAR(16) NOT NULL DEFAULT 'STU',
  teacher_prefix VARCHAR(16) NOT NULL DEFAULT 'TCH',
  staff_prefix VARCHAR(16) NOT NULL DEFAULT 'STF',
  parent_prefix VARCHAR(16) NOT NULL DEFAULT 'PAR',
  username_format VARCHAR(32) NOT NULL DEFAULT '{PREFIX}-{YEAR}-{SEQUENCE}',
  sequence_padding INTEGER NOT NULL DEFAULT 4,
  auto_provision_students BOOLEAN NOT NULL DEFAULT TRUE,
  auto_provision_teachers BOOLEAN NOT NULL DEFAULT TRUE,
  auto_provision_staff BOOLEAN NOT NULL DEFAULT TRUE,
  auto_provision_parents BOOLEAN NOT NULL DEFAULT FALSE,
  require_activation BOOLEAN NOT NULL DEFAULT TRUE,
  activation_token_expiry_hours INTEGER NOT NULL DEFAULT 48,
  password_min_length INTEGER NOT NULL DEFAULT 8,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Create user identity & security audit events table
CREATE TABLE IF NOT EXISTS user_audit_events (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL,
  actor_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(128) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Create user sessions and token revocation registry
CREATE TABLE IF NOT EXISTS user_sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL,
  device_info VARCHAR(256),
  ip_address VARCHAR(64),
  is_revoked BOOLEAN DEFAULT FALSE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Create index for fast token validation & session revocation
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_audit_inst ON user_audit_events(institution_id, timestamp DESC);

-- 6. Populate default identity policies for all institutions
INSERT INTO identity_policies (institution_id, student_prefix, teacher_prefix, staff_prefix, parent_prefix)
SELECT id, 'STU', 'TCH', 'STF', 'PAR' FROM institutions
ON CONFLICT (institution_id) DO NOTHING;

COMMIT;
