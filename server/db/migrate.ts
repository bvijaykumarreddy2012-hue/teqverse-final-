import { db } from './connection';

const COMPLETE_SCHEMA_DDL = `
-- 1. Institutions
CREATE TABLE IF NOT EXISTS institutions (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(256) NOT NULL,
  affiliation_no VARCHAR(128),
  board VARCHAR(64) DEFAULT 'CBSE',
  academic_year VARCHAR(32) NOT NULL DEFAULT '2025-2026',
  email VARCHAR(256),
  phone VARCHAR(64),
  address TEXT,
  city VARCHAR(128),
  state VARCHAR(128),
  country VARCHAR(128) DEFAULT 'India',
  logo_url TEXT DEFAULT '/logo.png',
  primary_color VARCHAR(32) DEFAULT '#0ea5e9',
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Users
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  username VARCHAR(128) NOT NULL,
  email VARCHAR(256),
  password_hash TEXT,
  password_salt TEXT,
  full_name VARCHAR(256) NOT NULL,
  role VARCHAR(64) NOT NULL DEFAULT 'Teacher',
  role_id VARCHAR(64),
  permissions JSONB DEFAULT '[]'::jsonb,
  phone VARCHAR(64),
  designation VARCHAR(128),
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  linked_entity_type VARCHAR(32) DEFAULT 'None',
  linked_entity_id VARCHAR(64),
  linked_student_ids JSONB DEFAULT '[]'::jsonb,
  activation_token VARCHAR(128),
  activation_expires_at TIMESTAMP WITH TIME ZONE,
  reset_token VARCHAR(128),
  reset_expires_at TIMESTAMP WITH TIME ZONE,
  is_locked BOOLEAN DEFAULT FALSE,
  failed_attempts INTEGER DEFAULT 0,
  last_login_at TIMESTAMP WITH TIME ZONE,
  last_password_reset TIMESTAMP WITH TIME ZONE,
  created_by VARCHAR(64) DEFAULT 'SYSTEM',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_user_institution UNIQUE (institution_id, username)
);

-- Ensure columns exist on pre-existing users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS institution_id VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(128);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_salt TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(256);
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(64) DEFAULT 'Teacher';
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '[]'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS designation VARCHAR(128);
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(32) DEFAULT 'Active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_entity_type VARCHAR(32) DEFAULT 'None';
ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_entity_id VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_student_ids JSONB DEFAULT '[]'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS activation_token VARCHAR(128);
ALTER TABLE users ADD COLUMN IF NOT EXISTS activation_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(128);
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_attempts INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_password_reset TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by VARCHAR(64) DEFAULT 'SYSTEM';
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

-- 3. Identity Policies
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

-- 4. User Audit Events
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

-- 5. User Sessions
CREATE TABLE IF NOT EXISTS user_sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  device_info VARCHAR(256),
  ip_address VARCHAR(64),
  is_revoked BOOLEAN DEFAULT FALSE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Roles
CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  description TEXT,
  is_system BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_role_name_institution UNIQUE (institution_id, name)
);

-- 7. Classes
CREATE TABLE IF NOT EXISTS classes (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name VARCHAR(128) NOT NULL,
  grade_level INTEGER DEFAULT 1,
  room_number VARCHAR(64),
  sections JSONB NOT NULL DEFAULT '["A"]'::jsonb,
  class_teacher_id VARCHAR(64),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_class_name_institution UNIQUE (institution_id, name)
);

-- 8. Students
CREATE TABLE IF NOT EXISTS students (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  admission_no VARCHAR(128) NOT NULL,
  roll_no VARCHAR(64),
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128) NOT NULL,
  class_grade VARCHAR(64) NOT NULL,
  section VARCHAR(32) NOT NULL DEFAULT 'A',
  gender VARCHAR(32) NOT NULL,
  dob DATE NOT NULL,
  blood_group VARCHAR(16),
  parent_name VARCHAR(256),
  parent_phone VARCHAR(64) NOT NULL,
  parent_email VARCHAR(256),
  address TEXT,
  commute_type VARCHAR(64) DEFAULT 'Day Scholar',
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  photo_url TEXT,
  biometric_enrolled BOOLEAN DEFAULT FALSE,
  biometric_template_id VARCHAR(128),
  fee_balance NUMERIC DEFAULT 0.00,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_student_admission UNIQUE (institution_id, admission_no)
);

-- 9. Staff
CREATE TABLE IF NOT EXISTS staff (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  emp_id VARCHAR(128) NOT NULL,
  name VARCHAR(256) NOT NULL,
  role VARCHAR(64) NOT NULL,
  designation VARCHAR(128) NOT NULL,
  department VARCHAR(128) NOT NULL,
  phone VARCHAR(64) NOT NULL,
  email VARCHAR(256) NOT NULL,
  qualification VARCHAR(256),
  joining_date DATE NOT NULL,
  salary_basic NUMERIC DEFAULT 0.00,
  status VARCHAR(32) DEFAULT 'Active',
  photo_url TEXT,
  biometric_enrolled BOOLEAN DEFAULT FALSE,
  biometric_template_id VARCHAR(128),
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_staff_emp_id UNIQUE (institution_id, emp_id)
);

-- 10. Student Attendance
CREATE TABLE IF NOT EXISTS student_attendance (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  student_name VARCHAR(256) NOT NULL,
  class_grade VARCHAR(64) NOT NULL,
  section VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL,
  punch_time VARCHAR(128),
  verification_mode VARCHAR(64) DEFAULT 'MANUAL',
  remarks TEXT,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_attendance_record UNIQUE (institution_id, student_id, date)
);

-- 11. Biometric Punches
CREATE TABLE IF NOT EXISTS biometric_punches (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  device_id VARCHAR(128) NOT NULL,
  biometric_user_id VARCHAR(128) NOT NULL,
  user_type VARCHAR(32) NOT NULL,
  record_id VARCHAR(64),
  punch_time TIMESTAMP WITH TIME ZONE NOT NULL,
  punch_type VARCHAR(32) DEFAULT 'IN',
  quality_score INTEGER DEFAULT 95,
  raw_payload TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 12. Fee Payments
CREATE TABLE IF NOT EXISTS fee_payments (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  receipt_no VARCHAR(128) NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  student_name VARCHAR(256) NOT NULL,
  admission_no VARCHAR(128) NOT NULL,
  class_grade VARCHAR(64) NOT NULL,
  amount_paid NUMERIC NOT NULL,
  payment_mode VARCHAR(64) NOT NULL,
  payment_date DATE NOT NULL,
  transaction_ref VARCHAR(128),
  fee_heads_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  collected_by VARCHAR(128) NOT NULL,
  is_cancelled BOOLEAN DEFAULT FALSE,
  cancellation_reason TEXT,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_receipt_no UNIQUE (institution_id, receipt_no)
);

-- 13. Exams
CREATE TABLE IF NOT EXISTS exams (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name VARCHAR(256) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(32) DEFAULT 'Upcoming',
  applicable_classes JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 14. Exam Marks
CREATE TABLE IF NOT EXISTS exam_marks (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  exam_id VARCHAR(64) NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  subject_id VARCHAR(128) NOT NULL,
  marks_obtained NUMERIC NOT NULL,
  max_marks NUMERIC NOT NULL DEFAULT 100.00,
  grade VARCHAR(16),
  teacher_remarks TEXT,
  approved_by VARCHAR(128),
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_exam_student_subject UNIQUE (institution_id, exam_id, student_id, subject_id)
);

-- 15. Hall Tickets
CREATE TABLE IF NOT EXISTS hall_tickets (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  exam_id VARCHAR(64) NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  hall_ticket_no VARCHAR(128) NOT NULL,
  seat_number VARCHAR(64),
  exam_center VARCHAR(256) DEFAULT 'Campus Main Examination Hall',
  status VARCHAR(32) DEFAULT 'Generated',
  generated_by VARCHAR(128) NOT NULL,
  cancelled_reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_hall_ticket_exam_student UNIQUE (institution_id, exam_id, student_id)
);

-- 16. Certificates
CREATE TABLE IF NOT EXISTS certificates (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  certificate_no VARCHAR(128) NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  student_name VARCHAR(256) NOT NULL,
  class_grade VARCHAR(64) NOT NULL,
  section VARCHAR(32) NOT NULL,
  certificate_type VARCHAR(128) NOT NULL,
  academic_session VARCHAR(64) NOT NULL,
  issue_date DATE NOT NULL,
  issued_by VARCHAR(128) NOT NULL,
  status VARCHAR(32) DEFAULT 'Issued',
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_cert_no UNIQUE (institution_id, certificate_no)
);

-- 17. Staff Replacements
CREATE TABLE IF NOT EXISTS staff_replacements (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  original_staff_id VARCHAR(64) NOT NULL,
  replacement_staff_id VARCHAR(64) NOT NULL,
  date DATE NOT NULL,
  period_number INTEGER NOT NULL,
  time_range VARCHAR(64),
  class_grade VARCHAR(64) NOT NULL,
  section VARCHAR(32) NOT NULL,
  subject VARCHAR(128) NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(32) DEFAULT 'Pending',
  requested_by VARCHAR(128) NOT NULL,
  approved_by VARCHAR(128),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 18. Inventory Assets
CREATE TABLE IF NOT EXISTS inventory_assets (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  asset_code VARCHAR(128) NOT NULL,
  name VARCHAR(256) NOT NULL,
  category VARCHAR(128) NOT NULL,
  quantity INTEGER DEFAULT 1,
  unit VARCHAR(64) DEFAULT 'Units',
  purchase_cost NUMERIC DEFAULT 0.00,
  purchase_date DATE,
  supplier VARCHAR(256),
  location VARCHAR(256),
  department VARCHAR(128),
  custodian_staff_id VARCHAR(64),
  condition_status VARCHAR(64) DEFAULT 'Good',
  warranty_expiry DATE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_asset_code UNIQUE (institution_id, asset_code)
);

-- 19. WhatsApp Messages
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  recipient_phone VARCHAR(64) NOT NULL,
  recipient_name VARCHAR(256) NOT NULL,
  recipient_role VARCHAR(64) DEFAULT 'Parent',
  student_id VARCHAR(64),
  template_type VARCHAR(128) NOT NULL,
  message_content TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Queued',
  provider_id VARCHAR(128),
  error_message TEXT,
  retry_count INTEGER DEFAULT 0,
  sent_by VARCHAR(128) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  delivered_at TIMESTAMP WITH TIME ZONE
);

-- 20. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  action VARCHAR(128) NOT NULL,
  category VARCHAR(64) NOT NULL,
  actor_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(256) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  details TEXT NOT NULL,
  ip_address VARCHAR(64),
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 21. Sync Operations Log
CREATE TABLE IF NOT EXISTS sync_operations_log (
  operation_id VARCHAR(128) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  entity_type VARCHAR(64) NOT NULL,
  record_id VARCHAR(128) NOT NULL,
  action VARCHAR(32) NOT NULL,
  actor_id VARCHAR(64) NOT NULL,
  client_timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
  processed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  client_version INTEGER DEFAULT 1,
  server_version INTEGER DEFAULT 1,
  status VARCHAR(32) NOT NULL DEFAULT 'COMMITTED',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 22. Sync Conflicts
CREATE TABLE IF NOT EXISTS sync_conflicts (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  operation_id VARCHAR(128) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  record_id VARCHAR(128) NOT NULL,
  local_version JSONB NOT NULL,
  server_version JSONB,
  conflict_reason TEXT NOT NULL,
  resolution_status VARCHAR(32) DEFAULT 'PENDING',
  resolved_by VARCHAR(64),
  resolved_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_audit_inst ON user_audit_events(institution_id, timestamp DESC);
`;

let schemaBootstrapPromise: Promise<void> | null = null;

export async function runMigrations(force = false): Promise<void> {
  if (db.engine !== 'PostgreSQL') {
    return;
  }

  if (schemaBootstrapPromise && !force) {
    return schemaBootstrapPromise;
  }

  schemaBootstrapPromise = (async () => {
    try {
      if (!force) {
        const existing = await db.query(
          "SELECT to_regclass('public.users') AS users_tbl, to_regclass('public.user_sessions') AS sessions_tbl, to_regclass('public.sync_operations_log') AS sync_tbl"
        );
        if (existing[0]?.users_tbl && existing[0]?.sessions_tbl && existing[0]?.sync_tbl) {
          return;
        }
      }
      await db.query(COMPLETE_SCHEMA_DDL);
      if (force) {
        console.log('[Migrations] Verified all 22 PostgreSQL tables and constraints');
      }
    } catch (batchErr: any) {
      console.warn('[Migrations] Batch DDL warning, applying statements individually:', batchErr.message);
      const statements = COMPLETE_SCHEMA_DDL
        .split('\n')
        .filter(line => !line.trim().startsWith('--'))
        .join('\n')
        .split(';')
        .map(s => s.trim())
        .filter(Boolean);

      for (const stmt of statements) {
        try {
          await db.query(stmt);
        } catch (stmtErr: any) {
          console.warn('[Migrations] Statement warning:', stmtErr.message);
        }
      }
    }
  })();

  return schemaBootstrapPromise;
}
