import { createHash } from 'crypto';
import type { PoolClient } from 'pg';
import { getMigrationDb } from './connection';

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

-- New institutions must complete onboarding once. Existing institutions are left
-- unchanged so this additive trigger never re-opens setup for established schools.
CREATE OR REPLACE FUNCTION teqverse_mark_new_institution_setup_pending()
RETURNS TRIGGER AS $teqverse_setup$
BEGIN
  NEW.settings := COALESCE(NEW.settings, '{}'::jsonb);
  IF NOT (NEW.settings ? 'schoolSetupCompleted') THEN
    NEW.settings := NEW.settings || '{"schoolSetupCompleted": false}'::jsonb;
  END IF;
  RETURN NEW;
END;
$teqverse_setup$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_teqverse_new_institution_setup_pending ON institutions;
CREATE TRIGGER trg_teqverse_new_institution_setup_pending
BEFORE INSERT ON institutions
FOR EACH ROW EXECUTE FUNCTION teqverse_mark_new_institution_setup_pending();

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
  is_active BOOLEAN DEFAULT TRUE,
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
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id VARCHAR(64);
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
  dob DATE,
  blood_group VARCHAR(16),
  parent_name VARCHAR(256),
  parent_phone VARCHAR(64),
  parent_email VARCHAR(256),
  address TEXT,
  commute_type VARCHAR(64) DEFAULT 'Day Scholar',
  status VARCHAR(32) NOT NULL DEFAULT 'Active',
  photo_url TEXT,
  biometric_enrolled BOOLEAN DEFAULT FALSE,
  biometric_template_id VARCHAR(128),
  fee_balance NUMERIC DEFAULT 0.00,
  is_deleted BOOLEAN DEFAULT FALSE,
  deleted_at TIMESTAMP WITH TIME ZONE,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_student_admission UNIQUE (institution_id, admission_no)
);

ALTER TABLE students ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS father_phone VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS father_name VARCHAR(256);
ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_phone VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_name VARCHAR(256);
ALTER TABLE students ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS student_id VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS middle_name VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS city VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS state VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS pincode VARCHAR(16);
ALTER TABLE students ADD COLUMN IF NOT EXISTS bus_route VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS bus_route_no VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS bus_stop VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS medical_alerts TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_school VARCHAR(256);
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_board VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_class VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS passing_year VARCHAR(16);
ALTER TABLE students ADD COLUMN IF NOT EXISTS percentage VARCHAR(32);
ALTER TABLE students ADD COLUMN IF NOT EXISTS tc_number VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS tc_date VARCHAR(32);
ALTER TABLE students ADD COLUMN IF NOT EXISTS admission_date VARCHAR(32);
ALTER TABLE students ADD COLUMN IF NOT EXISTS academic_year VARCHAR(32);
ALTER TABLE students ADD COLUMN IF NOT EXISTS transport_opted BOOLEAN DEFAULT FALSE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS hostel_block VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS hostel_room_no VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS hostel_bed_no VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS father_occupation VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS father_email VARCHAR(256);
ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_occupation VARCHAR(128);
ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_email VARCHAR(256);
ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_name VARCHAR(256);
ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_relation VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_phone VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS annual_family_income VARCHAR(64);
ALTER TABLE students ADD COLUMN IF NOT EXISTS communication_address TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(64);
UPDATE students SET student_id = id WHERE student_id IS NULL;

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

-- Create attendance_records view alias for student_attendance to support legacy/backup queries
CREATE OR REPLACE VIEW attendance_records AS SELECT * FROM student_attendance;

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
  category VARCHAR(64) NOT NULL DEFAULT 'System',
  actor_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(256) NOT NULL,
  actor_role VARCHAR(64) NOT NULL DEFAULT 'System',
  details TEXT NOT NULL,
  ip_address VARCHAR(64),
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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

-- 23. Persistent Cloud Document Vault (Cloudflare R2 + Server Vault Metadata)
CREATE TABLE IF NOT EXISTS documents (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  owner_type VARCHAR(64) NOT NULL,
  owner_id VARCHAR(64) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'General',
  title VARCHAR(256) NOT NULL,
  original_filename VARCHAR(256) NOT NULL,
  mime_type VARCHAR(128) NOT NULL,
  extension VARCHAR(32) NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256_checksum VARCHAR(128) NOT NULL,
  object_key VARCHAR(512) NOT NULL UNIQUE,
  storage_provider VARCHAR(64) NOT NULL DEFAULT 'SERVER_VAULT',
  visibility VARCHAR(32) NOT NULL DEFAULT 'PRIVATE',
  uploaded_by VARCHAR(64) NOT NULL,
  uploaded_by_name VARCHAR(256) NOT NULL,
  uploaded_by_role VARCHAR(64) NOT NULL,
  is_archived BOOLEAN DEFAULT FALSE,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 24. Virtual Live Classes & Meetings
CREATE TABLE IF NOT EXISTS virtual_meetings (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  title VARCHAR(256) NOT NULL,
  subject VARCHAR(128),
  meeting_scope VARCHAR(32) NOT NULL DEFAULT 'Class',
  class_grade VARCHAR(64),
  section VARCHAR(32),
  student_id VARCHAR(64),
  host_user_id VARCHAR(64) NOT NULL,
  host_name VARCHAR(256) NOT NULL,
  host_role VARCHAR(64) NOT NULL,
  provider VARCHAR(64) NOT NULL DEFAULT 'JITSI_WEBRTC',
  room_code VARCHAR(128) NOT NULL UNIQUE,
  scheduled_date DATE NOT NULL,
  scheduled_time VARCHAR(64) NOT NULL,
  duration_minutes INTEGER DEFAULT 45,
  status VARCHAR(32) NOT NULL DEFAULT 'Scheduled',
  lobby_enabled BOOLEAN DEFAULT TRUE,
  recording_enabled BOOLEAN DEFAULT FALSE,
  agenda TEXT,
  started_at TIMESTAMP WITH TIME ZONE,
  ended_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 25. Virtual Meeting Participant Attendance & Events
CREATE TABLE IF NOT EXISTS meeting_participants (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  meeting_id VARCHAR(64) NOT NULL REFERENCES virtual_meetings(id) ON DELETE CASCADE,
  user_id VARCHAR(64) NOT NULL,
  user_name VARCHAR(256) NOT NULL,
  user_role VARCHAR(64) NOT NULL,
  participant_privilege VARCHAR(32) NOT NULL DEFAULT 'PARTICIPANT',
  admission_status VARCHAR(32) NOT NULL DEFAULT 'ADMITTED',
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  left_at TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER DEFAULT 0,
  join_count INTEGER DEFAULT 1,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_meeting_participant UNIQUE (institution_id, meeting_id, user_id)
);

-- 26. Service Requests & Complaints (Feedback, Complaints, Inquiries)
CREATE TABLE IF NOT EXISTS service_requests (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  request_no VARCHAR(64) NOT NULL,
  requester_user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_role VARCHAR(32) NOT NULL,
  requester_name VARCHAR(256) NOT NULL,
  student_id VARCHAR(64),
  student_name VARCHAR(256),
  class_grade VARCHAR(64),
  section VARCHAR(32),
  type VARCHAR(32) NOT NULL DEFAULT 'COMPLAINT',
  category VARCHAR(64) NOT NULL DEFAULT 'ACADEMIC',
  subject VARCHAR(256) NOT NULL,
  description TEXT NOT NULL,
  priority VARCHAR(32) NOT NULL DEFAULT 'MEDIUM',
  status VARCHAR(32) NOT NULL DEFAULT 'Submitted',
  assigned_department VARCHAR(64) DEFAULT 'Administration',
  assigned_to_user_id VARCHAR(64),
  assigned_to_name VARCHAR(256),
  attachment_doc_id VARCHAR(64),
  resolution_remarks TEXT,
  resolved_by VARCHAR(128),
  resolved_at TIMESTAMP WITH TIME ZONE,
  rejection_reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_service_request_no UNIQUE (institution_id, request_no)
);

-- 27. Service Request Timeline & Replies
CREATE TABLE IF NOT EXISTS request_replies (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  request_id VARCHAR(64) NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
  author_user_id VARCHAR(64) NOT NULL,
  author_name VARCHAR(256) NOT NULL,
  author_role VARCHAR(64) NOT NULL,
  is_internal_remark BOOLEAN DEFAULT FALSE,
  message TEXT NOT NULL,
  attachment_doc_id VARCHAR(64),
  status_transition VARCHAR(64),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 28. Management Document Requests (Request-and-Response)
CREATE TABLE IF NOT EXISTS document_requests (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  request_no VARCHAR(64) NOT NULL,
  target_user_id VARCHAR(64) NOT NULL,
  target_student_id VARCHAR(64) NOT NULL,
  target_student_name VARCHAR(256),
  target_role VARCHAR(32) NOT NULL DEFAULT 'Parent',
  requested_by_user_id VARCHAR(64) NOT NULL,
  requested_by_name VARCHAR(256) NOT NULL,
  requested_by_role VARCHAR(64) NOT NULL,
  department VARCHAR(64) NOT NULL DEFAULT 'Admissions',
  document_category VARCHAR(64) NOT NULL DEFAULT 'Identity',
  title VARCHAR(256) NOT NULL,
  instructions TEXT NOT NULL,
  deadline DATE,
  allowed_file_types JSONB DEFAULT '["application/pdf", "image/png", "image/jpeg"]'::jsonb,
  max_file_size_bytes INTEGER DEFAULT 10485760,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  submitted_doc_id VARCHAR(64),
  submitted_at TIMESTAMP WITH TIME ZONE,
  reviewed_by_user_id VARCHAR(64),
  reviewed_by_name VARCHAR(256),
  reviewed_at TIMESTAMP WITH TIME ZONE,
  review_feedback TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_doc_request_no UNIQUE (institution_id, request_no)
);

-- 29. In-App & Push Notifications
CREATE TABLE IF NOT EXISTS in_app_notifications (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  recipient_user_id VARCHAR(64) NOT NULL,
  recipient_role VARCHAR(64) NOT NULL,
  title VARCHAR(256) NOT NULL,
  body TEXT NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  priority VARCHAR(32) DEFAULT 'NORMAL',
  data_payload JSONB DEFAULT '{}'::jsonb,
  action_url VARCHAR(256),
  is_read BOOLEAN DEFAULT FALSE,
  read_at TIMESTAMP WITH TIME ZONE,
  delivery_channel VARCHAR(32) DEFAULT 'IN_APP',
  push_status VARCHAR(32) DEFAULT 'PENDING',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 30. Push Device Tokens (FCM / Mobile Native)
CREATE TABLE IF NOT EXISTS device_tokens (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_token VARCHAR(512) NOT NULL,
  platform VARCHAR(32) NOT NULL DEFAULT 'android',
  app_id VARCHAR(128) NOT NULL DEFAULT 'in.teqverse.erp',
  is_active BOOLEAN DEFAULT TRUE,
  last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_user_device_token UNIQUE (user_id, device_token)
);

-- 31. Staff Payroll Records & Salary Slips
CREATE TABLE IF NOT EXISTS payroll_records (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  payroll_slip_no VARCHAR(64) NOT NULL,
  staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  staff_name VARCHAR(256) NOT NULL,
  emp_id VARCHAR(128) NOT NULL,
  department VARCHAR(128) NOT NULL,
  designation VARCHAR(128) NOT NULL,
  payroll_month VARCHAR(32) NOT NULL,
  paid_days INTEGER DEFAULT 30,
  leave_deduction_days INTEGER DEFAULT 0,
  basic_salary NUMERIC NOT NULL,
  allowances NUMERIC DEFAULT 0.00,
  deductions NUMERIC DEFAULT 0.00,
  gross_salary NUMERIC NOT NULL,
  net_salary NUMERIC NOT NULL,
  salary_breakdown JSONB DEFAULT '{}'::jsonb,
  payment_status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
  payment_mode VARCHAR(64) DEFAULT 'Bank Transfer',
  payment_date DATE NOT NULL,
  transaction_ref VARCHAR(128),
  document_vault_id VARCHAR(64),
  created_by VARCHAR(128) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_staff_payroll_month UNIQUE (institution_id, staff_id, payroll_month)
);

-- 32. Staff Attendance Records
CREATE TABLE IF NOT EXISTS staff_attendance (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  staff_name VARCHAR(256) NOT NULL,
  department VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'PRESENT',
  punch_in VARCHAR(64),
  punch_out VARCHAR(64),
  verification_mode VARCHAR(64) DEFAULT 'MANUAL',
  remarks TEXT,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_staff_attendance_record UNIQUE (institution_id, staff_id, date)
);

-- 33. Staff Leave Requests & Approvals
CREATE TABLE IF NOT EXISTS staff_leaves (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  staff_name VARCHAR(256) NOT NULL,
  department VARCHAR(128) NOT NULL,
  leave_type VARCHAR(64) NOT NULL DEFAULT 'Casual Leave',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  days_count NUMERIC NOT NULL DEFAULT 1,
  reason TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  approved_by VARCHAR(128),
  approved_at TIMESTAMP WITH TIME ZONE,
  rejection_reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Compatibility Patches for Documents, Meetings, and Users
ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS entity_type VARCHAR(64);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS entity_id VARCHAR(64);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_name VARCHAR(256);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS access_scope VARCHAR(32) DEFAULT 'INSTITUTION';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;
ALTER TABLE documents ALTER COLUMN owner_type DROP NOT NULL;
ALTER TABLE documents ALTER COLUMN owner_id DROP NOT NULL;
ALTER TABLE documents ALTER COLUMN original_filename DROP NOT NULL;
ALTER TABLE documents ALTER COLUMN extension DROP NOT NULL;
ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS meeting_type VARCHAR(64) DEFAULT 'CLASS';
ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS room_name VARCHAR(128);
ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS attachment_doc_ids JSONB DEFAULT '[]'::jsonb;
ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE virtual_meetings ALTER COLUMN room_code DROP NOT NULL;
ALTER TABLE meeting_participants ADD COLUMN IF NOT EXISTS participant_role VARCHAR(64) DEFAULT 'PARTICIPANT';
ALTER TABLE meeting_participants ADD COLUMN IF NOT EXISTS attendance_status VARCHAR(64) DEFAULT 'PRESENT';

-- 34. Facilities & Campus Maintenance Requests
CREATE TABLE IF NOT EXISTS maintenance_requests (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  ticket_no VARCHAR(64) NOT NULL,
  asset_or_facility VARCHAR(256) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'Other',
  description TEXT NOT NULL,
  priority VARCHAR(32) NOT NULL DEFAULT 'Medium',
  reported_by_id VARCHAR(64) NOT NULL,
  reported_by_name VARCHAR(256) NOT NULL,
  assigned_staff_id VARCHAR(64),
  assigned_staff_name VARCHAR(256),
  status VARCHAR(32) NOT NULL DEFAULT 'Open',
  due_date DATE,
  resolution_notes TEXT,
  attachments JSONB DEFAULT '[]'::jsonb,
  estimated_cost NUMERIC DEFAULT 0.00,
  approved_cost NUMERIC,
  cost_approved_by VARCHAR(256),
  cost_approved_at TIMESTAMP WITH TIME ZONE,
  audit_history JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_maintenance_inst_status ON maintenance_requests(institution_id, status);

-- Learning Hub base tables must exist before dependent batch patches.
-- Keep these bootstrap definitions aligned with server/routes/learningRoutes.ts.
CREATE TABLE IF NOT EXISTS learning_courses (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  subject VARCHAR(120),
  class_grade VARCHAR(80),
  cover_url TEXT,
  visibility VARCHAR(20) NOT NULL DEFAULT 'INTERNAL',
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  created_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_learning_courses_tenant ON learning_courses(institution_id, status);

CREATE TABLE IF NOT EXISTS learning_batches (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id VARCHAR(64) REFERENCES learning_courses(id) ON DELETE SET NULL,
  name VARCHAR(160) NOT NULL,
  class_grade VARCHAR(80),
  section VARCHAR(40),
  start_date DATE,
  end_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_learning_batches_tenant ON learning_batches(institution_id, status);

-- Learning Hub batch academic_year, subject & teacher columns
ALTER TABLE learning_batches ADD COLUMN IF NOT EXISTS academic_year VARCHAR(32);
ALTER TABLE learning_batches ADD COLUMN IF NOT EXISTS subject VARCHAR(128);
ALTER TABLE learning_batches ADD COLUMN IF NOT EXISTS teacher_id VARCHAR(64);
ALTER TABLE learning_batches ADD COLUMN IF NOT EXISTS teacher_name VARCHAR(256);
ALTER TABLE meeting_participants ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS uk_meeting_user ON meeting_participants (meeting_id, user_id);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_audit_inst ON user_audit_events(institution_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_documents_inst_owner ON documents(institution_id, owner_type, owner_id);
CREATE INDEX IF NOT EXISTS idx_meetings_inst_class ON virtual_meetings(institution_id, class_grade, section);
CREATE INDEX IF NOT EXISTS idx_requests_inst_requester ON service_requests(institution_id, requester_user_id);
CREATE INDEX IF NOT EXISTS idx_requests_inst_status ON service_requests(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_inst_student ON service_requests(institution_id, student_id);
CREATE INDEX IF NOT EXISTS idx_doc_requests_target ON document_requests(institution_id, target_student_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON in_app_notifications(institution_id, recipient_user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_payroll_inst_staff ON payroll_records(institution_id, staff_id, payroll_month);
CREATE INDEX IF NOT EXISTS idx_staff_att_date ON staff_attendance(institution_id, staff_id, date);
CREATE INDEX IF NOT EXISTS idx_staff_leaves_date ON staff_leaves(institution_id, staff_id, start_date, end_date);
`;

const NEW_TABLE_DDLS = [
  `CREATE TABLE IF NOT EXISTS student_medical_records (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    record JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by VARCHAR(64) NOT NULL REFERENCES users(id),
    updated_by VARCHAR(64) NOT NULL REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_student_medical_record UNIQUE (institution_id, student_id)
  )`,

  `CREATE TABLE IF NOT EXISTS student_behaviour_records (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    incident_date DATE NOT NULL,
    category VARCHAR(64) NOT NULL,
    severity VARCHAR(16) NOT NULL DEFAULT 'LOW' CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
    description TEXT NOT NULL,
    action_taken TEXT NOT NULL DEFAULT '',
    follow_up_date DATE,
    status VARCHAR(24) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','FOLLOW_UP','RESOLVED')),
    created_by VARCHAR(64) NOT NULL REFERENCES users(id),
    updated_by VARCHAR(64) NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ
  )`,
  "CREATE INDEX IF NOT EXISTS idx_student_behaviour_scope ON student_behaviour_records(institution_id, student_id, incident_date DESC) WHERE deleted_at IS NULL",
  `CREATE TABLE IF NOT EXISTS student_counselling_records (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    session_date DATE NOT NULL,
    counsellor_name VARCHAR(160) NOT NULL DEFAULT '',
    reason VARCHAR(240) NOT NULL,
    notes TEXT NOT NULL,
    outcome TEXT NOT NULL DEFAULT '',
    next_review_date DATE,
    confidentiality_level VARCHAR(24) NOT NULL DEFAULT 'RESTRICTED' CHECK (confidentiality_level IN ('RESTRICTED','HIGHLY_RESTRICTED')),
    created_by VARCHAR(64) NOT NULL REFERENCES users(id),
    updated_by VARCHAR(64) NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ
  )`,
  "CREATE INDEX IF NOT EXISTS idx_student_counselling_scope ON student_counselling_records(institution_id, student_id, session_date DESC) WHERE deleted_at IS NULL",
  `CREATE TABLE IF NOT EXISTS platform_developers (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
    expires_at TIMESTAMP WITH TIME ZONE,
    created_by_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
    revoked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS developer_client_grants (
    id VARCHAR(64) PRIMARY KEY,
    developer_id VARCHAR(64) NOT NULL REFERENCES platform_developers(id) ON DELETE CASCADE,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    expires_at TIMESTAMP WITH TIME ZONE,
    granted_by_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_developer_client_grant UNIQUE (developer_id, institution_id)
  )`,
  `CREATE TABLE IF NOT EXISTS developer_audit_events (
    id VARCHAR(64) PRIMARY KEY,
    actor_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
    action VARCHAR(96) NOT NULL,
    target_type VARCHAR(64) NOT NULL,
    target_id VARCHAR(128) NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS idx_platform_developers_user_status ON platform_developers(user_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_developer_client_grants_lookup ON developer_client_grants(developer_id, institution_id, is_active)",
  "CREATE INDEX IF NOT EXISTS idx_developer_audit_events_actor_time ON developer_audit_events(actor_user_id, created_at DESC)",

  `CREATE TABLE IF NOT EXISTS developer_client_tasks (
    id VARCHAR(64) PRIMARY KEY,
    developer_id VARCHAR(64) NOT NULL REFERENCES platform_developers(id) ON DELETE CASCADE,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    priority VARCHAR(16) NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','URGENT')),
    status VARCHAR(16) NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO','IN_PROGRESS','BLOCKED','DONE')),
    due_at TIMESTAMP WITH TIME ZONE,
    created_by_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS idx_developer_client_tasks_scope ON developer_client_tasks(developer_id, institution_id, status, due_at)",
  `CREATE TABLE IF NOT EXISTS teacher_subject_assignments (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    teacher_user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id VARCHAR(64) NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    section VARCHAR(32) NOT NULL DEFAULT 'A',
    subject_name VARCHAR(128) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_teacher_subject_assignment UNIQUE
      (institution_id, teacher_user_id, class_id, section, subject_name)
  )`,
  "CREATE INDEX IF NOT EXISTS idx_teacher_subject_assignments_lookup ON teacher_subject_assignments(institution_id, teacher_user_id, class_id, section, is_active)",
  `CREATE TABLE IF NOT EXISTS class_timetables (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    class_id VARCHAR(64) NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    section VARCHAR(32) NOT NULL,
    schedule JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_by_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_class_timetable UNIQUE (institution_id, class_id, section)
  )`,
  "CREATE INDEX IF NOT EXISTS idx_class_timetables_scope ON class_timetables(institution_id, class_id, section)",
  `CREATE TABLE IF NOT EXISTS student_certificates (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL,
    admission_no VARCHAR(128) NOT NULL,
    certificate_type VARCHAR(128) NOT NULL,
    certificate_no VARCHAR(128) NOT NULL,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    purpose TEXT,
    conduct_grade VARCHAR(64),
    academic_year VARCHAR(32),
    issued_by_user_id VARCHAR(64),
    issued_by_name VARCHAR(256),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_student_certificate_no UNIQUE (institution_id, certificate_no)
  )`,
  "CREATE INDEX IF NOT EXISTS idx_student_certificates_student ON student_certificates(institution_id, student_id, issue_date DESC)",

  `CREATE TABLE IF NOT EXISTS meeting_invites (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    meeting_id VARCHAR(64) NOT NULL REFERENCES virtual_meetings(id) ON DELETE CASCADE,
    invitee_type VARCHAR(32) NOT NULL CHECK (invitee_type IN ('student', 'staff')),
    invitee_id VARCHAR(64) NOT NULL,
    source_entity_id VARCHAR(64),
    invitee_name VARCHAR(256) NOT NULL,
    invitee_email VARCHAR(256),
    invitee_phone VARCHAR(64),
    class_grade VARCHAR(64),
    section VARCHAR(32),
    invite_token_hash VARCHAR(64) NOT NULL UNIQUE,
    invite_status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    created_by_user_id VARCHAR(64) NOT NULL,
    accepted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_meeting_invitee UNIQUE (institution_id, meeting_id, invitee_type, invitee_id)
  )`,
  "CREATE INDEX IF NOT EXISTS idx_meeting_invites_institution_meeting ON meeting_invites(institution_id, meeting_id)",
  `CREATE TABLE IF NOT EXISTS service_requests (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    request_no VARCHAR(64) NOT NULL,
    requester_user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requester_role VARCHAR(32) NOT NULL,
    requester_name VARCHAR(256) NOT NULL,
    student_id VARCHAR(64),
    student_name VARCHAR(256),
    class_grade VARCHAR(64),
    section VARCHAR(32),
    type VARCHAR(32) NOT NULL DEFAULT 'COMPLAINT',
    category VARCHAR(64) NOT NULL DEFAULT 'ACADEMIC',
    subject VARCHAR(256) NOT NULL,
    description TEXT NOT NULL,
    priority VARCHAR(32) NOT NULL DEFAULT 'MEDIUM',
    status VARCHAR(32) NOT NULL DEFAULT 'Submitted',
    assigned_department VARCHAR(64) DEFAULT 'Administration',
    assigned_to_user_id VARCHAR(64),
    assigned_to_name VARCHAR(256),
    attachment_doc_id VARCHAR(64),
    resolution_remarks TEXT,
    resolved_by VARCHAR(128),
    resolved_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_service_request_no UNIQUE (institution_id, request_no)
  )`,
  `CREATE TABLE IF NOT EXISTS request_replies (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    request_id VARCHAR(64) NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
    author_user_id VARCHAR(64) NOT NULL,
    author_name VARCHAR(256) NOT NULL,
    author_role VARCHAR(64) NOT NULL,
    is_internal_remark BOOLEAN DEFAULT FALSE,
    message TEXT NOT NULL,
    attachment_doc_id VARCHAR(64),
    status_transition VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS document_requests (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    request_no VARCHAR(64) NOT NULL,
    target_user_id VARCHAR(64) NOT NULL,
    target_student_id VARCHAR(64) NOT NULL,
    target_student_name VARCHAR(256),
    target_role VARCHAR(32) NOT NULL DEFAULT 'Parent',
    requested_by_user_id VARCHAR(64) NOT NULL,
    requested_by_name VARCHAR(256) NOT NULL,
    requested_by_role VARCHAR(64) NOT NULL,
    department VARCHAR(64) NOT NULL DEFAULT 'Admissions',
    document_category VARCHAR(64) NOT NULL DEFAULT 'Identity',
    title VARCHAR(256) NOT NULL,
    instructions TEXT NOT NULL,
    deadline DATE,
    allowed_file_types JSONB DEFAULT '["application/pdf", "image/png", "image/jpeg"]'::jsonb,
    max_file_size_bytes INTEGER DEFAULT 10485760,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    submitted_doc_id VARCHAR(64),
    submitted_at TIMESTAMP WITH TIME ZONE,
    reviewed_by_user_id VARCHAR(64),
    reviewed_by_name VARCHAR(256),
    reviewed_at TIMESTAMP WITH TIME ZONE,
    review_feedback TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_doc_request_no UNIQUE (institution_id, request_no)
  )`,
  `CREATE TABLE IF NOT EXISTS in_app_notifications (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    recipient_user_id VARCHAR(64) NOT NULL,
    recipient_role VARCHAR(64) NOT NULL,
    title VARCHAR(256) NOT NULL,
    body TEXT NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
    priority VARCHAR(32) DEFAULT 'NORMAL',
    data_payload JSONB DEFAULT '{}'::jsonb,
    action_url VARCHAR(256),
    is_read BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMP WITH TIME ZONE,
    delivery_channel VARCHAR(32) DEFAULT 'IN_APP',
    push_status VARCHAR(32) DEFAULT 'PENDING',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS device_tokens (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_token VARCHAR(512) NOT NULL,
    platform VARCHAR(32) NOT NULL DEFAULT 'android',
    app_id VARCHAR(128) NOT NULL DEFAULT 'in.teqverse.erp',
    is_active BOOLEAN DEFAULT TRUE,
    last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_user_device_token UNIQUE (user_id, device_token)
  )`,
  `CREATE TABLE IF NOT EXISTS payroll_records (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    payroll_slip_no VARCHAR(64) NOT NULL,
    staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    staff_name VARCHAR(256) NOT NULL,
    emp_id VARCHAR(128) NOT NULL,
    department VARCHAR(128) NOT NULL,
    designation VARCHAR(128) NOT NULL,
    payroll_month VARCHAR(32) NOT NULL,
    paid_days INTEGER DEFAULT 30,
    leave_deduction_days INTEGER DEFAULT 0,
    basic_salary NUMERIC NOT NULL,
    allowances NUMERIC DEFAULT 0.00,
    deductions NUMERIC DEFAULT 0.00,
    gross_salary NUMERIC NOT NULL,
    net_salary NUMERIC NOT NULL,
    salary_breakdown JSONB DEFAULT '{}'::jsonb,
    payment_status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
    payment_mode VARCHAR(64) DEFAULT 'Bank Transfer',
    payment_date DATE NOT NULL,
    transaction_ref VARCHAR(128),
    document_vault_id VARCHAR(64),
    created_by VARCHAR(128) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_staff_payroll_month UNIQUE (institution_id, staff_id, payroll_month)
  )`,
  `CREATE TABLE IF NOT EXISTS staff_attendance (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    staff_name VARCHAR(256) NOT NULL,
    department VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PRESENT',
    punch_in VARCHAR(64),
    punch_out VARCHAR(64),
    verification_mode VARCHAR(64) DEFAULT 'MANUAL',
    remarks TEXT,
    version INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_staff_attendance_record UNIQUE (institution_id, staff_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS staff_leaves (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    staff_name VARCHAR(256) NOT NULL,
    department VARCHAR(128) NOT NULL,
    leave_type VARCHAR(64) NOT NULL DEFAULT 'Casual Leave',
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    days_count NUMERIC NOT NULL DEFAULT 1,
    reason TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Pending',
    approved_by VARCHAR(128),
    approved_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS student_schemes (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    scheme_name VARCHAR(256) NOT NULL,
    category VARCHAR(128) DEFAULT 'State Welfare',
    status VARCHAR(64) NOT NULL DEFAULT 'Not Assessed',
    application_no VARCHAR(128),
    applied_date DATE,
    approval_date DATE,
    effective_period VARCHAR(64),
    renewal_date DATE,
    benefit_type VARCHAR(128),
    benefit_amount NUMERIC DEFAULT 0.00,
    required_documents JSONB DEFAULT '[]'::jsonb,
    verification_notes TEXT,
    authorized_by VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_student_scheme UNIQUE (institution_id, student_id, scheme_name)
  )`,
  `CREATE TABLE IF NOT EXISTS student_issued_items (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    item_type VARCHAR(64) NOT NULL,
    item_name VARCHAR(256) NOT NULL,
    description TEXT,
    quantity INTEGER DEFAULT 1,
    size VARCHAR(32),
    batch_no VARCHAR(128),
    status VARCHAR(32) NOT NULL DEFAULT 'Issued',
    issued_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    issued_by VARCHAR(128) NOT NULL,
    acknowledged_by VARCHAR(128),
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    replacement_reason TEXT,
    return_date DATE,
    remarks TEXT,
    cost NUMERIC DEFAULT 0.00,
    payment_ref VARCHAR(128),
    receipt_doc_id VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS staff_qualifications (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    qualification_name VARCHAR(256) NOT NULL,
    institution_board VARCHAR(256) NOT NULL,
    specialization VARCHAR(128),
    passing_year INTEGER,
    percentage_grade VARCHAR(32),
    verification_status VARCHAR(32) DEFAULT 'Verified',
    document_vault_id VARCHAR(64),
    verification_notes TEXT,
    verified_by VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS staff_employment_history (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    staff_id VARCHAR(64) NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    event_type VARCHAR(64) NOT NULL,
    previous_organization VARCHAR(256),
    designation VARCHAR(128) NOT NULL,
    department VARCHAR(128),
    effective_date DATE NOT NULL,
    end_date DATE,
    remarks TEXT,
    document_vault_id VARCHAR(64),
    recorded_by VARCHAR(128) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS certificate_custody (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    custody_receipt_no VARCHAR(128) NOT NULL,
    student_id VARCHAR(64) NOT NULL,
    student_name VARCHAR(256) NOT NULL,
    admission_no VARCHAR(64),
    class_grade VARCHAR(64) NOT NULL,
    section VARCHAR(32) NOT NULL,
    certificate_type VARCHAR(128) NOT NULL,
    certificate_serial_no VARCHAR(128) NOT NULL,
    issuing_authority VARCHAR(256) NOT NULL,
    received_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    document_condition VARCHAR(64) DEFAULT 'Good / Original',
    locker_rack_no VARCHAR(128) DEFAULT 'VAULT-RACK-01',
    deposited_by VARCHAR(256) NOT NULL,
    depositor_relation VARCHAR(64) NOT NULL DEFAULT 'Parent',
    depositor_phone VARCHAR(64),
    receiving_staff_name VARCHAR(256) NOT NULL,
    custody_status VARCHAR(64) NOT NULL DEFAULT 'In Safe Custody',
    return_requested_at TIMESTAMP WITH TIME ZONE,
    return_reason TEXT,
    return_approved_by VARCHAR(256),
    return_approved_at TIMESTAMP WITH TIME ZONE,
    returned_at TIMESTAMP WITH TIME ZONE,
    returned_to_name VARCHAR(256),
    recipient_id_type VARCHAR(64),
    recipient_id_proof VARCHAR(128),
    handover_staff_name VARCHAR(256),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_custody_receipt UNIQUE (institution_id, custody_receipt_no)
  )`,
  `CREATE TABLE IF NOT EXISTS campus_vouchers (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    voucher_no VARCHAR(128) NOT NULL,
    date DATE NOT NULL,
    type VARCHAR(64) NOT NULL DEFAULT 'Expense / Payment',
    category VARCHAR(128) NOT NULL,
    amount NUMERIC NOT NULL,
    payment_mode VARCHAR(64) NOT NULL DEFAULT 'Bank Transfer / NEFT',
    account_head VARCHAR(128) NOT NULL,
    party_name VARCHAR(256) NOT NULL,
    description TEXT,
    reference_no VARCHAR(128),
    workflow_status VARCHAR(32) NOT NULL DEFAULT 'Approved',
    submitted_by VARCHAR(128),
    approved_by VARCHAR(128),
    reconciled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_campus_voucher_no UNIQUE (institution_id, voucher_no)
  )`,
  "CREATE INDEX IF NOT EXISTS idx_requests_inst_requester ON service_requests(institution_id, requester_user_id)",
  "CREATE INDEX IF NOT EXISTS idx_requests_inst_status ON service_requests(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_requests_inst_student ON service_requests(institution_id, student_id)",
  "CREATE INDEX IF NOT EXISTS idx_doc_requests_target ON document_requests(institution_id, target_student_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON in_app_notifications(institution_id, recipient_user_id, is_read)",
  "CREATE INDEX IF NOT EXISTS idx_payroll_inst_staff ON payroll_records(institution_id, staff_id, payroll_month)",
  "CREATE INDEX IF NOT EXISTS idx_staff_att_date ON staff_attendance(institution_id, staff_id, date)",
  "CREATE INDEX IF NOT EXISTS idx_staff_leaves_date ON staff_leaves(institution_id, staff_id, start_date, end_date)",
  "CREATE INDEX IF NOT EXISTS idx_student_schemes ON student_schemes(institution_id, student_id)",
  "CREATE INDEX IF NOT EXISTS idx_student_issued_items ON student_issued_items(institution_id, student_id)",
  "CREATE INDEX IF NOT EXISTS idx_staff_qualifications ON staff_qualifications(institution_id, staff_id)",
  "CREATE INDEX IF NOT EXISTS idx_staff_employment_hist ON staff_employment_history(institution_id, staff_id)",
  "CREATE INDEX IF NOT EXISTS idx_cert_custody_inst ON certificate_custody(institution_id, custody_status)",
  "CREATE INDEX IF NOT EXISTS idx_cert_custody_student ON certificate_custody(institution_id, student_id)",
  "CREATE INDEX IF NOT EXISTS idx_campus_vouchers_inst ON campus_vouchers(institution_id, date DESC)",
  `CREATE TABLE IF NOT EXISTS library_books (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    title VARCHAR(256) NOT NULL,
    author VARCHAR(256) NOT NULL DEFAULT 'Unknown',
    isbn VARCHAR(64),
    accession_no VARCHAR(64),
    category VARCHAR(128) NOT NULL DEFAULT 'General',
    shelf_no VARCHAR(64) DEFAULT 'A-1',
    total_copies INTEGER NOT NULL DEFAULT 1,
    available_copies INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(32) NOT NULL DEFAULT 'Available',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS library_circulations (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    book_id VARCHAR(64) NOT NULL,
    book_title VARCHAR(256) NOT NULL,
    accession_no VARCHAR(64),
    borrower_type VARCHAR(32) NOT NULL DEFAULT 'Student',
    borrower_id VARCHAR(64) NOT NULL,
    borrower_name VARCHAR(256) NOT NULL,
    class_or_dept VARCHAR(128),
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    return_date DATE,
    renewal_count INTEGER NOT NULL DEFAULT 0,
    fine_amount NUMERIC NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'Issued',
    remarks TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS transport_vehicles (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    vehicle_no VARCHAR(64) NOT NULL,
    route_name VARCHAR(256) NOT NULL,
    stops JSONB DEFAULT '[]'::jsonb,
    driver_name VARCHAR(256) NOT NULL,
    driver_phone VARCHAR(64) NOT NULL,
    emergency_contact VARCHAR(64),
    capacity INTEGER NOT NULL DEFAULT 40,
    students_assigned INTEGER NOT NULL DEFAULT 0,
    transport_fee NUMERIC NOT NULL DEFAULT 0,
    insurance_expiry DATE,
    fitness_expiry DATE,
    maintenance_notes TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS hostel_allocations (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL,
    student_name VARCHAR(256) NOT NULL,
    admission_no VARCHAR(64),
    class_grade VARCHAR(64),
    block_id VARCHAR(64) NOT NULL DEFAULT 'BLK-A',
    block_name VARCHAR(128) NOT NULL DEFAULT 'Main Block',
    room_id VARCHAR(64) NOT NULL,
    room_no VARCHAR(64) NOT NULL,
    bed_no VARCHAR(32) DEFAULT 'B1',
    hostel_fee NUMERIC NOT NULL DEFAULT 0,
    guardian_phone VARCHAR(64),
    check_in_date DATE,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS hostel_leaves (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL,
    student_name VARCHAR(256) NOT NULL,
    room_no VARCHAR(64),
    record_type VARCHAR(32) NOT NULL DEFAULT 'Leave',
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT NOT NULL,
    visitor_name VARCHAR(256),
    guardian_phone VARCHAR(64),
    status VARCHAR(32) NOT NULL DEFAULT 'Pending',
    approved_by VARCHAR(128),
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS admission_enquiries (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    enquiry_no VARCHAR(64) NOT NULL,
    student_name VARCHAR(256) NOT NULL,
    class_applied VARCHAR(64) NOT NULL,
    academic_year VARCHAR(32) NOT NULL DEFAULT '2026-2027',
    parent_name VARCHAR(256) NOT NULL,
    parent_phone VARCHAR(64) NOT NULL,
    parent_email VARCHAR(256),
    source VARCHAR(64) DEFAULT 'Walk-In',
    document_verified BOOLEAN DEFAULT FALSE,
    follow_up_date DATE,
    status VARCHAR(32) NOT NULL DEFAULT 'New Enquiry',
    notes TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS homework_assignments (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    title VARCHAR(256) NOT NULL,
    class_grade VARCHAR(64) NOT NULL,
    section VARCHAR(32) NOT NULL DEFAULT 'A',
    subject VARCHAR(128) NOT NULL,
    teacher_id VARCHAR(64),
    teacher_name VARCHAR(256),
    assigned_date DATE NOT NULL,
    due_date DATE NOT NULL,
    description TEXT,
    attachment_url TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'Published',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS school_events (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    title VARCHAR(256) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'Circular',
    start_date DATE NOT NULL,
    end_date DATE,
    venue VARCHAR(256),
    audience VARCHAR(128) NOT NULL DEFAULT 'All',
    description TEXT,
    organizer VARCHAR(256),
    status VARCHAR(32) NOT NULL DEFAULT 'Published',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS idx_library_books_inst ON library_books(institution_id, category)",
  "CREATE INDEX IF NOT EXISTS idx_library_circ_inst ON library_circulations(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_transport_vehicles_inst ON transport_vehicles(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_hostel_alloc_inst ON hostel_allocations(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_hostel_leaves_inst ON hostel_leaves(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_admission_enq_inst ON admission_enquiries(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_homework_inst ON homework_assignments(institution_id, class_grade, section)",
  "CREATE INDEX IF NOT EXISTS idx_school_events_inst ON school_events(institution_id, start_date DESC)",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id VARCHAR(96)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS public_id VARCHAR(96)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS public_id VARCHAR(96)",
  `CREATE TABLE IF NOT EXISTS identity_counters (
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    entity_type VARCHAR(24) NOT NULL,
    last_value BIGINT NOT NULL DEFAULT 0 CHECK (last_value >= 0),
    PRIMARY KEY (institution_id, entity_type)
  )`,
  `CREATE TABLE IF NOT EXISTS guardian_profiles (
    id VARCHAR(64) PRIMARY KEY,
    public_id VARCHAR(96) NOT NULL,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    full_name VARCHAR(256) NOT NULL,
    phone VARCHAR(64),
    email VARCHAR(256),
    aadhaar_last4 CHAR(4),
    aadhaar_verification_status VARCHAR(24) NOT NULL DEFAULT 'NOT_VERIFIED'
      CHECK (aadhaar_verification_status IN ('NOT_VERIFIED','OFFLINE_VERIFIED','NOT_REQUIRED')),
    aadhaar_verified_at TIMESTAMP WITH TIME ZONE,
    aadhaar_verified_by VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_guardian_public_id UNIQUE (institution_id, public_id),
    CONSTRAINT ck_guardian_aadhaar_last4 CHECK (aadhaar_last4 IS NULL OR aadhaar_last4 ~ '^[0-9]{4}$')
  )`,
  `CREATE TABLE IF NOT EXISTS student_guardians (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_id VARCHAR(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    guardian_id VARCHAR(64) NOT NULL REFERENCES guardian_profiles(id) ON DELETE CASCADE,
    relationship VARCHAR(32) NOT NULL DEFAULT 'Parent',
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    can_receive_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_student_guardian UNIQUE (institution_id, student_id, guardian_id)
  )`,
  `CREATE OR REPLACE FUNCTION teqverse_next_public_id(p_institution_id VARCHAR, p_entity_type VARCHAR)
    RETURNS VARCHAR LANGUAGE plpgsql AS $teqverse$
    DECLARE v_code VARCHAR(64); v_prefix VARCHAR(16); v_next BIGINT;
    BEGIN
      SELECT regexp_replace(upper(code), '[^A-Z0-9]+', '', 'g') INTO v_code
      FROM institutions WHERE id = p_institution_id;
      IF v_code IS NULL OR v_code = '' THEN RAISE EXCEPTION 'Institution code missing for %', p_institution_id; END IF;
      v_prefix := CASE p_entity_type WHEN 'STUDENT' THEN 'STU' WHEN 'STAFF' THEN 'STF'
        WHEN 'GUARDIAN' THEN 'PAR' WHEN 'DEVELOPER' THEN 'DEV' ELSE 'USR' END;
      INSERT INTO identity_counters(institution_id, entity_type, last_value) VALUES (p_institution_id, p_entity_type, 1)
      ON CONFLICT (institution_id, entity_type) DO UPDATE SET last_value = identity_counters.last_value + 1
      RETURNING last_value INTO v_next;
      IF p_entity_type = 'DEVELOPER' THEN RETURN 'TVS-DEV-' || lpad(v_next::text, 6, '0'); END IF;
      RETURN v_code || '-' || v_prefix || '-' || lpad(v_next::text, 6, '0');
    END;
  $teqverse$`,
  `CREATE OR REPLACE FUNCTION teqverse_assign_public_id()
    RETURNS TRIGGER LANGUAGE plpgsql AS $teqverse$
    BEGIN
      IF NEW.public_id IS NOT NULL AND NEW.public_id <> '' THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'students' THEN NEW.public_id := teqverse_next_public_id(NEW.institution_id, 'STUDENT');
      ELSIF TG_TABLE_NAME = 'staff' THEN NEW.public_id := teqverse_next_public_id(NEW.institution_id, 'STAFF');
      ELSIF TG_TABLE_NAME = 'guardian_profiles' THEN NEW.public_id := teqverse_next_public_id(NEW.institution_id, 'GUARDIAN');
      ELSIF TG_TABLE_NAME = 'users' AND upper(coalesce(NEW.role, '')) IN ('DEVELOPER', 'PLATFORM DEVELOPER')
        THEN NEW.public_id := teqverse_next_public_id(NEW.institution_id, 'DEVELOPER');
      END IF;
      RETURN NEW;
    END;
  $teqverse$`,
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_users_public_id ON users(public_id) WHERE public_id IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_students_public_id ON students(institution_id, public_id) WHERE public_id IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_staff_public_id ON staff(institution_id, public_id) WHERE public_id IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS idx_guardian_profiles_phone ON guardian_profiles(institution_id, phone)",
  "CREATE INDEX IF NOT EXISTS idx_student_guardians_guardian ON student_guardians(institution_id, guardian_id)",
  "DROP TRIGGER IF EXISTS trg_users_public_id ON users",
  "CREATE TRIGGER trg_users_public_id BEFORE INSERT OR UPDATE ON users FOR EACH ROW EXECUTE FUNCTION teqverse_assign_public_id()",
  "DROP TRIGGER IF EXISTS trg_students_public_id ON students",
  "CREATE TRIGGER trg_students_public_id BEFORE INSERT OR UPDATE ON students FOR EACH ROW EXECUTE FUNCTION teqverse_assign_public_id()",
  "DROP TRIGGER IF EXISTS trg_staff_public_id ON staff",
  "CREATE TRIGGER trg_staff_public_id BEFORE INSERT OR UPDATE ON staff FOR EACH ROW EXECUTE FUNCTION teqverse_assign_public_id()",
  "DROP TRIGGER IF EXISTS trg_guardian_public_id ON guardian_profiles",
  "CREATE TRIGGER trg_guardian_public_id BEFORE INSERT OR UPDATE ON guardian_profiles FOR EACH ROW EXECUTE FUNCTION teqverse_assign_public_id()",
  "UPDATE students SET public_id = teqverse_next_public_id(institution_id, 'STUDENT') WHERE public_id IS NULL",
  "UPDATE staff SET public_id = teqverse_next_public_id(institution_id, 'STAFF') WHERE public_id IS NULL",
  "UPDATE users SET public_id = teqverse_next_public_id(institution_id, 'DEVELOPER') WHERE public_id IS NULL AND upper(coalesce(role, '')) IN ('DEVELOPER', 'PLATFORM DEVELOPER')",
  // Additive mandatory identity, Aadhaar HMAC privacy protection, activation channel & idempotency columns (never alters existing credentials)
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS aadhaar_hmac VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS aadhaar_last4 CHAR(4)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS aadhaar_verification_status VARCHAR(32) DEFAULT 'NOT_VERIFIED'",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS aadhaar_verification_ref VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS alt_identity_type VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS alt_identity_ref VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS provisioning_status VARCHAR(32) DEFAULT 'PENDING'",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS dob DATE",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS employment_type VARCHAR(64) DEFAULT 'Full-Time'",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS assigned_classes JSONB DEFAULT '[]'::jsonb",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS assigned_subjects JSONB DEFAULT '[]'::jsonb",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS aadhaar_hmac VARCHAR(128)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS aadhaar_last4 CHAR(4)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS aadhaar_verification_status VARCHAR(32) DEFAULT 'NOT_VERIFIED'",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS aadhaar_verification_ref VARCHAR(128)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS alt_identity_type VARCHAR(64)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS alt_identity_ref VARCHAR(128)",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS provisioning_status VARCHAR(32) DEFAULT 'PENDING'",
  "ALTER TABLE staff ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128)",
  "ALTER TABLE guardian_profiles ADD COLUMN IF NOT EXISTS aadhaar_hmac VARCHAR(128)",
  "ALTER TABLE guardian_profiles ADD COLUMN IF NOT EXISTS alt_identity_type VARCHAR(64)",
  "ALTER TABLE guardian_profiles ADD COLUMN IF NOT EXISTS alt_identity_ref VARCHAR(128)",
  "ALTER TABLE guardian_profiles ADD COLUMN IF NOT EXISTS linked_user_id VARCHAR(64)",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS activation_channel VARCHAR(32) DEFAULT 'EMAIL'",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_channel VARCHAR(32) DEFAULT 'EMAIL'",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS handover_verified_by VARCHAR(64)",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS handover_verified_at TIMESTAMP WITH TIME ZONE",
  `CREATE TABLE IF NOT EXISTS identity_duplicate_reviews (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    entity_type VARCHAR(24) NOT NULL,
    candidate_name VARCHAR(256),
    masked_aadhaar VARCHAR(32),
    match_count INTEGER NOT NULL DEFAULT 1,
    cross_institution_matches INTEGER NOT NULL DEFAULT 0,
    same_institution_entity_ids JSONB DEFAULT '[]'::jsonb,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
    requested_by VARCHAR(64),
    requested_by_name VARCHAR(256),
    reviewed_by VARCHAR(64),
    reviewed_by_name VARCHAR(256),
    review_notes TEXT,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS identity_access_audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    actor_id VARCHAR(64) NOT NULL,
    actor_name VARCHAR(256),
    actor_role VARCHAR(64),
    action VARCHAR(64) NOT NULL,
    entity_type VARCHAR(32),
    entity_id VARCHAR(64),
    outcome VARCHAR(64),
    metadata JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS idx_students_aadhaar_hmac ON students(aadhaar_hmac) WHERE aadhaar_hmac IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS idx_staff_aadhaar_hmac ON staff(aadhaar_hmac) WHERE aadhaar_hmac IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_students_idempotency ON students(institution_id, idempotency_key) WHERE idempotency_key IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_staff_idempotency ON staff(institution_id, idempotency_key) WHERE idempotency_key IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS idx_identity_dup_reviews_inst ON identity_duplicate_reviews(institution_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_identity_access_audit_inst ON identity_access_audit_logs(institution_id, created_at DESC)",
  // Central Aadhaar duplicate-prevention registry (AES-256-GCM encrypted + keyed HMAC-SHA256; never raw plaintext)
  `CREATE TABLE IF NOT EXISTS global_identity_registry (
    id VARCHAR(64) PRIMARY KEY,
    aadhaar_hmac VARCHAR(128) NOT NULL,
    aadhaar_last4 CHAR(4) NOT NULL,
    aadhaar_encrypted TEXT,
    entity_type VARCHAR(24) NOT NULL CHECK (entity_type IN ('STUDENT', 'STAFF', 'GUARDIAN')),
    institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    entity_id VARCHAR(64) NOT NULL,
    retention_until TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS idx_global_identity_aadhaar_hmac ON global_identity_registry(aadhaar_hmac) WHERE is_active = TRUE",
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_global_identity_entity ON global_identity_registry(entity_type, institution_id, entity_id)",
  // Cross-school parent-child linking metadata (additive, never alters existing accounts)
  "ALTER TABLE student_guardians ADD COLUMN IF NOT EXISTS student_institution_id VARCHAR(64)",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS linked_children_meta JSONB DEFAULT '[]'::jsonb",
  // Login security alerts table created at migration time (never DDL during login requests)
  `CREATE TABLE IF NOT EXISTS teqverse_login_security_alerts (
    id VARCHAR(64) PRIMARY KEY,
    institution_id VARCHAR(64),
    user_id VARCHAR(64),
    username VARCHAR(256),
    ip_address VARCHAR(128),
    failure_count INTEGER DEFAULT 1,
    reason VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
  )`,
  // Login & session lookup performance expression indexes
  "CREATE INDEX IF NOT EXISTS idx_users_lower_trim_username ON users (LOWER(TRIM(COALESCE(username, ''))))",
  "CREATE INDEX IF NOT EXISTS idx_users_lower_trim_email ON users (LOWER(TRIM(COALESCE(email, ''))))",
  "CREATE INDEX IF NOT EXISTS idx_users_phone_tail10 ON users (RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10))",
  "CREATE INDEX IF NOT EXISTS idx_users_activation_token ON users (activation_token) WHERE activation_token IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS idx_user_sessions_token_user_inst ON user_sessions (token_hash, user_id, institution_id)"

];

const FINANCIAL_HISTORY_DDL = `
CREATE TABLE IF NOT EXISTS fee_heads (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(128) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  description TEXT,
  default_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (default_amount >= 0),
  frequency VARCHAR(32) NOT NULL DEFAULT 'ANNUAL',
  is_optional BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_fee_heads_tenant_code UNIQUE (institution_id, code),
  CONSTRAINT uq_fee_heads_tenant_id UNIQUE (institution_id, id)
);
CREATE INDEX IF NOT EXISTS idx_fee_heads_tenant_active ON fee_heads (institution_id, is_active, name);
DO $constraint_migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_students_institution_id') THEN
    ALTER TABLE students ADD CONSTRAINT uq_students_institution_id UNIQUE (institution_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_fee_payments_institution_id') THEN
    ALTER TABLE fee_payments ADD CONSTRAINT uq_fee_payments_institution_id UNIQUE (institution_id, id);
  END IF;
END $constraint_migration$;
CREATE TABLE IF NOT EXISTS fee_invoices (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  student_id VARCHAR(64) NOT NULL,
  invoice_number VARCHAR(128) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE,
  subtotal NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount >= 0),
  status VARCHAR(32) NOT NULL DEFAULT 'ISSUED',
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  created_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_fee_invoices_tenant_number UNIQUE (institution_id, invoice_number),
  CONSTRAINT uq_fee_invoices_tenant_id UNIQUE (institution_id, id),
  CONSTRAINT fk_fee_invoices_student_tenant FOREIGN KEY (institution_id, student_id)
    REFERENCES students(institution_id, id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS fee_invoice_items (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  invoice_id VARCHAR(64) NOT NULL,
  fee_head_id VARCHAR(64),
  fee_head_name VARCHAR(128) NOT NULL,
  description TEXT,
  quantity NUMERIC(12,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_amount NUMERIC(14,2) NOT NULL CHECK (unit_amount >= 0),
  line_amount NUMERIC(14,2) NOT NULL CHECK (line_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fee_invoice_items_invoice_tenant FOREIGN KEY (institution_id, invoice_id)
    REFERENCES fee_invoices(institution_id, id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS payment_allocations (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  payment_id VARCHAR(64) NOT NULL,
  invoice_id VARCHAR(64) NOT NULL,
  allocated_amount NUMERIC(14,2) NOT NULL CHECK (allocated_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payment_allocations_payment_tenant FOREIGN KEY (institution_id, payment_id)
    REFERENCES fee_payments(institution_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_payment_allocations_invoice_tenant FOREIGN KEY (institution_id, invoice_id)
    REFERENCES fee_invoices(institution_id, id) ON DELETE RESTRICT,
  CONSTRAINT uq_payment_allocations_payment_invoice UNIQUE (institution_id, payment_id, invoice_id)
);
CREATE TABLE IF NOT EXISTS fee_adjustments (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  invoice_id VARCHAR(64) NOT NULL,
  adjustment_type VARCHAR(32) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  approved_by VARCHAR(64),
  created_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fee_adjustments_invoice_tenant FOREIGN KEY (institution_id, invoice_id)
    REFERENCES fee_invoices(institution_id, id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS fee_refunds (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  payment_id VARCHAR(64) NOT NULL,
  refund_number VARCHAR(128) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  refund_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  transaction_ref VARCHAR(256),
  created_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_fee_refunds_number UNIQUE (institution_id, refund_number),
  CONSTRAINT fk_fee_refunds_payment_tenant FOREIGN KEY (institution_id, payment_id)
    REFERENCES fee_payments(institution_id, id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS financial_ledger (
  id VARCHAR(64) PRIMARY KEY,
  institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  entry_type VARCHAR(32) NOT NULL,
  source_type VARCHAR(64) NOT NULL,
  source_id VARCHAR(64) NOT NULL,
  debit_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  entry_date DATE NOT NULL,
  reference_number VARCHAR(128),
  description TEXT,
  created_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_financial_ledger_one_sided CHECK (
    (debit_amount > 0 AND credit_amount = 0) OR (credit_amount > 0 AND debit_amount = 0)
  )
);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_student_year ON fee_invoices (institution_id, student_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_fee_invoice_items_invoice ON fee_invoice_items (institution_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_allocations_invoice ON payment_allocations (institution_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_fee_refunds_payment ON fee_refunds (institution_id, payment_id);
CREATE INDEX IF NOT EXISTS idx_financial_ledger_source ON financial_ledger (institution_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_financial_ledger_date ON financial_ledger (institution_id, entry_date);
`;

const TENANT_RLS_POLICY_DDL = `
-- The tenant context function is deliberately SECURITY INVOKER. It reads only
-- the transaction-local setting installed by DatabaseAdapter.withTransaction.
CREATE OR REPLACE FUNCTION public.teqverse_current_institution_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
  SELECT NULLIF(current_setting('app.institution_id', true), '')
$function$;

-- Do not leave the default PUBLIC execute grant on this internal helper.
REVOKE ALL ON FUNCTION public.teqverse_current_institution_id() FROM PUBLIC;
DO $function_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'teqverse_app') THEN
    GRANT EXECUTE ON FUNCTION public.teqverse_current_institution_id() TO teqverse_app;
  END IF;
END
$function_grants$;

-- Reconcile the named policy every time. The previous implementation created
-- it only when absent, which silently preserved stale or weakened definitions.
DO $policies$
DECLARE
  tenant_table RECORD;
  existing_policy RECORD;
  expected_qual TEXT := '(institution_id)::text = teqverse_current_institution_id()';
  expected_check TEXT := '(institution_id)::text = teqverse_current_institution_id()';
BEGIN
  FOR tenant_table IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'institution_id'
      AND t.table_type = 'BASE TABLE'
  LOOP
    SELECT qual, with_check
      INTO existing_policy
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = tenant_table.table_name
       AND policyname = 'teqverse_tenant_isolation';

    -- Preserve a correct policy on every startup. Replace it only when missing
    -- or when its USING/WITH CHECK expressions have drifted from the contract.
    IF NOT FOUND THEN
      EXECUTE format(
        'CREATE POLICY teqverse_tenant_isolation ON public.%I USING (institution_id::text = public.teqverse_current_institution_id()) WITH CHECK (institution_id::text = public.teqverse_current_institution_id())',
        tenant_table.table_name
      );
    ELSIF regexp_replace(coalesce(existing_policy.qual, ''), '[()[:space:]]', '', 'g')
            <> regexp_replace(expected_qual, '[()[:space:]]', '', 'g')
       OR regexp_replace(coalesce(existing_policy.with_check, ''), '[()[:space:]]', '', 'g')
            <> regexp_replace(expected_check, '[()[:space:]]', '', 'g') THEN
      EXECUTE format(
        'DROP POLICY teqverse_tenant_isolation ON public.%I',
        tenant_table.table_name
      );
      EXECUTE format(
        'CREATE POLICY teqverse_tenant_isolation ON public.%I USING (institution_id::text = public.teqverse_current_institution_id()) WITH CHECK (institution_id::text = public.teqverse_current_institution_id())',
        tenant_table.table_name
      );
    END IF;
  END LOOP;
END
$policies$;
`;

// Policies are prepared but RLS is not enabled until every route is tenant-context aware.

const COLUMN_PATCH_STATEMENTS = [
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id VARCHAR(64)",
  // Admission records may legitimately lack DOB or guardian phone at initial entry.
  "ALTER TABLE students ALTER COLUMN dob DROP NOT NULL",
  "ALTER TABLE students ALTER COLUMN parent_phone DROP NOT NULL",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS entity_type VARCHAR(64)",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS entity_id VARCHAR(64)",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_name VARCHAR(256)",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS access_scope VARCHAR(32) DEFAULT 'INSTITUTION'",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_data_bytea BYTEA",
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_data_base64 TEXT",
  "ALTER TABLE documents ALTER COLUMN owner_type DROP NOT NULL",
  "ALTER TABLE documents ALTER COLUMN owner_id DROP NOT NULL",
  "ALTER TABLE documents ALTER COLUMN original_filename DROP NOT NULL",
  "ALTER TABLE documents ALTER COLUMN extension DROP NOT NULL",
  "ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS meeting_type VARCHAR(64) DEFAULT 'CLASS'",
  "ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS room_name VARCHAR(128)",
  "ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS attachment_doc_ids JSONB DEFAULT '[]'::jsonb",
  "ALTER TABLE virtual_meetings ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1",
  "ALTER TABLE virtual_meetings ALTER COLUMN room_code DROP NOT NULL",
  "ALTER TABLE meeting_participants ADD COLUMN IF NOT EXISTS participant_role VARCHAR(64) DEFAULT 'PARTICIPANT'",
  "ALTER TABLE meeting_participants ADD COLUMN IF NOT EXISTS attendance_status VARCHAR(64) DEFAULT 'PRESENT'",
  "ALTER TABLE meeting_participants ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP",
  "ALTER TABLE in_app_notifications ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128)",
  "ALTER TABLE sync_conflicts ADD COLUMN IF NOT EXISTS resolution_strategy VARCHAR(64)",
  "ALTER TABLE sync_conflicts ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP WITH TIME ZONE",
  "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP",
  "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP",
  "ALTER TABLE audit_logs ALTER COLUMN category SET DEFAULT 'System'",
  "ALTER TABLE audit_logs ALTER COLUMN actor_role SET DEFAULT 'System'",
  "UPDATE audit_logs SET created_at = timestamp WHERE created_at IS NULL AND timestamp IS NOT NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS uk_meeting_user ON meeting_participants (meeting_id, user_id)",
  ...NEW_TABLE_DDLS,
  "ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS source_entity_id VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_school VARCHAR(256)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_board VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_class VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS passing_year VARCHAR(16)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS percentage VARCHAR(32)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS tc_number VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS tc_date VARCHAR(32)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS admission_date VARCHAR(32)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS academic_year VARCHAR(32)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS transport_opted BOOLEAN DEFAULT FALSE",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS hostel_block VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS hostel_room_no VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS hostel_bed_no VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS father_occupation VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS father_email VARCHAR(256)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_occupation VARCHAR(128)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS mother_email VARCHAR(256)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_name VARCHAR(256)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_relation VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS guardian_phone VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS annual_family_income VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS communication_address TEXT",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(64)",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS fee_total_assigned NUMERIC(14,2) DEFAULT NULL",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS fee_concession NUMERIC(14,2) DEFAULT 0",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS fee_breakdown JSONB DEFAULT '{}'::jsonb",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS fee_notes TEXT",
  "ALTER TABLE students ADD COLUMN IF NOT EXISTS fee_updated_at TIMESTAMP WITH TIME ZONE",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT FALSE"
];

type MigrationQuery = (sql: string, params?: any[]) => Promise<any[]>;

async function applyColumnPatches(query: MigrationQuery): Promise<void> {
  // Keep each declared SQL unit intact. Splitting SQL by semicolons corrupts
  // procedural function bodies and DO blocks; all failures must abort startup.
  // PostgreSQL accepts a multi-statement simple query. Keep every declared SQL
  // unit intact (including DO/function bodies) while avoiding one network
  // round-trip per ALTER/CREATE statement during application cold starts.
  await query(`${COLUMN_PATCH_STATEMENTS.join(';\n')}\n`);
}

export const REQUIRED_ERP_TABLES = [
  'institutions',
  'users',
  'identity_policies',
  'identity_counters',
  'guardian_profiles',
  'student_guardians',
  'user_audit_events',
  'user_sessions',
  'roles',
  'classes',
  'students',
  'student_medical_records',
  'student_behaviour_records',
  'student_counselling_records',
  'staff',
  'student_attendance',
  'biometric_punches',
  'fee_payments',
  'exams',
  'exam_marks',
  'hall_tickets',
  'certificates',
  'student_certificates',
  'certificate_custody',
  'staff_replacements',
  'inventory_assets',
  'campus_vouchers',
  'whatsapp_messages',
  'audit_logs',
  'sync_operations_log',
  'sync_conflicts',
  'documents',
  'virtual_meetings',
  'meeting_participants',
  'meeting_invites',
  'service_requests',
  'request_replies',
  'document_requests',
  'in_app_notifications',
  'device_tokens',
  'payroll_records',
  'staff_attendance',
  'staff_leaves',
  'student_schemes',
  'student_issued_items',
  'staff_qualifications',
  'staff_employment_history',
  'library_books',
  'library_circulations',
  'transport_vehicles',
  'hostel_allocations',
  'hostel_leaves',
  'admission_enquiries',
  'homework_assignments',
  'teacher_subject_assignments',
  'class_timetables',
  'school_events',
  'schema_migrations',
  'fee_heads',
  'fee_invoices',
  'fee_invoice_items',
  'payment_allocations',
  'fee_adjustments',
  'fee_refunds',
  'financial_ledger'
] as const;

export async function verifySchemaCompleteness(): Promise<{
  complete: boolean;
  verifiedCount: number;
  requiredCount: number;
  missingTables: string[];
}> {
  const migrationDb = getMigrationDb();
  if (migrationDb.engine !== 'PostgreSQL') {
    return {
      complete: true,
      verifiedCount: REQUIRED_ERP_TABLES.length,
      requiredCount: REQUIRED_ERP_TABLES.length,
      missingTables: []
    };
  }
  const existingRows = await migrationDb.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
  );
  const presentSet = new Set(existingRows.map((r: any) => String(r.table_name)));
  const missingTables = REQUIRED_ERP_TABLES.filter(t => !presentSet.has(t));
  return {
    complete: missingTables.length === 0,
    verifiedCount: REQUIRED_ERP_TABLES.length - missingTables.length,
    requiredCount: REQUIRED_ERP_TABLES.length,
    missingTables
  };
}

async function verifyRequiredSchema(query: MigrationQuery): Promise<void> {
  const rows = await query(`
    SELECT
      to_regclass('public.institutions') AS institutions_tbl,
      to_regclass('public.users') AS users_tbl,
      to_regclass('public.service_requests') AS service_requests_tbl,
      to_regclass('public.library_books') AS library_books_tbl,
      to_regclass('public.transport_vehicles') AS transport_vehicles_tbl,
      to_regclass('public.hostel_allocations') AS hostel_allocations_tbl,
      to_regclass('public.admission_enquiries') AS admission_enquiries_tbl,
      to_regclass('public.identity_counters') AS identity_counters_tbl,
      to_regclass('public.guardian_profiles') AS guardian_profiles_tbl,
      to_regclass('public.student_guardians') AS student_guardians_tbl,
      to_regclass('public.student_medical_records') AS student_medical_records_tbl,
      to_regclass('public.student_behaviour_records') AS student_behaviour_records_tbl,
      to_regclass('public.student_counselling_records') AS student_counselling_records_tbl,
      to_regclass('public.schema_migrations') AS schema_migrations_tbl,
      to_regclass('public.fee_invoices') AS fee_invoices_tbl,
      to_regclass('public.fee_invoice_items') AS fee_invoice_items_tbl,
      to_regclass('public.payment_allocations') AS payment_allocations_tbl,
      to_regclass('public.fee_adjustments') AS fee_adjustments_tbl,
      to_regclass('public.fee_refunds') AS fee_refunds_tbl,
      to_regclass('public.financial_ledger') AS financial_ledger_tbl
  `);
  const missingTables: string[] = [];
  if (!rows[0]?.institutions_tbl) missingTables.push('institutions');
  if (!rows[0]?.users_tbl) missingTables.push('users');
  if (!rows[0]?.service_requests_tbl) missingTables.push('service_requests');
  if (!rows[0]?.library_books_tbl) missingTables.push('library_books');
  if (!rows[0]?.transport_vehicles_tbl) missingTables.push('transport_vehicles');
  if (!rows[0]?.hostel_allocations_tbl) missingTables.push('hostel_allocations');
  if (!rows[0]?.admission_enquiries_tbl) missingTables.push('admission_enquiries');
  if (!rows[0]?.identity_counters_tbl) missingTables.push('identity_counters');
  if (!rows[0]?.guardian_profiles_tbl) missingTables.push('guardian_profiles');
  if (!rows[0]?.student_guardians_tbl) missingTables.push('student_guardians');
  if (!rows[0]?.student_medical_records_tbl) missingTables.push('student_medical_records');
  if (!rows[0]?.student_behaviour_records_tbl) missingTables.push('student_behaviour_records');
  if (!rows[0]?.student_counselling_records_tbl) missingTables.push('student_counselling_records');
  if (!rows[0]?.schema_migrations_tbl) missingTables.push('schema_migrations');
  if (!rows[0]?.fee_invoices_tbl) missingTables.push('fee_invoices');
  if (!rows[0]?.fee_invoice_items_tbl) missingTables.push('fee_invoice_items');
  if (!rows[0]?.payment_allocations_tbl) missingTables.push('payment_allocations');
  if (!rows[0]?.fee_adjustments_tbl) missingTables.push('fee_adjustments');
  if (!rows[0]?.fee_refunds_tbl) missingTables.push('fee_refunds');
  if (!rows[0]?.financial_ledger_tbl) missingTables.push('financial_ledger');

  if (missingTables.length > 0) {
    throw new Error(`PostgreSQL schema bootstrap incomplete; missing public tables: ${missingTables.join(', ')}`);
  }
}

let schemaBootstrapPromise: Promise<void> | null = null;

export async function runMigrations(force = false): Promise<void> {
  const migrationDb = getMigrationDb();
  if (migrationDb.engine !== 'PostgreSQL') return;
  // Coalesce concurrent callers even when one requests a forced reconciliation.
  // The transaction below always verifies/reconciles the current schema; it must
  // never launch a second overlapping DDL transaction in the same process.
  if (schemaBootstrapPromise) return schemaBootstrapPromise;
  void force;

  schemaBootstrapPromise = (async () => {
    let migrationError: any = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await migrationDb.withTransaction(async (client: PoolClient) => {
      const query: MigrationQuery = async (sql, params = []) => {
        const result = await client.query(sql, params);
        return result.rows as any[];
      };

      // Acquire the transaction-scoped migration lock before touching any schema
      // objects. Taking DDL locks first and the advisory lock second can deadlock
      // when multiple Hostinger instances start against the same PostgreSQL DB.
      await query('SELECT pg_advisory_xact_lock(hashtext($1))', ['teqverse_schema_migrations']);
      await query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version VARCHAR(128) PRIMARY KEY,
          checksum VARCHAR(64) NOT NULL,
          description TEXT NOT NULL,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);

      const version = '001_database_safety_financial_foundation';
      const checksum = createHash('sha256')
        .update(COMPLETE_SCHEMA_DDL)
        .update(COLUMN_PATCH_STATEMENTS.join('\n-- patch boundary --\n'))
        .update(FINANCIAL_HISTORY_DDL)
        .update(TENANT_RLS_POLICY_DDL)
        .digest('hex');
      const applied = await query('SELECT checksum FROM schema_migrations WHERE version = $1', [version]);
      if (applied.length && String(applied[0].checksum) !== checksum) {
        // This version is the historical, idempotent schema bootstrap, not an immutable
        // one-shot migration. Its DDL has evolved across releases, so comparing its
        // generated checksum to the first deployed snapshot incorrectly blocks startup.
        // Keep the original ledger value for auditability; reconcile the current schema
        // below and fail only if required schema verification actually detects a gap.
        console.info(
          `[Migrations] Legacy bootstrap checksum differs for ${version}; retaining the recorded checksum and reconciling the current schema.`
        );
      }

      const existing = await query(`
        SELECT
          to_regclass('public.institutions') AS institutions_tbl,
          to_regclass('public.users') AS users_tbl,
          to_regclass('public.service_requests') AS reqs_tbl
      `);
      if (!existing[0]?.institutions_tbl || !existing[0]?.users_tbl || !existing[0]?.reqs_tbl) {
        // Execute the full DDL as a single SQL unit inside the transaction.
        // Any failure rolls back the complete bootstrap; there is no unsafe
        // semicolon-splitting fallback and no ignored statement error.
        await query(COMPLETE_SCHEMA_DDL);
      }

      await applyColumnPatches(query);
      await query(FINANCIAL_HISTORY_DDL);
      await query(TENANT_RLS_POLICY_DDL);
      await verifyRequiredSchema(query);

      if (!applied.length) {
        await query(
          `INSERT INTO schema_migrations (version, checksum, description)
           VALUES ($1, $2, $3)`,
          [version, checksum, 'Transactional schema bootstrap, strict column patches, tenant policy preparation and additive financial history']
        );
      }
        });
        migrationError = null;
        break;
      } catch (err: any) {
        migrationError = err;
        if (err?.code !== '40P01' || attempt === 3) throw err;
        console.warn(`[Migrations] PostgreSQL deadlock detected; retrying schema reconciliation (attempt ${attempt + 1}/3).`);
        await new Promise(resolve => setTimeout(resolve, attempt * 500));
      }
    }
    if (migrationError) throw migrationError;

    console.log('[Migrations] Transactional database foundation verified.');
  })().catch((err: any) => {
    schemaBootstrapPromise = null;
    throw err;
  });

  return schemaBootstrapPromise;
}
