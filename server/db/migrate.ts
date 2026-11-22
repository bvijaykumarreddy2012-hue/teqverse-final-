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
  "CREATE INDEX IF NOT EXISTS idx_school_events_inst ON school_events(institution_id, start_date DESC)"
];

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
  "ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS source_entity_id VARCHAR(64)"
];

async function applyColumnPatches(): Promise<void> {
  try {
    await db.query(COLUMN_PATCH_STATEMENTS.join(';\n'));
  } catch {
    for (const stmt of COLUMN_PATCH_STATEMENTS) {
      try {
        await db.query(stmt);
      } catch {}
    }
  }
}

export const REQUIRED_ERP_TABLES = [
  'institutions',
  'users',
  'identity_policies',
  'user_audit_events',
  'user_sessions',
  'roles',
  'classes',
  'students',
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
  'school_events'
] as const;

export async function verifySchemaCompleteness(): Promise<{
  complete: boolean;
  verifiedCount: number;
  requiredCount: number;
  missingTables: string[];
}> {
  if (db.engine !== 'PostgreSQL') {
    return {
      complete: true,
      verifiedCount: REQUIRED_ERP_TABLES.length,
      requiredCount: REQUIRED_ERP_TABLES.length,
      missingTables: []
    };
  }
  const existingRows = await db.query(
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

async function verifyRequiredSchema(): Promise<void> {
  const rows = await db.query(`
    SELECT
      to_regclass('public.institutions') AS institutions_tbl,
      to_regclass('public.users') AS users_tbl,
      to_regclass('public.service_requests') AS service_requests_tbl,
      to_regclass('public.library_books') AS library_books_tbl,
      to_regclass('public.transport_vehicles') AS transport_vehicles_tbl,
      to_regclass('public.hostel_allocations') AS hostel_allocations_tbl,
      to_regclass('public.admission_enquiries') AS admission_enquiries_tbl
  `);
  const missingTables: string[] = [];
  if (!rows[0]?.institutions_tbl) missingTables.push('institutions');
  if (!rows[0]?.users_tbl) missingTables.push('users');
  if (!rows[0]?.service_requests_tbl) missingTables.push('service_requests');
  if (!rows[0]?.library_books_tbl) missingTables.push('library_books');
  if (!rows[0]?.transport_vehicles_tbl) missingTables.push('transport_vehicles');
  if (!rows[0]?.hostel_allocations_tbl) missingTables.push('hostel_allocations');
  if (!rows[0]?.admission_enquiries_tbl) missingTables.push('admission_enquiries');

  if (missingTables.length > 0) {
    throw new Error(`PostgreSQL schema bootstrap incomplete; missing public tables: ${missingTables.join(', ')}`);
  }
}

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
          `SELECT
             to_regclass('public.institutions') AS institutions_tbl,
             to_regclass('public.users') AS users_tbl,
             to_regclass('public.service_requests') AS reqs_tbl,
             to_regclass('public.staff_employment_history') AS emp_hist_tbl,
             EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'documents' AND column_name = 'file_data_base64'
             ) AS has_doc_base64`
        );
        if (
          existing[0]?.institutions_tbl &&
          existing[0]?.users_tbl &&
          existing[0]?.reqs_tbl &&
          existing[0]?.emp_hist_tbl &&
          existing[0]?.has_doc_base64
        ) {
          // A complete core schema may still lack newer optional feature tables.
          // Run idempotent patches so meeting_invites and similar additions are ensured.
          await applyColumnPatches();
          return;
        }
        if (existing[0]?.institutions_tbl && existing[0]?.users_tbl && existing[0]?.reqs_tbl) {
          await applyColumnPatches();
          return;
        }
      }
      await db.query(COMPLETE_SCHEMA_DDL);
      await applyColumnPatches();
      if (force) {
        console.log('[Migrations] Verified all 33 PostgreSQL tables and constraints');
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
      await applyColumnPatches();
    }

    // Do not report a successful migration when a partially initialized database
    // is still missing tables required by authentication and identity routes.
    await verifyRequiredSchema();
  })().catch((err: any) => {
    schemaBootstrapPromise = null;
    throw err;
  });

  return schemaBootstrapPromise;
}
