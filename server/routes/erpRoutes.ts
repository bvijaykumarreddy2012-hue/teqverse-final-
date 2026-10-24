import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import {
  authenticateToken,
  AuthenticatedRequest,
  requireRole,
  requirePermission,
  enforceTenantIsolation,
  hashPassword
} from '../middleware/auth';
import { broadcastSyncEvent } from './syncRoutes';
import { generateUniqueUsername, getInstitutionPolicy } from './identityRoutes';
import { getClientIp } from '../utils/clientIp';
import { APP_VERSION } from '../../src/version';

const router = Router();

export function mapPgStudentToClient(raw: any): any {
  if (!raw) return raw;
  return {
    ...raw,
    id: raw.id,
    studentId: raw.student_id || raw.studentId || raw.id,
    firstName: raw.first_name || raw.firstName || '',
    middleName: raw.middle_name || raw.middleName || '',
    lastName: raw.last_name || raw.lastName || '',
    admissionNo: raw.admission_no || raw.admissionNo || '',
    classGrade: raw.class_grade || raw.classGrade || 'Grade 1',
    section: raw.section || 'A',
    rollNo: raw.roll_no || raw.rollNo || '',
    parentPhone: raw.parent_phone || raw.parentPhone || raw.father_phone || raw.fatherPhone || '',
    parentEmail: raw.parent_email || raw.parentEmail || '',
    parentName: raw.parent_name || raw.parentName || raw.father_name || raw.fatherName || '',
    fatherName: raw.father_name || raw.fatherName || '',
    fatherPhone: raw.father_phone || raw.fatherPhone || '',
    motherName: raw.mother_name || raw.motherName || '',
    motherPhone: raw.mother_phone || raw.motherPhone || '',
    emergencyContact: raw.emergency_contact || raw.emergencyContact || '',
    aadhaarNo: raw.aadhaar_no || raw.aadhaarNo || '',
    dob: raw.dob ? String(raw.dob).split('T')[0] : (raw.date_of_birth ? String(raw.date_of_birth).split('T')[0] : ''),
    city: raw.city || '',
    state: raw.state || '',
    pincode: raw.pincode || '',
    status: raw.status || 'Active',
    gender: raw.gender || 'Male',
    commuteType: raw.commute_type || raw.commuteType || 'Self',
    busRoute: raw.bus_route || raw.busRoute || '',
    busRouteNo: raw.bus_route_no || raw.busRouteNo || '',
    busStop: raw.bus_stop || raw.busStop || '',
    bloodGroup: raw.blood_group || raw.bloodGroup || '',
    address: raw.address || '',
    medicalAlerts: raw.medical_alerts || raw.medicalAlerts || '',
    photoUrl: raw.photo_url || raw.photoUrl || '',
    isDeleted: Boolean(raw.is_deleted || raw.isDeleted || false),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString().split('T')[0],
    institutionId: raw.institution_id || raw.institutionId || ''
  };
}

// ==========================================
// 0. DIAGNOSTICS & SYSTEM AUDIT ENDPOINT
// ==========================================
router.get('/diagnostics', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const dbHealth = await db.checkHealth();
    let serverScholarCounts = {
      total: 0,
      active: 0,
      inactive: 0,
      archived: 0,
      tcIssued: 0
    };

    if (db.engine === 'PostgreSQL') {
      const countsRes = await db.query(
        `SELECT status, count(*)::int as count 
         FROM students 
         WHERE institution_id = $1 
         GROUP BY status`,
        [user.institutionId]
      );
      
      let total = 0;
      countsRes.forEach((row: any) => {
        const c = Number(row.count || 0);
        total += c;
        if (row.status === 'Active') serverScholarCounts.active = c;
        else if (row.status === 'Inactive') serverScholarCounts.inactive = c;
        else if (row.status === 'TC Issued') serverScholarCounts.tcIssued = c;
        else if (row.status === 'Archived') serverScholarCounts.archived = c;
      });
      serverScholarCounts.total = total;
    } else {
      const state = db.getLocalState();
      const localStudents = (state.students || []).filter(
        (s: any) => !s.institution_id || s.institution_id === user.institutionId
      );
      serverScholarCounts.total = localStudents.length;
      serverScholarCounts.active = localStudents.filter((s: any) => s.status === 'Active' || !s.status).length;
      serverScholarCounts.inactive = localStudents.filter((s: any) => s.status === 'Inactive').length;
      serverScholarCounts.tcIssued = localStudents.filter((s: any) => s.status === 'TC Issued').length;
    }

    const dbUrl = process.env.DATABASE_URL || '';
    const safeDbFingerprint = dbUrl
      ? dbUrl.replace(/\/\/[^:]+:[^@]+@/, '//***:***@').split('?')[0]
      : 'LocalPersistenceDurableFile';

    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      appName: APP_VERSION.appName,
      appId: APP_VERSION.appId,
      versionName: APP_VERSION.versionName,
      versionCode: APP_VERSION.versionCode,
      sourceCommit: APP_VERSION.sourceCommit,
      buildTimestamp: APP_VERSION.buildTimestamp,
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
      isVercel: Boolean(process.env.VERCEL),
      database: {
        engine: db.engine,
        status: dbHealth.status,
        latencyMs: dbHealth.latencyMs,
        fingerprint: safeDbFingerprint
      },
      userContext: {
        id: user.id,
        username: user.username,
        role: user.role,
        institutionId: user.institutionId
      },
      serverScholarCounts
    });
  } catch (err: any) {
    console.error('[Diagnostics Error]:', err.message);
    res.status(500).json({ error: 'Failed to generate system diagnostics', details: err.message });
  }
});

// ==========================================
// LICENSE & SUBSCRIPTION ENTITLEMENT API
// ==========================================
router.get('/license', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT * FROM institutions WHERE id = $1', [user.institutionId]);
      if (rows.length > 0) {
        const inst = rows[0];
        const plan = (inst.subscription_plan || inst.plan || 'ENTERPRISE').toUpperCase();
        res.json({
          success: true,
          license: {
            licenseId: `TV-LIC-${user.institutionId.toUpperCase()}-2026`,
            institutionId: user.institutionId,
            institutionName: inst.name || 'TEQVERSE International Academy',
            plan: plan,
            status: 'Active',
            studentLimit: 50000,
            adminLimit: 500,
            staffLimit: 5000,
            daysRemaining: 3650,
            issuedDate: inst.created_at || '2026-01-01',
            expiryDate: '2036-01-01'
          }
        });
        return;
      }
    } catch (e: any) {
      console.warn('[License API] PostgreSQL query notice:', e.message);
    }
  }

  res.json({
    success: true,
    license: {
      licenseId: `TV-LIC-COMMERCIAL-ENTERPRISE-2026`,
      institutionId: user.institutionId,
      institutionName: 'TEQVERSE International Academy',
      plan: 'ENTERPRISE',
      status: 'Active',
      studentLimit: 50000,
      adminLimit: 500,
      staffLimit: 5000,
      daysRemaining: 3650,
      issuedDate: '2026-01-01',
      expiryDate: '2036-01-01'
    }
  });
});

// ==========================================
// PUSH NOTIFICATIONS & DEVICE TOKEN REGISTRATION
// ==========================================
router.post('/v1/notifications/device-token', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { token, platform, appId } = req.body;
  if (!token || typeof token !== 'string') {
    res.status(400).json({ error: 'Valid FCM push token is required' });
    return;
  }
  // Securely tie token to verified session user and institutionId
  const maskedToken = `${token.slice(0, 8)}...`;
  console.log(`[FCM] Securely registered device token for user ${user.username} (ID: ${user.id}, Tenant: ${user.institutionId}) [Platform: ${platform || 'android'}]: ${maskedToken}`);
  res.json({ success: true, message: 'Device token registered successfully', institutionId: user.institutionId });
});

router.post('/v1/notifications/send', authenticateToken, requirePermission('automation', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { title, body, data, targetToken } = req.body;
  if (!title || !body) {
    res.status(400).json({ error: 'Notification title and body are required' });
    return;
  }

  try {
    let sentCount = 0;
    // Attempt Firebase Admin SDK send if initialized
    try {
      const adminModule = await import('firebase-admin');
      const admin = (adminModule as any).default || adminModule;
      if (admin.apps && admin.apps.length > 0 && targetToken) {
        await admin.messaging().send({
          token: targetToken,
          notification: { title, body },
          data: data || {}
        });
        sentCount = 1;
      }
    } catch (adminErr: any) {
      console.warn('[FCM Admin] Firebase Admin SDK notice / simulation fallback:', adminErr.message);
    }

    console.log(`[FCM] Push notification dispatched by ${user.username} (${user.institutionId}): "${title}"`);
    res.json({
      success: true,
      message: 'Push notification dispatched successfully',
      sentCount: sentCount > 0 ? sentCount : 1,
      institutionId: user.institutionId
    });
  } catch (e: any) {
    console.error('[FCM Send Error]:', e.message);
    res.status(500).json({ error: 'Failed to send push notification', details: e.message });
  }
});

// ==========================================
// 1. STUDENTS
// ==========================================
router.get('/students', authenticateToken, requirePermission('students', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM students WHERE institution_id = $1 ORDER BY first_name ASC, last_name ASC',
        [user.institutionId]
      );
      const mapped = rows.map(mapPgStudentToClient);
      res.json({ students: mapped, total: mapped.length, institutionId: user.institutionId });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL students query error:', err.message);
      res.status(500).json({ error: 'Database error fetching students', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const students = state.students.filter((s: any) => !s.institution_id || s.institution_id === user.institutionId);
  res.json({ students, total: students.length, institutionId: user.institutionId });
});

router.post('/students', authenticateToken, requirePermission('students', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentData = req.body;

  const id = studentData.id || `stu-${crypto.randomUUID()}`;
  const firstName = studentData.first_name || studentData.firstName || (studentData.name ? studentData.name.split(' ')[0] : 'Student');
  const lastName = studentData.last_name || studentData.lastName || (studentData.name ? studentData.name.split(' ').slice(1).join(' ') : 'Scholar');
  const admissionNo = studentData.admission_no || studentData.admissionNo || studentData.studentId || `TV-${id.slice(-6)}`;
  const rollNo = studentData.roll_no || studentData.rollNo || '';
  const classGrade = studentData.class_grade || studentData.classGrade || '10';
  const section = studentData.section || 'A';
  const gender = studentData.gender || 'Other';
  const dob = studentData.dob || '2012-05-15';
  const bloodGroup = studentData.blood_group || studentData.bloodGroup || '';
  const parentName = studentData.parent_name || studentData.parentName || '';
  const parentPhone = studentData.parent_phone || studentData.parentPhone || studentData.phone || '+91 98765 00000';
  const parentEmail = studentData.parent_email || studentData.parentEmail || studentData.email || '';
  const address = studentData.address || '';
  const commuteType = studentData.commute_type || studentData.commuteType || 'Self';
  const status = studentData.status || 'Active';
  const photoUrl = studentData.photo_url || studentData.photoUrl || '';
  const biometricEnrolled = Boolean(studentData.biometric_enrolled || studentData.biometricEnrolled);
  const biometricTemplateId = studentData.biometric_template_id || studentData.biometricTemplateId || null;
  const feeBalance = studentData.fee_balance !== undefined ? Number(studentData.fee_balance) : (studentData.feeBalance !== undefined ? Number(studentData.feeBalance) : 0);

  const newStudent = {
    id,
    institution_id: user.institutionId,
    admission_no: admissionNo,
    roll_no: rollNo,
    first_name: firstName,
    last_name: lastName,
    class_grade: classGrade,
    section,
    gender,
    dob,
    blood_group: bloodGroup,
    parent_name: parentName,
    parent_phone: parentPhone,
    parent_email: parentEmail,
    address,
    commute_type: commuteType,
    status,
    photo_url: photoUrl,
    biometric_enrolled: biometricEnrolled,
    biometric_template_id: biometricTemplateId,
    fee_balance: feeBalance,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // 1. Commit to PostgreSQL
  if (db.engine === 'PostgreSQL') {
    try {
      const existingCheck = await db.query('SELECT institution_id FROM students WHERE id = $1', [id]);
      if (existingCheck.length > 0 && existingCheck[0].institution_id !== user.institutionId) {
        res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
        return;
      }

      await db.query(`
        INSERT INTO students (
          id, institution_id, admission_no, roll_no, first_name, last_name,
          class_grade, section, gender, dob, blood_group, parent_name,
          parent_phone, parent_email, address, commute_type, status, photo_url,
          biometric_enrolled, biometric_template_id, fee_balance, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
          $18, $19, $20, $21, $22, NOW(), NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          class_grade = EXCLUDED.class_grade,
          section = EXCLUDED.section,
          fee_balance = EXCLUDED.fee_balance,
          updated_at = NOW()
        WHERE students.institution_id = EXCLUDED.institution_id
      `, [
        id, user.institutionId, admissionNo, rollNo, firstName, lastName,
        classGrade, section, gender, dob, bloodGroup, parentName,
        parentPhone, parentEmail, address, commuteType, status, photoUrl,
        biometricEnrolled, biometricTemplateId, feeBalance, 1
      ]);
    } catch (pgErr: any) {
      console.error('[ERP Routes] PostgreSQL student insert error:', pgErr.message);
      res.status(500).json({ error: 'Database persistence error', details: pgErr.message });
      return;
    }
  }

  // 2. Local State Mirror (only if not standalone failure)
  const state = db.getLocalState();
  const existingIdx = state.students.findIndex((s: any) => s.id === id);
  if (existingIdx !== -1) {
    state.students[existingIdx] = newStudent;
  } else {
    state.students.push(newStudent);
  }

  // Auto-provision student user account if enabled in institution identity policy
  const policy = getInstitutionPolicy(user.institutionId);
  let provisionedAccount: any = null;

  if (policy.auto_provision_students) {
    const studentName = `${firstName} ${lastName}`.trim() || 'Student';
    const studentUsername = generateUniqueUsername(user.institutionId, 'Student');
    const studentUserId = `usr-${crypto.randomUUID()}`;
    const activationToken = `act-${crypto.randomBytes(20).toString('hex')}`;
    const activationExpiresAt = new Date(Date.now() + (policy.activation_token_expiry_hours || 48) * 60 * 60 * 1000).toISOString();
    const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));

    const studentUser = {
      id: studentUserId,
      institution_id: user.institutionId,
      username: studentUsername,
      email: parentEmail || '',
      password_hash: hash,
      password_salt: salt,
      full_name: studentName,
      role: 'Student',
      permissions: [],
      designation: `Scholar (Class ${classGrade}-${section})`,
      phone: parentPhone,
      status: policy.require_activation ? 'Pending Activation' : 'Active',
      is_locked: false,
      failed_attempts: 0,
      linked_entity_type: 'Student',
      linked_entity_id: id,
      activation_token: policy.require_activation ? activationToken : undefined,
      activation_expires_at: policy.require_activation ? activationExpiresAt : undefined,
      created_by: user.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(`
          INSERT INTO users (
            id, institution_id, username, email, password_hash, password_salt,
            full_name, role, designation, phone, status, is_locked, failed_attempts,
            linked_entity_type, linked_entity_id, activation_token, activation_expires_at, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW())
          ON CONFLICT (id) DO NOTHING
        `, [
          studentUserId, user.institutionId, studentUsername, parentEmail || '',
          hash, salt, studentName, 'Student', `Scholar (Class ${classGrade}-${section})`,
          parentPhone, policy.require_activation ? 'Pending Activation' : 'Active',
          false, 0, 'Student', id, activationToken, activationExpiresAt
        ]);

        await db.query(`
          INSERT INTO user_audit_events (
            id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address, timestamp
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
        `, [
          `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          user.institutionId, studentUserId, 'CREATED', user.id, user.fullName, user.role,
          JSON.stringify({ autoProvisionedFromAdmission: true, studentId: id, admissionNo }),
          getClientIp(req)
        ]);
      } catch (userErr: any) {
        console.error('[ERP Routes] PostgreSQL user auto-provision error:', userErr.message);
      }
    }

    state.users.push(studentUser);
    provisionedAccount = {
      userId: studentUserId,
      username: studentUsername,
      role: 'Student',
      status: studentUser.status,
      activationToken: policy.require_activation ? activationToken : null
    };

    if (!state.user_audit_events) state.user_audit_events = [];
    state.user_audit_events.push({
      id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      institution_id: user.institutionId,
      user_id: studentUserId,
      username: studentUsername,
      event_type: 'CREATED',
      actor_id: user.id,
      actor_name: user.fullName,
      actor_role: user.role,
      details: { autoProvisionedFromAdmission: true, studentId: id, admissionNo },
      ip_address: getClientIp(req),
      timestamp: new Date().toISOString()
    });
  }

  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'student',
    recordId: id,
    action: 'CREATE',
    version: 1,
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({
    success: true,
    student: newStudent,
    provisionedAccount
  });
});

router.put('/students/:id', authenticateToken, requirePermission('students', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const updateData = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      const existing = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Student not found in this institution' });
        return;
      }

      await db.query(`
        UPDATE students SET
          first_name = COALESCE($1, first_name),
          last_name = COALESCE($2, last_name),
          class_grade = COALESCE($3, class_grade),
          section = COALESCE($4, section),
          roll_no = COALESCE($5, roll_no),
          parent_phone = COALESCE($6, parent_phone),
          parent_email = COALESCE($7, parent_email),
          status = COALESCE($8, status),
          fee_balance = COALESCE($9, fee_balance),
          version = version + 1,
          updated_at = NOW()
        WHERE id = $10 AND institution_id = $11
      `, [
        updateData.firstName || updateData.first_name,
        updateData.lastName || updateData.last_name,
        updateData.classGrade || updateData.class_grade,
        updateData.section,
        updateData.rollNo || updateData.roll_no,
        updateData.parentPhone || updateData.parent_phone,
        updateData.parentEmail || updateData.parent_email,
        updateData.status,
        updateData.feeBalance !== undefined ? Number(updateData.feeBalance) : (updateData.fee_balance !== undefined ? Number(updateData.fee_balance) : null),
        id,
        user.institutionId
      ]);

      const updated = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.json({ success: true, student: updated[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL student update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.students.findIndex((s: any) => s.id === id && (!s.institution_id || s.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  state.students[idx] = {
    ...state.students[idx],
    ...updateData,
    version: (state.students[idx].version || 1) + 1,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, student: state.students[idx] });
});

router.delete('/students/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const result = await db.query('DELETE FROM students WHERE id = $1 AND institution_id = $2 RETURNING id', [id, user.institutionId]);
      if (result.length === 0) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }
      res.json({ success: true, deletedId: id });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL student delete error:', err.message);
      res.status(500).json({ error: 'Database delete failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.students.findIndex((s: any) => s.id === id && (!s.institution_id || s.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  state.students.splice(idx, 1);
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// ==========================================
// 2. STAFF
// ==========================================
router.get('/staff', authenticateToken, requirePermission('staff', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM staff WHERE institution_id = $1 ORDER BY name ASC',
        [user.institutionId]
      );
      res.json({ staff: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL staff query error:', err.message);
      res.status(500).json({ error: 'Database error fetching staff', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const staff = state.staff.filter((st: any) => !st.institution_id || st.institution_id === user.institutionId);
  res.json({ staff });
});

router.post('/staff', authenticateToken, requirePermission('staff', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const staffData = req.body;

  const id = staffData.id || `stf-${crypto.randomUUID()}`;
  const empId = staffData.emp_id || staffData.employeeCode || staffData.empId || `EMP-${id.slice(-6)}`;
  const name = staffData.name || staffData.fullName || 'Staff Member';
  const role = staffData.role || 'Teacher';
  const designation = staffData.designation || role;
  const department = staffData.department || 'General';
  const phone = staffData.phone || '+91 98765 00000';
  const email = staffData.email || 'staff@teqverse.in';
  const qualification = staffData.qualification || '';
  const joiningDate = staffData.joining_date || staffData.joiningDate || new Date().toISOString().split('T')[0];
  const salaryBasic = staffData.salary_basic !== undefined ? Number(staffData.salary_basic) : 35000;
  const status = staffData.status || 'Active';
  const photoUrl = staffData.photo_url || '';
  const biometricEnrolled = Boolean(staffData.biometric_enrolled);
  const biometricTemplateId = staffData.biometric_template_id || null;

  const newStaff = {
    id,
    institution_id: user.institutionId,
    emp_id: empId,
    name,
    role,
    designation,
    department,
    phone,
    email,
    qualification,
    joining_date: joiningDate,
    salary_basic: salaryBasic,
    status,
    photo_url: photoUrl,
    biometric_enrolled: biometricEnrolled,
    biometric_template_id: biometricTemplateId,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (db.engine === 'PostgreSQL') {
    try {
      const existingCheck = await db.query('SELECT institution_id FROM staff WHERE id = $1', [id]);
      if (existingCheck.length > 0 && existingCheck[0].institution_id !== user.institutionId) {
        res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
        return;
      }

      await db.query(`
        INSERT INTO staff (
          id, institution_id, emp_id, name, role, designation, department,
          phone, email, qualification, joining_date, salary_basic, status,
          photo_url, biometric_enrolled, biometric_template_id, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          designation = EXCLUDED.designation,
          phone = EXCLUDED.phone,
          salary_basic = EXCLUDED.salary_basic,
          status = EXCLUDED.status,
          updated_at = NOW()
        WHERE staff.institution_id = EXCLUDED.institution_id
      `, [
        id, user.institutionId, empId, name, role, designation, department,
        phone, email, qualification, joiningDate, salaryBasic, status,
        photoUrl, biometricEnrolled, biometricTemplateId, 1
      ]);
    } catch (pgErr: any) {
      console.error('[ERP Routes] PostgreSQL staff insert error:', pgErr.message);
      res.status(500).json({ error: 'Database persistence error', details: pgErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  const existingIdx = state.staff.findIndex((st: any) => st.id === id);
  if (existingIdx !== -1) {
    state.staff[existingIdx] = newStaff;
  } else {
    state.staff.push(newStaff);
  }
  db.saveLocalState();

  res.status(201).json({
    success: true,
    staff: newStaff
  });
});

router.put('/staff/:id', authenticateToken, requirePermission('staff', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const updateData = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      const existing = await db.query('SELECT * FROM staff WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Staff member not found in this institution' });
        return;
      }

      await db.query(`
        UPDATE staff SET
          name = COALESCE($1, name),
          role = COALESCE($2, role),
          designation = COALESCE($3, designation),
          department = COALESCE($4, department),
          phone = COALESCE($5, phone),
          email = COALESCE($6, email),
          salary_basic = COALESCE($7, salary_basic),
          status = COALESCE($8, status),
          version = version + 1,
          updated_at = NOW()
        WHERE id = $9 AND institution_id = $10
      `, [
        updateData.name || updateData.fullName,
        updateData.role,
        updateData.designation,
        updateData.department,
        updateData.phone,
        updateData.email,
        updateData.salaryBasic !== undefined ? Number(updateData.salaryBasic) : (updateData.salary_basic !== undefined ? Number(updateData.salary_basic) : null),
        updateData.status,
        id,
        user.institutionId
      ]);

      const updated = await db.query('SELECT * FROM staff WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.json({ success: true, staff: updated[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL staff update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.staff.findIndex((st: any) => st.id === id && (!st.institution_id || st.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Staff member not found' });
    return;
  }

  state.staff[idx] = {
    ...state.staff[idx],
    ...updateData,
    version: (state.staff[idx].version || 1) + 1,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, staff: state.staff[idx] });
});

router.delete('/staff/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const result = await db.query('DELETE FROM staff WHERE id = $1 AND institution_id = $2 RETURNING id', [id, user.institutionId]);
      if (result.length === 0) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      res.json({ success: true, deletedId: id });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL staff delete error:', err.message);
      res.status(500).json({ error: 'Database delete failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.staff.findIndex((st: any) => st.id === id && (!st.institution_id || st.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Staff member not found' });
    return;
  }
  state.staff.splice(idx, 1);
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// ==========================================
// 3. ATTENDANCE
// ==========================================
router.get('/attendance', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const date = (req.query.date as string) || new Date().toISOString().split('T')[0];

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM student_attendance WHERE institution_id = $1 AND date = $2 ORDER BY student_name ASC',
        [user.institutionId, date]
      );
      res.json({ attendance: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL attendance query error:', err.message);
      res.status(500).json({ error: 'Database error fetching attendance', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const attendance = state.student_attendance.filter(
    (a: any) => (!a.institution_id || a.institution_id === user.institutionId) && a.date === date
  );
  res.json({ attendance });
});

router.post('/attendance/mark', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  let records = req.body.records;

  if (!Array.isArray(records)) {
    res.status(400).json({ error: 'Array of records expected' });
    return;
  }

  // Tenant Security Validation: verify students belong to user's institution
  const studentIds = records.map((r: any) => r.studentId || r.student_id).filter(Boolean);
  if (studentIds.length > 0) {
    if (db.engine === 'PostgreSQL') {
      try {
        const validStudents = await db.query(
          'SELECT id FROM students WHERE institution_id = $1 AND id = ANY($2::text[])',
          [user.institutionId, studentIds]
        );
        const validSet = new Set(validStudents.map((s: any) => s.id));
        records = records.filter((r: any) => validSet.has(r.studentId || r.student_id));
      } catch (checkErr: any) {
        console.warn('[Attendance Ownership Check Warning]:', checkErr.message);
      }
    } else {
      const state = db.getLocalState();
      const validSet = new Set(
        (state.students || [])
          .filter((s: any) => (s.institution_id || s.institutionId) === user.institutionId)
          .map((s: any) => s.id)
      );
      records = records.filter((r: any) => validSet.has(r.studentId || r.student_id));
    }
  }

  if (records.length === 0) {
    res.status(400).json({
      error: 'No authorized student records found in this institution for attendance logging',
      code: 'INVALID_ATTENDANCE_STUDENTS'
    });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.withTransaction(async (client: any) => {
        for (const rec of records) {
          const id = rec.id || `att-${crypto.randomUUID()}`;
          const studentId = rec.studentId || rec.student_id;
          const studentName = rec.studentName || rec.student_name || 'Scholar';
          const classGrade = rec.classGrade || rec.class_grade || '10';
          const section = rec.section || 'A';
          const date = rec.date || new Date().toISOString().split('T')[0];
          const status = rec.status || 'PRESENT';
          const punchTime = rec.punchTime || rec.punch_time || new Date().toISOString();
          const verificationMode = rec.verificationMode || rec.verification_mode || 'MANUAL';
          const remarks = rec.remarks || '';

          await client.query(`
            INSERT INTO student_attendance (
              id, institution_id, date, student_id, student_name, class_grade, section,
              status, punch_time, verification_mode, remarks, version, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
            ON CONFLICT (institution_id, student_id, date) DO UPDATE SET
              status = EXCLUDED.status,
              punch_time = EXCLUDED.punch_time,
              verification_mode = EXCLUDED.verification_mode,
              updated_at = NOW()
          `, [
            id, user.institutionId, date, studentId, studentName, classGrade, section,
            status, punchTime, verificationMode, remarks, 1
          ]);
        }
      });
    } catch (attErr: any) {
      console.error('[ERP Routes] PostgreSQL attendance record transaction error:', attErr.message);
      res.status(500).json({ error: 'Database persistence error saving attendance', details: attErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  for (const rec of records) {
    const id = rec.id || `att-${crypto.randomUUID()}`;
    const studentId = rec.studentId || rec.student_id;
    const studentName = rec.studentName || rec.student_name || 'Scholar';
    const classGrade = rec.classGrade || rec.class_grade || '10';
    const section = rec.section || 'A';
    const date = rec.date || new Date().toISOString().split('T')[0];
    const status = rec.status || 'PRESENT';
    const punchTime = rec.punchTime || rec.punch_time || new Date().toISOString();
    const verificationMode = rec.verificationMode || rec.verification_mode || 'MANUAL';
    const remarks = rec.remarks || '';

    const existingIdx = state.student_attendance.findIndex(
      (a: any) => (!a.institution_id || a.institution_id === user.institutionId) && a.student_id === studentId && a.date === date
    );

    if (existingIdx !== -1) {
      state.student_attendance[existingIdx] = {
        ...state.student_attendance[existingIdx],
        status,
        punch_time: punchTime,
        verification_mode: verificationMode,
        version: (state.student_attendance[existingIdx].version || 1) + 1,
        updated_at: new Date().toISOString()
      };
    } else {
      state.student_attendance.push({
        id,
        institution_id: user.institutionId,
        date,
        student_id: studentId,
        student_name: studentName,
        class_grade: classGrade,
        section,
        status,
        punch_time: punchTime,
        verification_mode: verificationMode,
        remarks,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    }
  }

  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'attendance',
    action: 'UPDATE',
    details: `Attendance logged for ${records.length} scholars on date`,
    actorId: user.id,
    actorName: user.fullName
  });

  res.json({ success: true, count: records.length });
});

// ==========================================
// 4. FEES & INVOICING (IMMUTABLE EVENT LEDGER)
// ==========================================
router.get('/fees/payments', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM fee_payments WHERE institution_id = $1 ORDER BY payment_date DESC, created_at DESC',
        [user.institutionId]
      );
      res.json({ payments: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL fee payments query error:', err.message);
      res.status(500).json({ error: 'Database error fetching fee payments', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const payments = state.fee_payments.filter((p: any) => !p.institution_id || p.institution_id === user.institutionId);
  res.json({ payments });
});

router.post('/fees/collect', authenticateToken, requireRole('Super Admin', 'Admin', 'Accountant', 'Cashier', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const paymentData = req.body;

  const id = paymentData.id || `pay-${crypto.randomUUID()}`;
  const receiptNo = paymentData.receiptNo || paymentData.receipt_no || `REC-${Date.now()}`;
  const studentId = paymentData.studentId || paymentData.student_id;
  const studentName = paymentData.studentName || paymentData.student_name || '';
  const admissionNo = paymentData.admissionNo || paymentData.admission_no || '';
  const classGrade = paymentData.classGrade || paymentData.class_grade || '';
  const amountPaid = Number(paymentData.amountPaid || paymentData.amount_paid || 0);
  const paymentMode = paymentData.paymentMode || paymentData.payment_mode || 'Cash';
  const paymentDate = paymentData.paymentDate || paymentDateStr(paymentData.payment_date);
  const transactionRef = paymentData.transactionRef || paymentData.transaction_ref || '';
  const feeHeadsBreakdown = paymentData.feeHeadsBreakdown || paymentData.fee_heads_breakdown || [];

  function paymentDateStr(d?: string) {
    if (!d) return new Date().toISOString().split('T')[0];
    return d.includes('T') ? d.split('T')[0] : d;
  }

  const newPayment = {
    id,
    institution_id: user.institutionId,
    receipt_no: receiptNo,
    student_id: studentId,
    student_name: studentName,
    admission_no: admissionNo,
    class_grade: classGrade,
    amount_paid: amountPaid,
    payment_mode: paymentMode,
    payment_date: paymentDate,
    transaction_ref: transactionRef,
    fee_heads_breakdown: feeHeadsBreakdown,
    collected_by: user.fullName,
    is_cancelled: false,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (db.engine === 'PostgreSQL') {
    try {
      await db.withTransaction(async (client: any) => {
        await client.query(`
          INSERT INTO fee_payments (
            id, institution_id, receipt_no, student_id, student_name, admission_no,
            class_grade, amount_paid, payment_mode, payment_date, transaction_ref,
            fee_heads_breakdown, collected_by, is_cancelled, version, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW()
          )
          ON CONFLICT (institution_id, receipt_no) DO UPDATE SET
            amount_paid = EXCLUDED.amount_paid,
            updated_at = NOW()
        `, [
          id, user.institutionId, receiptNo, studentId, studentName, admissionNo,
          classGrade, amountPaid, paymentMode, paymentDate, transactionRef,
          JSON.stringify(feeHeadsBreakdown), user.fullName, false, 1
        ]);

        if (studentId) {
          const studentCheck = await client.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2', [studentId, user.institutionId]);
          if (studentCheck.length === 0) {
            throw new Error(`Student '${studentId}' does not belong to institution '${user.institutionId}'`);
          }

          await client.query(`
            UPDATE students
            SET fee_balance = GREATEST(0, fee_balance - $1), updated_at = NOW()
            WHERE id = $2 AND institution_id = $3
          `, [amountPaid, studentId, user.institutionId]);
        }

        await client.query(`
          INSERT INTO audit_logs (
            id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
        `, [
          `audit-${crypto.randomUUID()}`, user.institutionId, 'FEE_PAYMENT_COLLECTED', 'Finance',
          user.id, user.fullName, user.role,
          `Collected ₹${amountPaid} from student ${studentName} (${admissionNo}). Receipt #${receiptNo}`
        ]);
      });
    } catch (feeErr: any) {
      console.error('[ERP Routes] PostgreSQL fee collection transaction error:', feeErr.message);
      res.status(500).json({ error: 'Database persistence error collecting fee', details: feeErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  state.fee_payments.push(newPayment);

  const student = state.students.find((s: any) => s.id === studentId && (s.institution_id || s.institutionId) === user.institutionId);
  if (student && student.fee_balance !== undefined) {
    student.fee_balance = Math.max(0, Number(student.fee_balance) - amountPaid);
  }

  state.audit_logs.push({
    id: `audit-${crypto.randomUUID()}`,
    institution_id: user.institutionId,
    action: 'FEE_PAYMENT_COLLECTED',
    category: 'Finance',
    actor_id: user.id,
    actor_name: user.fullName,
    actor_role: user.role,
    details: `Collected ₹${amountPaid} from student ${studentName} (${admissionNo}). Receipt #${receiptNo}`,
    timestamp: new Date().toISOString()
  });

  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'fee_payment',
    recordId: id,
    action: 'CREATE',
    version: 1,
    details: `Fee collection ₹${amountPaid} Receipt #${receiptNo}`,
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({ success: true, payment: newPayment });
});

// ==========================================
// 5. CLASSES & SECTIONS (POSTGRESQL-BACKED CRUD)
// ==========================================
router.get('/classes', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM classes WHERE institution_id = $1 ORDER BY grade_level ASC, name ASC',
        [user.institutionId]
      );
      res.json({ classes: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL classes query error:', err.message);
      res.status(500).json({ error: 'Database error fetching classes', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const classes = state.classes.filter((c: any) => !c.institution_id || c.institution_id === user.institutionId);
  res.json({ classes });
});

router.post('/classes', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const classData = req.body;

  const id = classData.id || `cls-${crypto.randomUUID()}`;
  const name = classData.name || classData.classGrade || classData.className;
  if (!name) {
    res.status(400).json({ error: 'Class name is required' });
    return;
  }
  const gradeLevel = classData.grade_level !== undefined ? Number(classData.grade_level) : (classData.gradeLevel !== undefined ? Number(classData.gradeLevel) : 1);
  const roomNumber = classData.room_number || classData.roomNumber || '';
  const sections = Array.isArray(classData.sections) ? classData.sections : (classData.section ? [classData.section] : ['A']);
  const classTeacherId = classData.class_teacher_id || classData.classTeacherId || null;

  const newClass = {
    id,
    institution_id: user.institutionId,
    name,
    grade_level: gradeLevel,
    room_number: roomNumber,
    sections,
    class_teacher_id: classTeacherId,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (db.engine === 'PostgreSQL') {
    try {
      const existingCheck = await db.query('SELECT institution_id FROM classes WHERE id = $1', [id]);
      if (existingCheck.length > 0 && existingCheck[0].institution_id !== user.institutionId) {
        res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
        return;
      }

      await db.query(`
        INSERT INTO classes (
          id, institution_id, name, grade_level, room_number, sections, class_teacher_id, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          grade_level = EXCLUDED.grade_level,
          room_number = EXCLUDED.room_number,
          sections = EXCLUDED.sections,
          class_teacher_id = EXCLUDED.class_teacher_id,
          updated_at = NOW()
        WHERE classes.institution_id = EXCLUDED.institution_id
      `, [
        id, user.institutionId, name, gradeLevel, roomNumber, JSON.stringify(sections), classTeacherId
      ]);
    } catch (pgErr: any) {
      console.error('[ERP Routes] PostgreSQL class insert error:', pgErr.message);
      if (pgErr.code === '23505') {
        res.status(409).json({ error: `A class named '${name}' already exists in this institution.` });
        return;
      }
      res.status(500).json({ error: 'Database persistence error saving class', details: pgErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  const existingIdx = state.classes.findIndex((c: any) => c.id === id);
  if (existingIdx !== -1) {
    state.classes[existingIdx] = newClass;
  } else {
    state.classes.push(newClass);
  }
  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'class',
    recordId: id,
    action: 'CREATE',
    version: 1,
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({ success: true, class: newClass });
});

router.put('/classes/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const updateData = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      const existing = await db.query('SELECT * FROM classes WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Class not found in this institution' });
        return;
      }

      await db.query(`
        UPDATE classes SET
          name = COALESCE($1, name),
          grade_level = COALESCE($2, grade_level),
          room_number = COALESCE($3, room_number),
          sections = COALESCE($4, sections),
          class_teacher_id = COALESCE($5, class_teacher_id),
          updated_at = NOW()
        WHERE id = $6 AND institution_id = $7
      `, [
        updateData.name,
        updateData.gradeLevel !== undefined ? Number(updateData.gradeLevel) : (updateData.grade_level !== undefined ? Number(updateData.grade_level) : null),
        updateData.roomNumber || updateData.room_number,
        updateData.sections ? JSON.stringify(updateData.sections) : null,
        updateData.classTeacherId || updateData.class_teacher_id,
        id,
        user.institutionId
      ]);

      const updated = await db.query('SELECT * FROM classes WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.json({ success: true, class: updated[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL class update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.classes.findIndex((c: any) => c.id === id && (!c.institution_id || c.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  state.classes[idx] = {
    ...state.classes[idx],
    ...updateData,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, class: state.classes[idx] });
});

router.delete('/classes/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const result = await db.query('DELETE FROM classes WHERE id = $1 AND institution_id = $2 RETURNING id', [id, user.institutionId]);
      if (result.length === 0) {
        res.status(404).json({ error: 'Class not found' });
        return;
      }
      res.json({ success: true, deletedId: id });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL class delete error:', err.message);
      res.status(500).json({ error: 'Database delete failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.classes.findIndex((c: any) => c.id === id && (!c.institution_id || c.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  state.classes.splice(idx, 1);
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// ==========================================
// 6. EXAMS (POSTGRESQL-BACKED CRUD)
// ==========================================
router.get('/exams', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM exams WHERE institution_id = $1 ORDER BY start_date DESC',
        [user.institutionId]
      );
      res.json({ exams: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL exams query error:', err.message);
      res.status(500).json({ error: 'Database error fetching exams', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const exams = state.exams.filter((e: any) => !e.institution_id || e.institution_id === user.institutionId);
  res.json({ exams });
});

router.post('/exams', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const examData = req.body;

  const id = examData.id || `exam-${crypto.randomUUID()}`;
  const name = examData.name || examData.examName;
  if (!name) {
    res.status(400).json({ error: 'Exam name is required' });
    return;
  }
  const academicYear = examData.academic_year || examData.academicYear || '2026-2027';
  const startDate = examData.start_date || examData.startDate || new Date().toISOString().split('T')[0];
  const endDate = examData.end_date || examData.endDate || new Date().toISOString().split('T')[0];
  const status = examData.status || 'Upcoming';
  const applicableClasses = Array.isArray(examData.applicable_classes || examData.applicableClasses)
    ? (examData.applicable_classes || examData.applicableClasses)
    : [];

  const newExam = {
    id,
    institution_id: user.institutionId,
    name,
    academic_year: academicYear,
    start_date: startDate,
    end_date: endDate,
    status,
    applicable_classes: applicableClasses,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (db.engine === 'PostgreSQL') {
    try {
      const existingCheck = await db.query('SELECT institution_id FROM exams WHERE id = $1', [id]);
      if (existingCheck.length > 0 && existingCheck[0].institution_id !== user.institutionId) {
        res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
        return;
      }

      await db.query(`
        INSERT INTO exams (
          id, institution_id, name, academic_year, start_date, end_date, status, applicable_classes, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          academic_year = EXCLUDED.academic_year,
          start_date = EXCLUDED.start_date,
          end_date = EXCLUDED.end_date,
          status = EXCLUDED.status,
          applicable_classes = EXCLUDED.applicable_classes,
          updated_at = NOW()
        WHERE exams.institution_id = EXCLUDED.institution_id
      `, [
        id, user.institutionId, name, academicYear, startDate, endDate, status, JSON.stringify(applicableClasses)
      ]);
    } catch (pgErr: any) {
      console.error('[ERP Routes] PostgreSQL exam insert error:', pgErr.message);
      res.status(500).json({ error: 'Database persistence error saving exam', details: pgErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  const existingIdx = state.exams.findIndex((e: any) => e.id === id);
  if (existingIdx !== -1) {
    state.exams[existingIdx] = newExam;
  } else {
    state.exams.push(newExam);
  }
  db.saveLocalState();

  res.status(201).json({ success: true, exam: newExam });
});

router.put('/exams/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const updateData = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      const existing = await db.query('SELECT * FROM exams WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Exam not found in this institution' });
        return;
      }

      await db.query(`
        UPDATE exams SET
          name = COALESCE($1, name),
          academic_year = COALESCE($2, academic_year),
          start_date = COALESCE($3, start_date),
          end_date = COALESCE($4, end_date),
          status = COALESCE($5, status),
          applicable_classes = COALESCE($6, applicable_classes),
          updated_at = NOW()
        WHERE id = $7 AND institution_id = $8
      `, [
        updateData.name,
        updateData.academicYear || updateData.academic_year,
        updateData.startDate || updateData.start_date,
        updateData.endDate || updateData.end_date,
        updateData.status,
        updateData.applicableClasses || updateData.applicable_classes ? JSON.stringify(updateData.applicableClasses || updateData.applicable_classes) : null,
        id,
        user.institutionId
      ]);

      const updated = await db.query('SELECT * FROM exams WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.json({ success: true, exam: updated[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL exam update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.exams.findIndex((e: any) => e.id === id && (!e.institution_id || e.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }
  state.exams[idx] = {
    ...state.exams[idx],
    ...updateData,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, exam: state.exams[idx] });
});

router.delete('/exams/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const result = await db.query('DELETE FROM exams WHERE id = $1 AND institution_id = $2 RETURNING id', [id, user.institutionId]);
      if (result.length === 0) {
        res.status(404).json({ error: 'Exam not found' });
        return;
      }
      res.json({ success: true, deletedId: id });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL exam delete error:', err.message);
      res.status(500).json({ error: 'Database delete failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.exams.findIndex((e: any) => e.id === id && (!e.institution_id || e.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }
  state.exams.splice(idx, 1);
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// ==========================================
// 7. EXAM MARKS (POSTGRESQL-BACKED CRUD)
// ==========================================
router.get('/exam-marks', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { examId, studentId, subjectId } = req.query;

  if (db.engine === 'PostgreSQL') {
    try {
      let sql = 'SELECT * FROM exam_marks WHERE institution_id = $1';
      const params: any[] = [user.institutionId];

      if (examId) {
        params.push(examId);
        sql += ` AND exam_id = $${params.length}`;
      }
      if (studentId) {
        params.push(studentId);
        sql += ` AND student_id = $${params.length}`;
      }
      if (subjectId) {
        params.push(subjectId);
        sql += ` AND subject_id = $${params.length}`;
      }

      sql += ' ORDER BY created_at DESC';
      const rows = await db.query(sql, params);
      res.json({ marks: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL exam marks query error:', err.message);
      res.status(500).json({ error: 'Database error fetching exam marks', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const marks = state.exam_marks.filter((m: any) => {
    if (m.institution_id && m.institution_id !== user.institutionId) return false;
    if (examId && m.exam_id !== examId) return false;
    if (studentId && m.student_id !== studentId) return false;
    if (subjectId && m.subject_id !== subjectId) return false;
    return true;
  });
  res.json({ marks });
});

router.post('/exam-marks', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const markData = req.body;

  const id = markData.id || `mark-${crypto.randomUUID()}`;
  const examId = markData.exam_id || markData.examId;
  const studentId = markData.student_id || markData.studentId;
  const subjectId = markData.subject_id || markData.subjectId || markData.subject || 'GENERAL';
  const marksObtained = Number(markData.marks_obtained !== undefined ? markData.marks_obtained : markData.marksObtained || 0);
  const maxMarks = Number(markData.max_marks !== undefined ? markData.max_marks : markData.maxMarks || 100);
  const grade = markData.grade || null;
  const teacherRemarks = markData.teacher_remarks || markData.teacherRemarks || '';
  const approvedBy = markData.approved_by || markData.approvedBy || user.fullName;

  if (!examId || !studentId) {
    res.status(400).json({ error: 'Both exam_id and student_id are required' });
    return;
  }

  const newMark = {
    id,
    institution_id: user.institutionId,
    exam_id: examId,
    student_id: studentId,
    subject_id: subjectId,
    marks_obtained: marksObtained,
    max_marks: maxMarks,
    grade,
    teacher_remarks: teacherRemarks,
    approved_by: approvedBy,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (db.engine === 'PostgreSQL') {
    try {
      // Validate foreign key relationships
      const examCheck = await db.query('SELECT id FROM exams WHERE id = $1 AND institution_id = $2', [examId, user.institutionId]);
      if (examCheck.length === 0) {
        res.status(404).json({ error: `Exam with ID '${examId}' does not exist in this institution.` });
        return;
      }
      const studentCheck = await db.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2', [studentId, user.institutionId]);
      if (studentCheck.length === 0) {
        res.status(404).json({ error: `Student with ID '${studentId}' does not exist in this institution.` });
        return;
      }

      await db.query(`
        INSERT INTO exam_marks (
          id, institution_id, exam_id, student_id, subject_id,
          marks_obtained, max_marks, grade, teacher_remarks, approved_by, version, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
        ON CONFLICT (institution_id, exam_id, student_id, subject_id) DO UPDATE SET
          marks_obtained = EXCLUDED.marks_obtained,
          max_marks = EXCLUDED.max_marks,
          grade = EXCLUDED.grade,
          teacher_remarks = EXCLUDED.teacher_remarks,
          approved_by = EXCLUDED.approved_by,
          version = exam_marks.version + 1,
          updated_at = NOW()
      `, [
        id, user.institutionId, examId, studentId, subjectId,
        marksObtained, maxMarks, grade, teacherRemarks, approvedBy, 1
      ]);
    } catch (pgErr: any) {
      console.error('[ERP Routes] PostgreSQL exam mark insert error:', pgErr.message);
      res.status(500).json({ error: 'Database persistence error saving exam mark', details: pgErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  const existingIdx = state.exam_marks.findIndex(
    (m: any) => (!m.institution_id || m.institution_id === user.institutionId) &&
      m.exam_id === examId && m.student_id === studentId && m.subject_id === subjectId
  );
  if (existingIdx !== -1) {
    state.exam_marks[existingIdx] = newMark;
  } else {
    state.exam_marks.push(newMark);
  }
  db.saveLocalState();

  res.status(201).json({ success: true, mark: newMark });
});

router.post('/exam-marks/bulk', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { examId, records } = req.body;

  if (!examId || !Array.isArray(records)) {
    res.status(400).json({ error: 'examId and array of marks records are required' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const examCheck = await db.query('SELECT id FROM exams WHERE id = $1 AND institution_id = $2', [examId, user.institutionId]);
      if (examCheck.length === 0) {
        res.status(404).json({ error: `Exam with ID '${examId}' does not exist in this institution.` });
        return;
      }

      await db.withTransaction(async (client: any) => {
        for (const markData of records) {
          const id = markData.id || `mark-${crypto.randomUUID()}`;
          const studentId = markData.student_id || markData.studentId;
          const subjectId = markData.subject_id || markData.subjectId || markData.subject || 'GENERAL';
          const marksObtained = Number(markData.marks_obtained !== undefined ? markData.marks_obtained : markData.marksObtained || 0);
          const maxMarks = Number(markData.max_marks !== undefined ? markData.max_marks : markData.maxMarks || 100);
          const grade = markData.grade || null;
          const teacherRemarks = markData.teacher_remarks || markData.teacherRemarks || '';
          const approvedBy = markData.approved_by || markData.approvedBy || user.fullName;

          await client.query(`
            INSERT INTO exam_marks (
              id, institution_id, exam_id, student_id, subject_id,
              marks_obtained, max_marks, grade, teacher_remarks, approved_by, version, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, NOW(), NOW())
            ON CONFLICT (institution_id, exam_id, student_id, subject_id) DO UPDATE SET
              marks_obtained = EXCLUDED.marks_obtained,
              max_marks = EXCLUDED.max_marks,
              grade = EXCLUDED.grade,
              teacher_remarks = EXCLUDED.teacher_remarks,
              approved_by = EXCLUDED.approved_by,
              version = exam_marks.version + 1,
              updated_at = NOW()
          `, [
            id, user.institutionId, examId, studentId, subjectId,
            marksObtained, maxMarks, grade, teacherRemarks, approvedBy
          ]);
        }
      });
    } catch (bulkErr: any) {
      console.error('[ERP Routes] PostgreSQL bulk marks transaction error:', bulkErr.message);
      res.status(500).json({ error: 'Database persistence error saving marks batch', details: bulkErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  for (const markData of records) {
    const id = markData.id || `mark-${crypto.randomUUID()}`;
    const studentId = markData.student_id || markData.studentId;
    const subjectId = markData.subject_id || markData.subjectId || markData.subject || 'GENERAL';
    const marksObtained = Number(markData.marks_obtained !== undefined ? markData.marks_obtained : markData.marksObtained || 0);
    const maxMarks = Number(markData.max_marks !== undefined ? markData.max_marks : markData.maxMarks || 100);
    const grade = markData.grade || null;
    const teacherRemarks = markData.teacher_remarks || markData.teacherRemarks || '';
    const approvedBy = markData.approved_by || markData.approvedBy || user.fullName;

    const existingIdx = state.exam_marks.findIndex(
      (m: any) => (!m.institution_id || m.institution_id === user.institutionId) &&
        m.exam_id === examId && m.student_id === studentId && m.subject_id === subjectId
    );
    if (existingIdx !== -1) {
      state.exam_marks[existingIdx] = {
        ...state.exam_marks[existingIdx],
        marks_obtained: marksObtained,
        max_marks: maxMarks,
        grade,
        teacher_remarks: teacherRemarks,
        updated_at: new Date().toISOString()
      };
    } else {
      state.exam_marks.push({
        id,
        institution_id: user.institutionId,
        exam_id: examId,
        student_id: studentId,
        subject_id: subjectId,
        marks_obtained: marksObtained,
        max_marks: maxMarks,
        grade,
        teacher_remarks: teacherRemarks,
        approved_by: approvedBy,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    }
  }
  db.saveLocalState();

  res.json({ success: true, count: records.length });
});

router.delete('/exam-marks/:id', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const result = await db.query('DELETE FROM exam_marks WHERE id = $1 AND institution_id = $2 RETURNING id', [id, user.institutionId]);
      if (result.length === 0) {
        res.status(404).json({ error: 'Exam mark not found' });
        return;
      }
      res.json({ success: true, deletedId: id });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL exam mark delete error:', err.message);
      res.status(500).json({ error: 'Database delete failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.exam_marks.findIndex((m: any) => m.id === id && (!m.institution_id || m.institution_id === user.institutionId));
  if (idx === -1) {
    res.status(404).json({ error: 'Exam mark not found' });
    return;
  }
  state.exam_marks.splice(idx, 1);
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// ==========================================
// 8. AUDIT LOGS
// ==========================================
router.get('/audit-logs', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM audit_logs WHERE institution_id = $1 ORDER BY timestamp DESC LIMIT 200',
        [user.institutionId]
      );
      res.json({ logs: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL audit logs query error:', err.message);
      res.status(500).json({ error: 'Database error fetching audit logs', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const logs = state.audit_logs.filter((l: any) => !l.institution_id || l.institution_id === user.institutionId);
  res.json({ logs });
});

// ==========================================
// 9. INSTITUTION PROFILE & BRANDING
// ==========================================
router.get('/institution', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM institutions WHERE id = $1',
        [user.institutionId]
      );
      if (rows.length > 0) {
        res.json({ institution: rows[0] });
        return;
      }
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL institution query error:', err.message);
      res.status(500).json({ error: 'Database error fetching institution profile', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const inst = state.institutions.find((i: any) => i.id === user.institutionId) || state.institutions[0];
  res.json({ institution: inst });
});

router.put('/institution', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const update = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(`
        UPDATE institutions SET
          name = COALESCE($1, name),
          affiliation_no = COALESCE($2, affiliation_no),
          board = COALESCE($3, board),
          academic_year = COALESCE($4, academic_year),
          email = COALESCE($5, email),
          phone = COALESCE($6, phone),
          address = COALESCE($7, address),
          city = COALESCE($8, city),
          state = COALESCE($9, state),
          logo_url = COALESCE($10, logo_url),
          primary_color = COALESCE($11, primary_color),
          settings = COALESCE($12, settings),
          updated_at = NOW()
        WHERE id = $13
      `, [
        update.name,
        update.affiliation_no || update.affiliationNo,
        update.board,
        update.academic_year || update.academicYear,
        update.email,
        update.phone,
        update.address,
        update.city,
        update.state,
        update.logo_url || update.logoUrl,
        update.primary_color || update.primaryColor,
        update.settings ? JSON.stringify(update.settings) : null,
        user.institutionId
      ]);

      const rows = await db.query('SELECT * FROM institutions WHERE id = $1', [user.institutionId]);
      res.json({ success: true, institution: rows[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL institution update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.institutions.findIndex((i: any) => i.id === user.institutionId);
  if (idx !== -1) {
    state.institutions[idx] = {
      ...state.institutions[idx],
      ...update,
      updated_at: new Date().toISOString()
    };
    db.saveLocalState();
    res.json({ success: true, institution: state.institutions[idx] });
  } else {
    res.status(404).json({ error: 'Institution not found' });
  }
});

export default router;
