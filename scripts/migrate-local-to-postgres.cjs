/**
 * TEQVERSE ERP — Idempotent Local-to-PostgreSQL Data Migration & Reconciliation Script
 * Supports --dry-run (validates constraints and rolls back) and --commit (persists changes).
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const LOCAL_DATA_FILE = path.join(process.cwd(), 'data', 'local-central-db.json');
const isDryRun = process.argv.includes('--dry-run') || !process.argv.includes('--commit');

async function runMigration() {
  console.log('========================================================================');
  console.log(`  TEQVERSE ERP — Data Migration & Reconciliation (${isDryRun ? 'DRY-RUN (NO DB WRITES)' : 'LIVE COMMIT'})`);
  console.log('========================================================================\n');

  if (!fs.existsSync(LOCAL_DATA_FILE)) {
    console.error(`[Error] Local data file not found at ${LOCAL_DATA_FILE}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(LOCAL_DATA_FILE, 'utf-8');
  const localData = JSON.parse(raw);

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl || !dbUrl.startsWith('postgres')) {
    console.error('[Error] DATABASE_URL environment variable is missing or invalid.');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false }
  });

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const stats = {
      institutions: { totalLocal: (localData.institutions || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      users: { totalLocal: (localData.users || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      classes: { totalLocal: (localData.classes || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      students: { totalLocal: (localData.students || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      staff: { totalLocal: (localData.staff || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      student_attendance: { totalLocal: (localData.student_attendance || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      fee_payments: { totalLocal: (localData.fee_payments || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      exams: { totalLocal: (localData.exams || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      exam_marks: { totalLocal: (localData.exam_marks || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      sync_operations_log: { totalLocal: (localData.sync_operations_log || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      sync_conflicts: { totalLocal: (localData.sync_conflicts || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 },
      user_audit_events: { totalLocal: (localData.user_audit_events || []).length, proposedInserts: 0, updates: 0, duplicatesSkipped: 0 }
    };

    // 0. Discover all distinct institution IDs across all collections
    const institutionMap = new Map();
    for (const inst of localData.institutions || []) {
      institutionMap.set(inst.id, inst);
    }

    const scanForInst = (items, idField = 'institution_id') => {
      for (const item of items || []) {
        const id = item[idField] || item.institutionId;
        if (id && !institutionMap.has(id)) {
          institutionMap.set(id, {
            id,
            code: `TENANT-${id.replace('inst-', '').toUpperCase()}`,
            name: `Institution ${id.replace('inst-', '')}`,
            board: 'CBSE',
            academic_year: '2025-2026'
          });
        }
      }
    };

    scanForInst(localData.users);
    scanForInst(localData.students);
    scanForInst(localData.staff);
    scanForInst(localData.classes);
    scanForInst(localData.student_attendance);
    scanForInst(localData.fee_payments);
    scanForInst(localData.exams);
    scanForInst(localData.exam_marks);
    scanForInst(localData.sync_operations_log);
    scanForInst(localData.sync_conflicts);
    scanForInst(localData.user_audit_events);

    // 1. Migrate Institutions
    for (const inst of institutionMap.values()) {
      const res = await client.query(`
        INSERT INTO institutions (
          id, code, name, affiliation_no, board, academic_year, email, phone,
          address, city, state, country, logo_url, primary_color, settings, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        inst.id,
        inst.code || `TEQ-${inst.id}`,
        inst.name || 'Institution',
        inst.affiliation_no || '',
        inst.board || 'CBSE',
        inst.academic_year || '2025-2026',
        inst.email || '',
        inst.phone || '',
        inst.address || '',
        inst.city || '',
        inst.state || '',
        inst.country || 'India',
        inst.logo_url || '/logo.png',
        inst.primary_color || '#0ea5e9',
        JSON.stringify(inst.settings || {}),
        inst.created_at || new Date().toISOString(),
        inst.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.institutions.proposedInserts++;
      } else {
        stats.institutions.updates++;
      }
    }
    stats.institutions.duplicatesSkipped = Math.max(0, stats.institutions.totalLocal - institutionMap.size);

    // 2. Users (deduplicated by id)
    const userMap = new Map();
    for (const u of localData.users || []) {
      userMap.set(u.id, u);
    }

    for (const u of userMap.values()) {
      const res = await client.query(`
        INSERT INTO users (
          id, institution_id, username, email, password_hash, password_salt,
          full_name, role, role_id, permissions, phone, designation, status,
          linked_entity_type, linked_entity_id, linked_student_ids, activation_token,
          activation_expires_at, reset_token, reset_expires_at, is_locked, failed_attempts,
          last_login_at, last_password_reset, created_by, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
          $18, $19, $20, $21, $22, $23, $24, $25, $26, $27
        )
        ON CONFLICT (id) DO UPDATE SET
          full_name = EXCLUDED.full_name,
          status = EXCLUDED.status,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        u.id,
        u.institution_id || 'inst-teqverse-main',
        u.username,
        u.email || '',
        u.password_hash || '',
        u.password_salt || '',
        u.full_name || u.name || 'User',
        u.role || 'Staff',
        u.role_id || null,
        JSON.stringify(u.permissions || []),
        u.phone || '',
        u.designation || '',
        u.status || 'Active',
        u.linked_entity_type || null,
        u.linked_entity_id || null,
        JSON.stringify(u.linked_student_ids || []),
        u.activation_token || null,
        u.activation_expires_at || null,
        u.reset_token || null,
        u.reset_expires_at || null,
        Boolean(u.is_locked),
        u.failed_attempts || 0,
        u.last_login_at || null,
        u.last_password_reset || null,
        u.created_by || null,
        u.created_at || new Date().toISOString(),
        u.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.users.proposedInserts++;
      } else {
        stats.users.updates++;
      }
    }
    stats.users.duplicatesSkipped = Math.max(0, stats.users.totalLocal - userMap.size);

    // 3. Classes (deduplicated by id)
    const classMap = new Map();
    for (const c of localData.classes || []) {
      classMap.set(c.id, c);
    }

    for (const c of classMap.values()) {
      const res = await client.query(`
        INSERT INTO classes (
          id, institution_id, name, grade_level, room_number, sections, class_teacher_id, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        c.id,
        c.institution_id || 'inst-teqverse-main',
        c.name || c.classGrade || 'Class',
        c.grade_level || 1,
        c.roomNumber || c.room_number || '',
        JSON.stringify(c.sections || (c.section ? [c.section] : ['A'])),
        c.classTeacherId || c.class_teacher_id || null,
        c.created_at || new Date().toISOString(),
        c.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.classes.proposedInserts++;
      } else {
        stats.classes.updates++;
      }
    }
    stats.classes.duplicatesSkipped = Math.max(0, stats.classes.totalLocal - classMap.size);

    // 4. Students (deduplicated by id, unique admission_no per institution)
    const studentMap = new Map();
    for (const s of localData.students || []) {
      studentMap.set(s.id, s);
    }

    // Pre-scan attendance and add any missing student IDs
    for (const a of localData.student_attendance || []) {
      const sId = a.student_id || a.studentId;
      if (sId && !studentMap.has(sId)) {
        studentMap.set(sId, {
          id: sId,
          institution_id: a.institution_id || 'inst-teqverse-main',
          admission_no: `ADM-${sId}`,
          roll_no: '00',
          first_name: a.student_name ? a.student_name.split(' ')[0] : 'Scholar',
          last_name: a.student_name ? a.student_name.split(' ').slice(1).join(' ') : 'Record',
          class_grade: a.class_grade || '10',
          section: a.section || 'A',
          gender: 'Other',
          dob: '2012-05-15',
          blood_group: '',
          parent_name: 'Parent',
          parent_phone: '+91 98765 00000',
          parent_email: '',
          address: '',
          status: 'Active'
        });
      }
    }

    // Pre-scan exam marks for any missing student IDs
    for (const m of localData.exam_marks || []) {
      const sId = m.student_id || m.studentId;
      if (sId && !studentMap.has(sId)) {
        studentMap.set(sId, {
          id: sId,
          institution_id: m.institution_id || 'inst-teqverse-main',
          admission_no: `ADM-${sId}`,
          roll_no: '00',
          first_name: m.student_name ? m.student_name.split(' ')[0] : 'Scholar',
          last_name: 'ExamCandidate',
          class_grade: '10',
          section: 'A',
          gender: 'Other',
          dob: '2012-05-15',
          parent_phone: '+91 98765 00000',
          status: 'Active'
        });
      }
    }

    const seenAdmissionNos = new Set();

    for (const s of studentMap.values()) {
      const instId = s.institution_id || 'inst-teqverse-main';
      let admNo = s.admission_no || s.admissionNo || s.studentId || `TV-${s.id.slice(-6)}`;
      const admKey = `${instId}::${admNo}`;

      if (seenAdmissionNos.has(admKey)) {
        admNo = `${admNo}-${s.id.slice(-4)}`;
      }
      seenAdmissionNos.add(`${instId}::${admNo}`);

      const res = await client.query(`
        INSERT INTO students (
          id, institution_id, admission_no, roll_no, first_name, last_name,
          class_grade, section, gender, dob, blood_group, parent_name,
          parent_phone, parent_email, address, commute_type, status, photo_url,
          biometric_enrolled, biometric_template_id, fee_balance, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
          $18, $19, $20, $21, $22, $23, $24
        )
        ON CONFLICT (id) DO UPDATE SET
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          class_grade = EXCLUDED.class_grade,
          section = EXCLUDED.section,
          fee_balance = EXCLUDED.fee_balance,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        s.id,
        instId,
        admNo,
        s.roll_no || s.rollNo || '',
        s.first_name || s.firstName || 'Student',
        s.last_name || s.lastName || 'Scholar',
        s.class_grade || s.classGrade || '10',
        s.section || 'A',
        s.gender || 'Other',
        s.dob || '2012-05-15',
        s.blood_group || s.bloodGroup || '',
        s.parent_name || s.parentName || '',
        s.parent_phone || s.parentPhone || '+91 98765 00000',
        s.parent_email || s.parentEmail || '',
        s.address || '',
        s.commute_type || s.commuteType || 'Self',
        s.status || 'Active',
        s.photo_url || s.photoUrl || '',
        Boolean(s.biometric_enrolled || s.biometricEnrolled),
        s.biometric_template_id || s.biometricTemplateId || null,
        Number(s.fee_balance !== undefined ? s.fee_balance : (s.feeBalance || 0)),
        s.version || 1,
        s.created_at || new Date().toISOString(),
        s.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.students.proposedInserts++;
      } else {
        stats.students.updates++;
      }
    }
    stats.students.duplicatesSkipped = Math.max(0, stats.students.totalLocal - studentMap.size);
    console.log(`[Reconcile] Students checked: ${studentMap.size} (Inserts: ${stats.students.proposedInserts}, Updates: ${stats.students.updates}, Skipped: ${stats.students.duplicatesSkipped})`);

    // 5. Staff (deduplicated by id)
    const staffMap = new Map();
    for (const st of localData.staff || []) {
      staffMap.set(st.id, st);
    }

    const seenEmpIds = new Set();

    for (const st of staffMap.values()) {
      const instId = st.institution_id || 'inst-teqverse-main';
      let empId = st.emp_id || st.empId || st.employeeCode || `EMP-${st.id.slice(-6)}`;
      const empKey = `${instId}::${empId}`;

      if (seenEmpIds.has(empKey)) {
        empId = `${empId}-${st.id.slice(-4)}`;
      }
      seenEmpIds.add(`${instId}::${empId}`);

      const res = await client.query(`
        INSERT INTO staff (
          id, institution_id, emp_id, name, role, designation, department,
          phone, email, qualification, joining_date, salary_basic, status,
          photo_url, biometric_enrolled, biometric_template_id, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          designation = EXCLUDED.designation,
          phone = EXCLUDED.phone,
          salary_basic = EXCLUDED.salary_basic,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        st.id,
        instId,
        empId,
        st.name || st.fullName || 'Staff Member',
        st.role || 'Teacher',
        st.designation || st.role || 'Teacher',
        st.department || 'General',
        st.phone || '+91 98765 00000',
        st.email || 'staff@teqverse.in',
        st.qualification || '',
        st.joining_date || st.joiningDate || new Date().toISOString().split('T')[0],
        Number(st.salary_basic !== undefined ? st.salary_basic : (st.salaryBasic || 35000)),
        st.status || 'Active',
        st.photo_url || st.photoUrl || '',
        Boolean(st.biometric_enrolled || st.biometricEnrolled),
        st.biometric_template_id || st.biometricTemplateId || null,
        st.version || 1,
        st.created_at || new Date().toISOString(),
        st.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.staff.proposedInserts++;
      } else {
        stats.staff.updates++;
      }
    }
    stats.staff.duplicatesSkipped = Math.max(0, stats.staff.totalLocal - staffMap.size);

    // 6. Attendance (deduplicated by institution_id, student_id, date)
    const attMap = new Map();
    for (const a of localData.student_attendance || []) {
      const sId = a.student_id || a.studentId;
      const key = `${a.institution_id || 'inst-teqverse-main'}::${sId}::${a.date}`;
      attMap.set(key, a);
    }

    for (const a of attMap.values()) {
      const res = await client.query(`
        INSERT INTO student_attendance (
          id, institution_id, date, student_id, student_name, class_grade, section,
          status, punch_time, verification_mode, remarks, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
        )
        ON CONFLICT (institution_id, student_id, date) DO UPDATE SET
          status = EXCLUDED.status,
          punch_time = EXCLUDED.punch_time,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        a.id,
        a.institution_id || 'inst-teqverse-main',
        a.date || new Date().toISOString().split('T')[0],
        a.student_id || a.studentId,
        a.student_name || a.studentName || 'Scholar',
        a.class_grade || a.classGrade || '10',
        a.section || 'A',
        a.status || 'PRESENT',
        a.punch_time || a.punchTime || null,
        a.verification_mode || a.verificationMode || 'MANUAL',
        a.remarks || '',
        a.version || 1,
        a.created_at || new Date().toISOString(),
        a.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.student_attendance.proposedInserts++;
      } else {
        stats.student_attendance.updates++;
      }
    }
    stats.student_attendance.duplicatesSkipped = Math.max(0, stats.student_attendance.totalLocal - attMap.size);

    // 7. Fee Payments (deduplicated by receipt_no per institution)
    const payMap = new Map();
    for (const p of localData.fee_payments || []) {
      const key = `${p.institution_id || 'inst-teqverse-main'}::${p.receipt_no || p.receiptNo || p.id}`;
      payMap.set(key, p);
    }

    for (const p of payMap.values()) {
      const instId = p.institution_id || 'inst-teqverse-main';
      const receiptNo = p.receipt_no || p.receiptNo || `REC-${p.id}`;

      const res = await client.query(`
        INSERT INTO fee_payments (
          id, institution_id, receipt_no, student_id, student_name, admission_no,
          class_grade, amount_paid, payment_mode, payment_date, transaction_ref,
          fee_heads_breakdown, collected_by, is_cancelled, cancellation_reason, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
        )
        ON CONFLICT (institution_id, receipt_no) DO UPDATE SET
          amount_paid = EXCLUDED.amount_paid,
          is_cancelled = EXCLUDED.is_cancelled,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        p.id,
        instId,
        receiptNo,
        p.student_id || p.studentId || 'unknown',
        p.student_name || p.studentName || '',
        p.admission_no || p.admissionNo || '',
        p.class_grade || p.classGrade || '',
        Number(p.amount_paid || p.amountPaid || 0),
        p.payment_mode || p.paymentMode || 'Cash',
        p.payment_date || p.paymentDate || new Date().toISOString().split('T')[0],
        p.transaction_ref || p.transactionRef || '',
        JSON.stringify(p.fee_heads_breakdown || p.feeHeadsBreakdown || []),
        p.collected_by || p.collectedBy || 'Admin',
        Boolean(p.is_cancelled),
        p.cancellation_reason || null,
        p.version || 1,
        p.created_at || new Date().toISOString(),
        p.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.fee_payments.proposedInserts++;
      } else {
        stats.fee_payments.updates++;
      }
    }
    stats.fee_payments.duplicatesSkipped = Math.max(0, stats.fee_payments.totalLocal - payMap.size);

    // 8. Exams (synthesized from localData.exams and exam_marks references)
    const examMap = new Map();
    for (const e of localData.exams || []) {
      examMap.set(e.id, e);
    }

    for (const m of localData.exam_marks || []) {
      const eId = m.exam_id || m.examId;
      if (eId && !examMap.has(eId)) {
        examMap.set(eId, {
          id: eId,
          institution_id: m.institution_id || 'inst-teqverse-main',
          name: m.exam_name || 'Academic Examination 2026',
          academic_year: '2026-2027',
          start_date: '2026-09-01',
          end_date: '2026-09-15',
          status: 'Completed',
          applicable_classes: ['Grade 10']
        });
      }
    }

    for (const e of examMap.values()) {
      const res = await client.query(`
        INSERT INTO exams (
          id, institution_id, name, academic_year, start_date, end_date, status, applicable_classes, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        e.id,
        e.institution_id || 'inst-teqverse-main',
        e.name || 'Academic Examination',
        e.academic_year || '2026-2027',
        e.start_date || '2026-09-01',
        e.end_date || '2026-09-15',
        e.status || 'Completed',
        JSON.stringify(e.applicable_classes || ['Grade 10']),
        e.created_at || new Date().toISOString(),
        e.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.exams.proposedInserts++;
      } else {
        stats.exams.updates++;
      }
    }
    stats.exams.duplicatesSkipped = Math.max(0, stats.exams.totalLocal - examMap.size);

    // 9. Exam Marks (deduplicated by institution_id, exam_id, student_id, subject_id)
    const markMap = new Map();
    for (const m of localData.exam_marks || []) {
      const key = `${m.institution_id || 'inst-teqverse-main'}::${m.exam_id || m.examId}::${m.student_id || m.studentId}::${m.subject_id || m.subjectId || m.subject || 'GENERAL'}`;
      markMap.set(key, m);
    }

    for (const m of markMap.values()) {
      const res = await client.query(`
        INSERT INTO exam_marks (
          id, institution_id, exam_id, student_id, subject_id,
          marks_obtained, max_marks, grade, teacher_remarks, approved_by, version, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (institution_id, exam_id, student_id, subject_id) DO UPDATE SET
          marks_obtained = EXCLUDED.marks_obtained,
          max_marks = EXCLUDED.max_marks,
          grade = EXCLUDED.grade,
          updated_at = EXCLUDED.updated_at
        RETURNING (xmax = 0) AS is_insert
      `, [
        m.id,
        m.institution_id || 'inst-teqverse-main',
        m.exam_id || m.examId,
        m.student_id || m.studentId,
        m.subject_id || m.subjectId || m.subject || 'GENERAL',
        Number(m.marks_obtained !== undefined ? m.marks_obtained : (m.marksObtained || 0)),
        Number(m.max_marks !== undefined ? m.max_marks : (m.maxMarks || 100)),
        m.grade || null,
        m.teacher_remarks || m.teacherRemarks || '',
        m.approved_by || m.approvedBy || m.entered_by || 'Teacher',
        m.version || 1,
        m.created_at || new Date().toISOString(),
        m.updated_at || new Date().toISOString()
      ]);

      if (res.rows[0]?.is_insert) {
        stats.exam_marks.proposedInserts++;
      } else {
        stats.exam_marks.updates++;
      }
    }
    stats.exam_marks.duplicatesSkipped = Math.max(0, stats.exam_marks.totalLocal - markMap.size);

    // 10. Sync Operations Log (deduplicated by idempotency_key)
    const syncOpMap = new Map();
    for (const op of localData.sync_operations_log || []) {
      syncOpMap.set(op.operation_id, op);
    }

    for (const c of localData.sync_conflicts || []) {
      if (!syncOpMap.has(c.operation_id)) {
        syncOpMap.set(c.operation_id, {
          operation_id: c.operation_id,
          institution_id: c.institution_id || 'inst-teqverse-main',
          idempotency_key: `idemp-conflict-stub-${c.operation_id}`,
          entity_type: c.entity_type || 'student',
          record_id: c.record_id || c.id,
          action: 'UPDATE',
          actor_id: 'system',
          client_timestamp: c.created_at || new Date().toISOString(),
          processed_at: c.created_at || new Date().toISOString(),
          client_version: 1,
          server_version: 1,
          status: 'CONFLICT',
          payload: {}
        });
      }
    }

    for (const op of syncOpMap.values()) {
      const res = await client.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING 1 AS inserted
      `, [
        op.operation_id,
        op.institution_id || 'inst-teqverse-main',
        op.idempotency_key,
        op.entity_type,
        op.record_id,
        op.action,
        op.actor_id || 'system',
        op.client_timestamp || new Date().toISOString(),
        op.processed_at || new Date().toISOString(),
        op.client_version || 1,
        op.server_version || 1,
        op.status || 'COMMITTED',
        JSON.stringify(op.payload || {})
      ]);

      if (res.rows.length > 0) {
        stats.sync_operations_log.proposedInserts++;
      } else {
        stats.sync_operations_log.updates++;
      }
    }
    stats.sync_operations_log.duplicatesSkipped = Math.max(0, stats.sync_operations_log.totalLocal - syncOpMap.size);

    // 11. Sync Conflicts (deduplicated by id)
    const conflictMap = new Map();
    for (const c of localData.sync_conflicts || []) {
      conflictMap.set(c.id, c);
    }

    for (const c of conflictMap.values()) {
      const res = await client.query(`
        INSERT INTO sync_conflicts (
          id, institution_id, operation_id, entity_type, record_id,
          local_version, server_version, conflict_reason, resolution_status,
          resolved_by, resolved_at, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO NOTHING
        RETURNING 1 AS inserted
      `, [
        c.id,
        c.institution_id || 'inst-teqverse-main',
        c.operation_id,
        c.entity_type,
        c.record_id,
        JSON.stringify(c.local_version || {}),
        JSON.stringify(c.server_version || {}),
        c.conflict_reason || '',
        c.resolution_status || 'PENDING',
        c.resolved_by || null,
        c.resolved_at || null,
        c.created_at || new Date().toISOString()
      ]);

      if (res.rows.length > 0) {
        stats.sync_conflicts.proposedInserts++;
      } else {
        stats.sync_conflicts.updates++;
      }
    }
    stats.sync_conflicts.duplicatesSkipped = Math.max(0, stats.sync_conflicts.totalLocal - conflictMap.size);

    // 12. User Audit Events (deduplicated by id)
    const auditMap = new Map();
    for (const aud of localData.user_audit_events || []) {
      auditMap.set(aud.id, aud);
    }

    for (const aud of auditMap.values()) {
      const res = await client.query(`
        INSERT INTO user_audit_events (
          id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address, timestamp
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO NOTHING
        RETURNING 1 AS inserted
      `, [
        aud.id,
        aud.institution_id || 'inst-teqverse-main',
        aud.user_id,
        aud.event_type || 'SYSTEM',
        aud.actor_id || null,
        aud.actor_name || null,
        aud.actor_role || null,
        JSON.stringify(aud.details || {}),
        aud.ip_address || '127.0.0.1',
        aud.timestamp || new Date().toISOString()
      ]);

      if (res.rows.length > 0) {
        stats.user_audit_events.proposedInserts++;
      } else {
        stats.user_audit_events.updates++;
      }
    }
    stats.user_audit_events.duplicatesSkipped = Math.max(0, stats.user_audit_events.totalLocal - auditMap.size);

    console.log('--- RECONCILIATION DRY-RUN MATRIX ---');
    console.log('Entity               | Local Items | Inserts | Updates | Skipped/Dupes');
    console.log('---------------------|-------------|---------|---------|--------------');
    for (const [entity, s] of Object.entries(stats)) {
      console.log(
        `${entity.padEnd(20)} | ${String(s.totalLocal).padStart(11)} | ${String(s.proposedInserts).padStart(7)} | ${String(s.updates).padStart(7)} | ${String(s.duplicatesSkipped).padStart(13)}`
      );
    }

    if (isDryRun) {
      await client.query('ROLLBACK');
      console.log('\n[Dry-Run Complete] Transaction rolled back cleanly. ZERO rows were modified in PostgreSQL.');
    } else {
      await client.query('COMMIT');
      console.log('\n[Commit Complete] All records committed successfully to PostgreSQL.');
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n[Migration Error - Rolled Back]:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
    process.exit(0);
  }
}

runMigration().catch(e => {
  console.error('[Fatal Error]:', e);
  process.exit(1);
});
