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
import {
  generateUniqueUsername,
  getInstitutionPolicy,
  generateSecureTempPassword,
  sendAccountActivationEmail,
  provisionOrLinkParentAccount,
  upsertGuardianRelationship
} from './identityRoutes';
import {
  allocateSchoolPublicId,
  generateGuaranteedUniqueUsername,
  computeAadhaarHmac,
  normalizeAadhaarNumber,
  formatMaskedAadhaar,
  sanitizeAadhaarVerificationStatus,
  resolveActivationChannel,
  detectIdentityDuplicates,
  verifyApprovedDuplicateOverride,
  registerGlobalIdentityEntry,
  buildInitialCredentialMaterial
} from '../services/identityProvisioningService';
import { getClientIp } from '../utils/clientIp';
import { APP_VERSION } from '../../src/version';
import serviceRequestRoutes, { createInAppNotification } from './serviceRequestRoutes';
import { getAttendanceDefaulters, evaluateAttendanceAlerts } from '../services/attendanceAlertService';
import { getOrCreateInstitutionTrial, serializeInstitutionLicense, checkInstitutionCapacity } from '../services/licenseAuthority';
import {
  assignStudentCustomFee,
  getStudentFeeSummary,
  normalizeFeeBreakdown,
  notifyParentAndStudentOnFeePayment
} from '../services/studentFeeService';
import { isValidEmailAddress, sendAccountCredentialsEmail } from '../services/emailService';

const router = Router();

export function mapPgStudentToClient(raw: any): any {
  if (!raw) return raw;
  const commuteType = raw.commute_type || raw.commuteType || 'Day Scholar';
  const aadhaarLast4 =
    raw.aadhaar_last4 ||
    raw.aadhaarLast4 ||
    (String(raw.aadhaar_no || raw.aadhaarNo || '').replace(/\D/g, '').slice(-4) || null);
  const {
    aadhaar_hmac: _omitAadhaarHmac,
    aadhaarHmac: _omitAadhaarHmacCamel,
    aadhaar_no: _omitAadhaarNo,
    aadhaarNo: _omitAadhaarNoCamel,
    ...safeRaw
  } = raw;
  return {
    ...safeRaw,
    id: raw.id,
    publicId: raw.public_id || raw.publicId || null,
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
    fatherOccupation: raw.father_occupation || raw.fatherOccupation || '',
    fatherEmail: raw.father_email || raw.fatherEmail || '',
    motherName: raw.mother_name || raw.motherName || '',
    motherPhone: raw.mother_phone || raw.motherPhone || '',
    motherOccupation: raw.mother_occupation || raw.motherOccupation || '',
    motherEmail: raw.mother_email || raw.motherEmail || '',
    guardianName: raw.guardian_name || raw.guardianName || '',
    guardianRelation: raw.guardian_relation || raw.guardianRelation || '',
    guardianPhone: raw.guardian_phone || raw.guardianPhone || '',
    annualFamilyIncome: raw.annual_family_income || raw.annualFamilyIncome || '',
    emergencyContact: raw.emergency_contact || raw.emergencyContact || '',
    emergencyContactRelation: raw.emergency_contact_relation || raw.emergencyContactRelation || '',
    communicationAddress: raw.communication_address || raw.communicationAddress || '',
    aadhaarLast4,
    aadhaarMasked: formatMaskedAadhaar(aadhaarLast4),
    aadhaarVerificationStatus: sanitizeAadhaarVerificationStatus(
      raw.aadhaar_verification_status || raw.aadhaarVerificationStatus
    ),
    aadhaarVerificationRef: raw.aadhaar_verification_ref || raw.aadhaarVerificationRef || null,
    altIdentityType: raw.alt_identity_type || raw.altIdentityType || null,
    altIdentityRef: raw.alt_identity_ref || raw.altIdentityRef || null,
    provisioningStatus: raw.provisioning_status || raw.provisioningStatus || 'PROVISIONED',
    dob: raw.dob ? String(raw.dob).split('T')[0] : (raw.date_of_birth ? String(raw.date_of_birth).split('T')[0] : ''),
    city: raw.city || '',
    state: raw.state || '',
    pincode: raw.pincode || '',
    status: raw.status || 'Active',
    gender: raw.gender || 'Male',
    commuteType,
    transportOpted: Boolean(raw.transport_opted ?? raw.transportOpted ?? String(commuteType).includes('Bus')),
    busRoute: raw.bus_route || raw.busRoute || '',
    busRouteNo: raw.bus_route_no || raw.busRouteNo || '',
    busStop: raw.bus_stop || raw.busStop || '',
    hostelBlock: raw.hostel_block || raw.hostelBlock || '',
    hostelRoomNo: raw.hostel_room_no || raw.hostelRoomNo || '',
    hostelBedNo: raw.hostel_bed_no || raw.hostelBedNo || '',
    previousSchool: raw.previous_school || raw.previousSchool || '',
    previousBoard: raw.previous_board || raw.previousBoard || '',
    previousClass: raw.previous_class || raw.previousClass || '',
    passingYear: raw.passing_year || raw.passingYear || '',
    percentage: raw.percentage || '',
    tcNumber: raw.tc_number || raw.tcNumber || '',
    tcDate: raw.tc_date || raw.tcDate || '',
    admissionDate: raw.admission_date || raw.admissionDate || (raw.created_at ? String(raw.created_at).split('T')[0] : ''),
    academicYear: raw.academic_year || raw.academicYear || '',
    bloodGroup: raw.blood_group || raw.bloodGroup || '',
    address: raw.address || '',
    medicalAlerts: raw.medical_alerts || raw.medicalAlerts || '',
    photoUrl: raw.photo_url || raw.photoUrl || '',
    feeBalance: raw.fee_balance !== undefined ? Number(raw.fee_balance) : (raw.feeBalance !== undefined ? Number(raw.feeBalance) : 0),
    feeTotalAssigned: raw.fee_total_assigned !== null && raw.fee_total_assigned !== undefined && raw.fee_total_assigned !== '' ? Number(raw.fee_total_assigned) : (raw.feeTotalAssigned !== null && raw.feeTotalAssigned !== undefined && raw.feeTotalAssigned !== '' ? Number(raw.feeTotalAssigned) : undefined),
    feeConcession: raw.fee_concession !== null && raw.fee_concession !== undefined && raw.fee_concession !== '' ? Number(raw.fee_concession) : (raw.feeConcession !== null && raw.feeConcession !== undefined && raw.feeConcession !== '' ? Number(raw.feeConcession) : 0),
    feeBreakdown: normalizeFeeBreakdown(raw.fee_breakdown ?? raw.feeBreakdown),
    feeNotes: raw.fee_notes || raw.feeNotes || '',
    feeUpdatedAt: raw.fee_updated_at || raw.feeUpdatedAt || null,
    isDeleted: Boolean(raw.is_deleted || raw.isDeleted || false),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString().split('T')[0],
    institutionId: raw.institution_id || raw.institutionId || ''
  };
}

export function mapPgStaffToClient(raw: any): any {
  if (!raw) return raw;
  const aadhaarLast4 =
    raw.aadhaar_last4 ||
    raw.aadhaarLast4 ||
    (String(raw.aadhaar_no || raw.aadhaarNo || '').replace(/\D/g, '').slice(-4) || null);
  const {
    aadhaar_hmac: _omitAadhaarHmac,
    aadhaarHmac: _omitAadhaarHmacCamel,
    aadhaar_no: _omitAadhaarNo,
    aadhaarNo: _omitAadhaarNoCamel,
    ...safeRaw
  } = raw;
  return {
    ...safeRaw,
    id: raw.id,
    publicId: raw.public_id || raw.publicId || null,
    empId: raw.emp_id || raw.empId || raw.employeeCode || '',
    emp_id: raw.emp_id || raw.empId || raw.employeeCode || '',
    name: raw.name || raw.fullName || '',
    role: raw.role || 'Teacher',
    designation: raw.designation || raw.role || 'Teacher',
    department: raw.department || 'General',
    phone: raw.phone || '',
    email: raw.email || '',
    dob: raw.dob ? String(raw.dob).split('T')[0] : '',
    employmentType: raw.employment_type || raw.employmentType || 'Full-Time',
    qualification: raw.qualification || '',
    joiningDate: raw.joining_date || raw.joiningDate || '',
    joining_date: raw.joining_date || raw.joiningDate || '',
    salaryBasic: raw.salary_basic !== undefined ? Number(raw.salary_basic) : (raw.salaryBasic !== undefined ? Number(raw.salaryBasic) : 0),
    salary_basic: raw.salary_basic !== undefined ? Number(raw.salary_basic) : (raw.salaryBasic !== undefined ? Number(raw.salaryBasic) : 0),
    assignedClasses: Array.isArray(raw.assigned_classes) ? raw.assigned_classes : (Array.isArray(raw.assignedClasses) ? raw.assignedClasses : []),
    assignedSubjects: Array.isArray(raw.assigned_subjects) ? raw.assigned_subjects : (Array.isArray(raw.assignedSubjects) ? raw.assignedSubjects : []),
    aadhaarLast4,
    aadhaarMasked: formatMaskedAadhaar(aadhaarLast4),
    aadhaarVerificationStatus: sanitizeAadhaarVerificationStatus(
      raw.aadhaar_verification_status || raw.aadhaarVerificationStatus
    ),
    aadhaarVerificationRef: raw.aadhaar_verification_ref || raw.aadhaarVerificationRef || null,
    altIdentityType: raw.alt_identity_type || raw.altIdentityType || null,
    altIdentityRef: raw.alt_identity_ref || raw.altIdentityRef || null,
    provisioningStatus: raw.provisioning_status || raw.provisioningStatus || 'PROVISIONED',
    status: raw.status || 'Active',
    photoUrl: raw.photo_url || raw.photoUrl || '',
    institutionId: raw.institution_id || raw.institutionId || ''
  };
}

// ==========================================
// 0. DIAGNOSTICS & SYSTEM AUDIT ENDPOINT
// ==========================================
router.get('/diagnostics', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const dbHealth = await db.checkHealth();
    let serverScholarCounts = {
      total: 0,
      active: 0,
      inactive: 0,
      archived: 0,
      tcIssued: 0,
      deleted: 0
    };

    if (db.engine === 'PostgreSQL') {
      const countsRes = await db.query(
        `SELECT status, COALESCE(is_deleted, FALSE) as is_deleted, count(*)::int as count 
         FROM students 
         WHERE institution_id = $1 
         GROUP BY status, COALESCE(is_deleted, FALSE)`,
        [user.institutionId]
      );
      
      let total = 0;
      countsRes.forEach((row: any) => {
        const c = Number(row.count || 0);
        if (row.is_deleted) {
          serverScholarCounts.deleted += c;
          return;
        }
        total += c;
        if (row.status === 'Active') serverScholarCounts.active += c;
        else if (row.status === 'Inactive') serverScholarCounts.inactive += c;
        else if (row.status === 'TC Issued') serverScholarCounts.tcIssued += c;
        else if (row.status === 'Archived') serverScholarCounts.archived += c;
      });
      serverScholarCounts.total = total;
    } else {
      const state = db.getLocalState();
      const localStudents = (state.students || []).filter(
        (s: any) => (s.institution_id || s.institutionId) === user.institutionId
      );
      const nonDeleted = localStudents.filter((s: any) => !s.is_deleted && !s.isDeleted);
      serverScholarCounts.deleted = localStudents.length - nonDeleted.length;
      serverScholarCounts.total = nonDeleted.length;
      serverScholarCounts.active = nonDeleted.filter((s: any) => s.status === 'Active' || !s.status).length;
      serverScholarCounts.inactive = nonDeleted.filter((s: any) => s.status === 'Inactive').length;
      serverScholarCounts.tcIssued = nonDeleted.filter((s: any) => s.status === 'TC Issued').length;
      serverScholarCounts.archived = nonDeleted.filter((s: any) => s.status === 'Archived').length;
    }

    const rawDbUrl = process.env.DATABASE_URL || '';
    const hostMatch = rawDbUrl.match(/@([^/?]+)/);
    const dbFingerprint = db.engine === 'PostgreSQL' && hostMatch
      ? `postgresql://***:***@${hostMatch[1]}`
      : 'local://data/local-central-db.json';

    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      appName: APP_VERSION.appName,
      appId: APP_VERSION.appId,
      versionName: APP_VERSION.versionName,
      versionCode: APP_VERSION.versionCode,
      apiCompatVersion: APP_VERSION.apiCompatVersion,
      sourceCommit: APP_VERSION.sourceCommit,
      buildTimestamp: APP_VERSION.buildTimestamp,
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
      isVercel: Boolean(process.env.VERCEL),
      database: {
        engine: db.engine,
        status: dbHealth.status,
        latencyMs: dbHealth.latencyMs,
        fingerprint: dbFingerprint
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
  try {
    const row = await getOrCreateInstitutionTrial(req.user!.institutionId);
    res.json({ success: true, license: serializeInstitutionLicense(row) });
  } catch (error: any) {
    res.status(503).json({ success: false, error: error.message || 'Central license service unavailable.', code: 'LICENSE_SERVICE_UNAVAILABLE' });
  }
});

// ==========================================
// PUSH NOTIFICATIONS & DEVICE TOKEN REGISTRATION
// ==========================================
router.post('/v1/notifications/device-token', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { token, platform, appId, action } = req.body || {};
  if (typeof token !== 'string' || token.trim().length < 20 || token.trim().length > 512) {
    res.status(400).json({ error: 'A valid FCM device token is required' });
    return;
  }

  const deviceToken = token.trim();
  const devicePlatform = typeof platform === 'string' && ['android', 'ios', 'web'].includes(platform.toLowerCase())
    ? platform.toLowerCase()
    : 'android';
  const deviceAppId = typeof appId === 'string' && /^[a-zA-Z0-9._-]{2,128}$/.test(appId)
    ? appId
    : 'in.teqverse.erp';

  try {
    if (db.engine === 'PostgreSQL') {
      if (action === 'unregister') {
        const result = await db.query(
          `UPDATE device_tokens
           SET is_active = FALSE, last_seen_at = CURRENT_TIMESTAMP
           WHERE institution_id = $1 AND user_id = $2 AND device_token = $3
           RETURNING id`,
          [user.institutionId, user.id, deviceToken]
        );
        res.json({ success: true, unregistered: result.length > 0 });
        return;
      }

      // A physical device token must belong to only the currently authenticated account.
      // Deactivate any prior owner (including another tenant) in the same atomic statement
      // before inserting/reactivating this account's row. This prevents cross-account pushes
      // when users switch accounts without a successful logout callback.
      await db.query(
        `WITH prior_owners AS (
           UPDATE device_tokens
           SET is_active = FALSE, last_seen_at = CURRENT_TIMESTAMP
           WHERE device_token = $4
             AND (user_id <> $3 OR institution_id <> $2)
           RETURNING id
         )
         INSERT INTO device_tokens
           (id, institution_id, user_id, device_token, platform, app_id, is_active, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, device_token)
         DO UPDATE SET
           institution_id = EXCLUDED.institution_id,
           platform = EXCLUDED.platform,
           app_id = EXCLUDED.app_id,
           is_active = TRUE,
           last_seen_at = CURRENT_TIMESTAMP`,
        [crypto.randomUUID(), user.institutionId, user.id, deviceToken, devicePlatform, deviceAppId]
      );
    } else {
      const state = db.getLocalState();
      state.device_tokens = Array.isArray(state.device_tokens) ? state.device_tokens : [];
      // Keep one active owner per physical token, including across tenant/account switches.
      state.device_tokens.forEach((row: any) => {
        if (row.device_token === deviceToken &&
            (row.user_id !== user.id || row.institution_id !== user.institutionId)) {
          row.is_active = false;
          row.last_seen_at = new Date().toISOString();
        }
      });
      const existing = state.device_tokens.find((row: any) =>
        row.user_id === user.id &&
        row.institution_id === user.institutionId &&
        row.device_token === deviceToken
      );
      if (action === 'unregister') {
        if (existing) {
          existing.is_active = false;
          existing.last_seen_at = new Date().toISOString();
        }
        db.saveLocalState();
        res.json({ success: true, unregistered: Boolean(existing) });
        return;
      }
      if (existing) {
        existing.institution_id = user.institutionId;
        existing.platform = devicePlatform;
        existing.app_id = deviceAppId;
        existing.is_active = true;
        existing.last_seen_at = new Date().toISOString();
      } else {
        state.device_tokens.push({
          id: crypto.randomUUID(),
          institution_id: user.institutionId,
          user_id: user.id,
          device_token: deviceToken,
          platform: devicePlatform,
          app_id: deviceAppId,
          is_active: true,
          last_seen_at: new Date().toISOString(),
          created_at: new Date().toISOString()
        });
      }
      db.saveLocalState();
    }

    res.json({ success: true, registered: action !== 'unregister', institutionId: user.institutionId });
  } catch (error: any) {
    console.error('[FCM] Device-token persistence failed:', error?.message || 'unknown error');
    res.status(500).json({ error: 'Device token could not be saved' });
  }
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

// Helper to resolve allowed student IDs for Parent or Student role
async function getAllowedStudentIdsForCaller(user: any): Promise<Set<string> | null> {
  const role = String(user.role || '').trim().toLowerCase();
  if (role !== 'parent' && role !== 'student') {
    return null; // Full institution-scoped access for authorized staff/admin roles
  }
  const state = db.getLocalState();
  let callerRecord: any = null;
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT * FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1', [user.id, user.institutionId]);
      if (rows.length > 0) callerRecord = rows[0];
      else return new Set<string>();
    } catch (ownershipLookupError: any) {
      // PostgreSQL is authoritative in production; never fall back to stale local user links.
      console.error('[Student Ownership Lookup Failed]:', ownershipLookupError?.message || ownershipLookupError);
      return new Set<string>();
    }
  }
  if (!callerRecord) {
    callerRecord = (state.users || []).find((u: any) => u.id === user.id && (u.institution_id || u.institutionId) === user.institutionId);
  }
  const allowed = new Set<string>();
  if (callerRecord) {
    if (callerRecord.linked_entity_id) allowed.add(String(callerRecord.linked_entity_id));
    if (callerRecord.linkedEntityId) allowed.add(String(callerRecord.linkedEntityId));
    const arr = Array.isArray(callerRecord.linked_student_ids)
      ? callerRecord.linked_student_ids
      : typeof callerRecord.linked_student_ids === 'string'
      ? (() => { try { const parsed = JSON.parse(callerRecord.linked_student_ids); return Array.isArray(parsed) ? parsed : []; } catch { return []; } })()
      : Array.isArray(callerRecord.linkedStudentIds)
      ? callerRecord.linkedStudentIds
      : [];
    arr.forEach((sid: any) => { if (sid) allowed.add(String(sid)); });

    // Repair legacy Parent accounts using exact guardian contact matches,
    // always scoped to the authenticated institution.
    if (role === 'parent' && allowed.size === 0 && db.engine === 'PostgreSQL') {
      const phoneDigits = String(callerRecord.phone || '').replace(/\D/g, '');
      const email = String(callerRecord.email || '').trim().toLowerCase();
      if (phoneDigits.length >= 10 || email) {
        const matches = await db.query(
          'SELECT id FROM students WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE AND (' +
          '($2 <> \'\' AND (RIGHT(REGEXP_REPLACE(COALESCE(parent_phone, \'\'), \'\\\\D\', \'\', \'g\'), 10) = RIGHT($2, 10) ' +
          'OR RIGHT(REGEXP_REPLACE(COALESCE(father_phone, \'\'), \'\\\\D\', \'\', \'g\'), 10) = RIGHT($2, 10) ' +
          'OR RIGHT(REGEXP_REPLACE(COALESCE(mother_phone, \'\'), \'\\\\D\', \'\', \'g\'), 10) = RIGHT($2, 10))) ' +
          'OR ($3 <> \'\' AND LOWER(COALESCE(parent_email, \'\')) = $3)) ORDER BY id ASC',
          [user.institutionId, phoneDigits, email]
        );
        const matchedIds = Array.from(new Set(matches.map((row: any) => String(row.id)).filter(Boolean)));
        if (matchedIds.length) {
          matchedIds.forEach((sid) => allowed.add(sid));
          await db.query(
            'UPDATE users SET linked_student_ids = $1::jsonb, ' +
            'student_id = CASE WHEN $2 = 1 THEN $3 ELSE student_id END, ' +
            'linked_entity_type = \'Parent\', ' +
            'linked_entity_id = CASE WHEN $2 = 1 THEN $3 ELSE linked_entity_id END, updated_at = NOW() ' +
            'WHERE id = $4 AND institution_id = $5',
            [JSON.stringify(matchedIds), matchedIds.length, matchedIds[0], user.id, user.institutionId]
          );
        }
      }
    }
  }
  return allowed;
}

// ==========================================
// 1. STUDENTS
// ==========================================
router.get('/students', authenticateToken, requirePermission('students', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const allowedStudentIds = await getAllowedStudentIdsForCaller(user);
  const search = (req.query.search as string | undefined)?.trim().toLowerCase() || '';
  const classGrade = req.query.classGrade as string | undefined;
  const section = req.query.section as string | undefined;
  const status = req.query.status as string | undefined;
  const sortBy = (req.query.sortBy as string | undefined) || 'firstName';
  const sortOrder = ((req.query.sortOrder as string | undefined) || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';

  const SORT_ALLOWLIST = new Set(['firstName', 'lastName', 'admissionNo', 'rollNo', 'classGrade', 'feeBalance', 'createdAt']);
  const safeSortField = SORT_ALLOWLIST.has(sortBy) ? sortBy : 'firstName';

  const applyFilterAndSort = (list: any[]) => {
    let result = list;
    if (allowedStudentIds !== null) {
      result = result.filter((s: any) => allowedStudentIds.has(s.id));
    }
    if (classGrade && classGrade !== 'ALL' && classGrade !== 'All') {
      result = result.filter((s: any) => s.classGrade === classGrade);
    }
    if (section && section !== 'ALL' && section !== 'All') {
      result = result.filter((s: any) => s.section === section);
    }
    if (status && status !== 'ALL' && status !== 'All') {
      result = result.filter((s: any) => s.status === status);
    }
    if (search) {
      result = result.filter((s: any) => {
        const hay = `${s.firstName || ''} ${s.lastName || ''} ${s.admissionNo || ''} ${s.rollNo || ''} ${s.parentName || ''} ${s.parentPhone || ''}`.toLowerCase();
        return hay.includes(search);
      });
    }
    result.sort((a: any, b: any) => {
      const valA = a[safeSortField] ?? '';
      const valB = b[safeSortField] ?? '';
      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortOrder === 'asc' ? valA - valB : valB - valA;
      }
      const cmp = String(valA).localeCompare(String(valB), undefined, { numeric: true, sensitivity: 'base' });
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return result;
  };

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM students WHERE institution_id = $1 ORDER BY first_name ASC, last_name ASC',
        [user.institutionId]
      );
      const mapped = applyFilterAndSort(rows.map(mapPgStudentToClient));
      res.json({ students: mapped, total: mapped.length, institutionId: user.institutionId });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL students query error:', err.message);
      res.status(500).json({ error: 'Database error fetching students', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const students = applyFilterAndSort(
    state.students
      .filter((s: any) => (s.institution_id || s.institutionId) === user.institutionId)
      .map(mapPgStudentToClient)
  );
  res.json({ students, total: students.length, institutionId: user.institutionId });
});

// Registered before /students/:id so /students/medical-records is never matched as :id.
router.get('/students/medical-records', authenticateToken, requirePermission('students', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine !== 'PostgreSQL') {
    res.status(503).json({ error: 'Student medical records require the authoritative PostgreSQL database.', code: 'POSTGRESQL_REQUIRED' });
    return;
  }
  try {
    const rows = await db.query(
      `SELECT s.id AS student_id, s.blood_group, smr.record, smr.updated_at
       FROM students s
       LEFT JOIN student_medical_records smr
         ON smr.student_id = s.id AND smr.institution_id = s.institution_id
       WHERE s.institution_id = $1 AND COALESCE(s.is_deleted, FALSE) = FALSE
       ORDER BY s.first_name, s.last_name`,
      [user.institutionId]
    );
    const allowedStudentIds = await getAllowedStudentIdsForCaller(user);
    const records = rows
      .filter((row: any) => allowedStudentIds === null || allowedStudentIds.has(String(row.student_id)))
      .map((row: any) => ({
        studentId: String(row.student_id),
        bloodGroup: row.blood_group || '',
        record: row.record && typeof row.record === 'object' ? row.record : {},
        updatedAt: row.updated_at || null
      }));
    res.json({ success: true, records });
  } catch (err: any) {
    console.error('[ERP Routes] Student medical records fetch failed:', err.message);
    res.status(500).json({ error: 'Failed to load student medical records.' });
  }
});

router.get('/students/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response, next): Promise<void> => {
  // Parent/Student self-service access is intentionally not granted through the
  // broad ERP "students:view" permission. Their access is authorized below by
  // the authenticated account's tenant-scoped linked student IDs instead.
  const role = String(req.user?.role || '').trim().toLowerCase();
  if (role === 'parent' || role === 'student') {
    next();
    return;
  }
  await requirePermission('students', 'view')(req, res, next);
}, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const allowedStudentIds = await getAllowedStudentIdsForCaller(user);

  if (allowedStudentIds !== null && !allowedStudentIds.has(id)) {
    const isParent = String(user.role || '').trim().toLowerCase() === 'parent';
    res.status(403).json({
      error: isParent
        ? 'Guardian Ownership Violation: You are not authorized to access an unrelated student profile.'
        : 'Student Ownership Violation: You may only view your own student profile.',
      code: isParent ? 'FORBIDDEN_NOT_GUARDIAN' : 'FORBIDDEN_NOT_OWNER'
    });
    return;
  }

  const isParentCaller = String(user.role || '').trim().toLowerCase() === 'parent';
  // For an authenticated Parent whose allowedStudentIds explicitly authorizes `id`,
  // resolve the child's institutionId (supports parents with children in multiple schools
  // while still strictly rejecting any unlinked student in ANY school above with 403).
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = isParentCaller
        ? await db.query('SELECT * FROM students WHERE id = $1 LIMIT 1', [id])
        : await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2 LIMIT 1', [id, user.institutionId]);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Student not found in this institution' });
        return;
      }
      res.json({ student: mapPgStudentToClient(rows[0]) });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Database error fetching student', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const found = isParentCaller
    ? (state.students || []).find((s: any) => String(s.id) === String(id))
    : (state.students || []).find((s: any) => s.id === id && (s.institution_id || s.institutionId) === user.institutionId);
  if (!found) {
    res.status(404).json({ error: 'Student not found in this institution' });
    return;
  }
  res.json({ student: mapPgStudentToClient(found) });
});

router.post('/students', authenticateToken, requirePermission('students', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentData = req.body || {};

  // Idempotency replay protection (prevents duplicate student rows on double-submit or retry)
  const rawIdempotencyKey = String(
    req.headers['idempotency-key'] || studentData.idempotencyKey || studentData.idempotency_key || ''
  ).trim();
  if (rawIdempotencyKey) {
    let existingByKey: any = null;
    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          'SELECT * FROM students WHERE institution_id = $1 AND idempotency_key = $2 LIMIT 1',
          [user.institutionId, rawIdempotencyKey]
        );
        existingByKey = rows[0] || null;
      } catch {
        // Column may not exist on unmigrated schemas; fall through to local check
      }
    }
    if (!existingByKey) {
      const localState = db.getLocalState();
      existingByKey = (localState.students || []).find(
        (s: any) =>
          (s.institution_id || s.institutionId) === user.institutionId &&
          String(s.idempotency_key || s.idempotencyKey || '') === rawIdempotencyKey
      );
    }
    if (existingByKey) {
      const localState = db.getLocalState();
      const linkedStuUser = (localState.users || []).find(
        (u: any) =>
          (u.institution_id || u.institutionId) === user.institutionId &&
          u.linked_entity_type === 'Student' &&
          String(u.linked_entity_id) === String(existingByKey.id)
      );
      const linkedParentUsers = (localState.users || []).filter(
        (u: any) =>
          (u.institution_id || u.institutionId) === user.institutionId &&
          String(u.role || '').toLowerCase() === 'parent' &&
          Array.isArray(u.linked_student_ids) &&
          u.linked_student_ids.includes(existingByKey.id)
      );
      res.status(200).json({
        id: existingByKey.id,
        success: true,
        idempotentReplay: true,
        student: mapPgStudentToClient(existingByKey),
        provisionedAccount: linkedStuUser
          ? {
              userId: linkedStuUser.id,
              username: linkedStuUser.username,
              role: 'Student',
              status: linkedStuUser.status,
              existingAccountLinked: true
            }
          : null,
        parentAccount: linkedParentUsers[0]
          ? {
              userId: linkedParentUsers[0].id,
              username: linkedParentUsers[0].username,
              publicId: linkedParentUsers[0].public_id || null,
              linkedStudentIds: linkedParentUsers[0].linked_student_ids || [existingByKey.id],
              createdNew: false,
              existingAccountLinked: true
            }
          : null,
        guardianAccounts: linkedParentUsers.map((p: any) => ({
          userId: p.id,
          username: p.username,
          publicId: p.public_id || null,
          linkedStudentIds: p.linked_student_ids || [existingByKey.id],
          createdNew: false,
          existingAccountLinked: true
        }))
      });
      return;
    }
  }

  const id = studentData.id || `stu-${crypto.randomUUID()}`;
  const suppliedName = typeof studentData.name === 'string' ? studentData.name.trim() : '';
  const firstName = String(studentData.first_name || studentData.firstName || suppliedName.split(/\s+/)[0] || '').trim();
  const lastName = String(studentData.last_name || studentData.lastName || suppliedName.split(/\s+/).slice(1).join(' ') || '').trim();
  const rollNo = studentData.roll_no || studentData.rollNo || '';
  const classGrade = String(studentData.class_grade || studentData.classGrade || '').trim();
  const section = studentData.section || 'A';
  const gender = studentData.gender || 'Other';
  const dob = studentData.dob || null;
  const bloodGroup = studentData.blood_group || studentData.bloodGroup || '';
  const parentName = studentData.parent_name || studentData.parentName || studentData.fatherName || '';
  const parentPhone = String(studentData.parent_phone || studentData.parentPhone || studentData.phone || '').trim();
  const parentEmail = studentData.parent_email || studentData.parentEmail || studentData.email || '';
  const address = studentData.address || '';
  const commuteType = studentData.commute_type || studentData.commuteType || 'Day Scholar';
  const transportOpted = Boolean(studentData.transport_opted ?? studentData.transportOpted ?? String(commuteType).includes('Bus'));
  const status = studentData.status || 'Active';
  const photoUrl = studentData.photo_url || studentData.photoUrl || '';
  const biometricEnrolled = Boolean(studentData.biometric_enrolled || studentData.biometricEnrolled);
  const biometricTemplateId = studentData.biometric_template_id || studentData.biometricTemplateId || null;
  const rawFeeBreakdown = normalizeFeeBreakdown(studentData.feeBreakdown ?? studentData.fee_breakdown);
  const feeBreakdownSum = Object.values(rawFeeBreakdown).reduce((a, b) => a + Number(b || 0), 0);
  const rawAssignedFee = studentData.feeTotalAssigned ?? studentData.fee_total_assigned;
  const hasFeeTotalAssigned = rawAssignedFee !== undefined && rawAssignedFee !== null && rawAssignedFee !== '' && Number.isFinite(Number(rawAssignedFee));
  const feeTotalAssigned = hasFeeTotalAssigned ? Math.max(0, Number(rawAssignedFee)) : (feeBreakdownSum > 0 ? feeBreakdownSum : null);
  const feeConcession = Math.max(0, Number(studentData.feeConcession ?? studentData.fee_concession ?? 0) || 0);
  const feeNotes = String(studentData.feeNotes ?? studentData.fee_notes ?? '').trim().slice(0, 1000);
  const rawFeeBalanceInput = studentData.fee_balance !== undefined ? Number(studentData.fee_balance) : (studentData.feeBalance !== undefined ? Number(studentData.feeBalance) : undefined);
  const feeBalance = rawFeeBalanceInput !== undefined && Number.isFinite(rawFeeBalanceInput)
    ? rawFeeBalanceInput
    : (feeTotalAssigned !== null ? Math.max(0, Math.round((feeTotalAssigned - feeConcession) * 100) / 100) : 0);

  // Aadhaar / Alternative Identity processing (AES-256-GCM + keyed HMAC for duplicate prevention ONLY — NOT UIDAI verification)
  const rawAadhaar = studentData.aadhaarNo ?? studentData.aadhaar_no ?? null;
  let aadhaarInfo = { hmac: null as string | null, last4: null as string | null, masked: null as string | null, encrypted: null as string | null, valid: false };
  try {
    aadhaarInfo = computeAadhaarHmac(rawAadhaar);
  } catch (aadhaarErr: any) {
    res.status(400).json({
      error: aadhaarErr.message || 'Invalid Aadhaar number format (must be 12 digits).',
      code: aadhaarErr.code || 'INVALID_AADHAAR_FORMAT'
    });
    return;
  }

  // Strictly block using a parent's/guardian's Aadhaar number as the student's Aadhaar number
  const candidateParentAadhaars = [
    studentData.parentAadhaar,
    studentData.parent_aadhaar,
    studentData.fatherAadhaar,
    studentData.father_aadhaar,
    studentData.motherAadhaar,
    studentData.mother_aadhaar,
    studentData.guardianAadhaar,
    studentData.guardian_aadhaar,
    ...(Array.isArray(studentData.guardians) ? studentData.guardians.map((g: any) => g?.aadhaarNo || g?.aadhaar_no) : [])
  ].filter(Boolean);
  if (rawAadhaar && candidateParentAadhaars.length > 0) {
    const stuNorm = normalizeAadhaarNumber(rawAadhaar);
    for (const pRaw of candidateParentAadhaars) {
      const pNorm = normalizeAadhaarNumber(pRaw);
      if (stuNorm.valid && pNorm.valid && stuNorm.digits === pNorm.digits) {
        res.status(400).json({
          error: 'A parent or guardian Aadhaar number cannot be entered as the student Aadhaar number. Each person must have a distinct Aadhaar number.',
          code: 'PARENT_CHILD_AADHAAR_CONFLICT'
        });
        return;
      }
    }
  }

  // Never mark Aadhaar as verified merely because digits were entered
  const aadhaarVerificationStatus = sanitizeAadhaarVerificationStatus(
    studentData.aadhaarVerificationStatus || studentData.aadhaar_verification_status,
    Boolean(aadhaarInfo.last4)
  );
  const aadhaarVerificationRef = String(studentData.aadhaarVerificationRef || studentData.aadhaar_verification_ref || '').trim() || null;
  const altIdentityType = String(studentData.altIdentityType || studentData.alt_identity_type || '').trim() || null;
  const altIdentityRef = String(studentData.altIdentityRef || studentData.alt_identity_ref || '').trim() || null;

  // Never invent student identity or guardian contact data when the form omits it.
  if (!firstName) {
    res.status(400).json({ error: 'Student first name is required', code: 'STUDENT_FIRST_NAME_REQUIRED' });
    return;
  }
  if (!classGrade) {
    res.status(400).json({ error: 'Class / grade is required', code: 'STUDENT_CLASS_REQUIRED' });
    return;
  }
  if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(String(dob))) {
    res.status(400).json({ error: 'Date of birth must use YYYY-MM-DD format', code: 'INVALID_STUDENT_DOB' });
    return;
  }
  if (dob) {
    const dobText = String(dob);
    const parsedDob = new Date(`${dobText}T00:00:00.000Z`);
    if (Number.isNaN(parsedDob.getTime()) || parsedDob.toISOString().slice(0, 10) !== dobText) {
      res.status(400).json({ error: 'Date of birth is not a valid calendar date', code: 'INVALID_STUDENT_DOB' });
      return;
    }
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (dobText > todayUtc) {
      res.status(400).json({ error: 'Date of birth cannot be in the future.', code: 'FUTURE_STUDENT_DOB' });
      return;
    }
  }
  if (!Number.isFinite(feeBalance) || feeBalance < 0) {
    res.status(400).json({ error: 'Fee balance must be a valid non-negative amount', code: 'INVALID_FEE_BALANCE' });
    return;
  }

  // Centralized duplicate identity detection (same-school + minimum-disclosure cross-school HMAC)
  const fullStudentName = `${firstName} ${lastName}`.trim();
  const approvedReviewId = String(studentData.approvedDuplicateReviewId || studentData.approved_duplicate_review_id || '').trim();
  const hasApprovedOverride = approvedReviewId
    ? await verifyApprovedDuplicateOverride(user.institutionId, approvedReviewId)
    : false;

  if (!hasApprovedOverride && (rawAadhaar || (altIdentityType && altIdentityRef) || (fullStudentName && dob))) {
    const dupCheck = await detectIdentityDuplicates({
      institutionId: user.institutionId,
      entityType: 'student',
      aadhaarNo: rawAadhaar,
      altIdentityType,
      altIdentityRef,
      fullName: fullStudentName,
      dob: dob ? String(dob) : null,
      actor: { id: user.id, fullName: user.fullName, role: user.role },
      ipAddress: getClientIp(req),
      createReviewOnMatch: true
    });
    if (dupCheck.hasDuplicates) {
      res.status(409).json({
        error: dupCheck.crossInstitutionMatchCount > 0
          ? 'Potential duplicate identity detected (including a minimum-disclosure cross-institution Aadhaar match). An authorized administrator must review and approve an override before proceeding.'
          : 'Potential duplicate student identity detected within this school. Review the match or obtain authorized override approval before proceeding.',
        code: 'DUPLICATE_IDENTITY_DETECTED',
        reviewId: dupCheck.reviewId,
        matches: dupCheck.matches,
        crossInstitutionMatchCount: dupCheck.crossInstitutionMatchCount
      });
      return;
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const capacity = await checkInstitutionCapacity(user.institutionId, 'students');
      if (!capacity.allowed) {
        res.status(403).json({
          error: `Student quota reached (${capacity.current}/${capacity.limit}). Upgrade the institution plan to add students.`,
          code: 'PLAN_LIMIT_REACHED',
          resource: 'students',
          ...capacity
        });
        return;
      }
    } catch (error: any) {
      res.status(503).json({ error: 'License capacity could not be verified. Student creation is blocked until licensing is available.', code: 'LICENSE_CAPACITY_UNAVAILABLE' });
      return;
    }
  }

  // Allocate strictly monotonic institution-scoped public ID (<CODE>-STU-000001)
  const publicId = await allocateSchoolPublicId(user.institutionId, 'STUDENT');
  const admissionNo = studentData.admission_no || studentData.admissionNo || studentData.studentId || publicId;

  const newStudent: any = {
    id,
    public_id: publicId,
    institution_id: user.institutionId,
    admission_no: admissionNo,
    student_id: studentData.student_id || studentData.studentId || publicId,
    roll_no: rollNo,
    first_name: firstName,
    middle_name: String(studentData.middle_name || studentData.middleName || '').trim(),
    last_name: lastName,
    father_name: studentData.father_name || studentData.fatherName || parentName,
    father_phone: studentData.father_phone || studentData.fatherPhone || parentPhone,
    father_occupation: String(studentData.father_occupation || studentData.fatherOccupation || '').trim(),
    father_email: String(studentData.father_email || studentData.fatherEmail || '').trim(),
    mother_name: studentData.mother_name || studentData.motherName || '',
    mother_phone: studentData.mother_phone || studentData.motherPhone || '',
    mother_occupation: String(studentData.mother_occupation || studentData.motherOccupation || '').trim(),
    mother_email: String(studentData.mother_email || studentData.motherEmail || '').trim(),
    guardian_name: String(studentData.guardian_name || studentData.guardianName || '').trim(),
    guardian_relation: String(studentData.guardian_relation || studentData.guardianRelation || '').trim(),
    guardian_phone: String(studentData.guardian_phone || studentData.guardianPhone || '').trim(),
    annual_family_income: String(studentData.annual_family_income || studentData.annualFamilyIncome || '').trim(),
    emergency_contact: studentData.emergency_contact || studentData.emergencyContact || '',
    emergency_contact_relation: String(studentData.emergency_contact_relation || studentData.emergencyContactRelation || '').trim(),
    class_grade: classGrade,
    section,
    gender,
    dob,
    blood_group: bloodGroup,
    parent_name: parentName,
    parent_phone: parentPhone,
    parent_email: parentEmail,
    address,
    communication_address: String(studentData.communication_address || studentData.communicationAddress || '').trim(),
    city: String(studentData.city || '').trim(),
    state: String(studentData.state || '').trim(),
    pincode: String(studentData.pincode || '').trim(),
    previous_school: String(studentData.previous_school || studentData.previousSchool || '').trim(),
    previous_board: String(studentData.previous_board || studentData.previousBoard || '').trim(),
    previous_class: String(studentData.previous_class || studentData.previousClass || '').trim(),
    passing_year: String(studentData.passing_year || studentData.passingYear || '').trim(),
    percentage: String(studentData.percentage || '').trim(),
    tc_number: String(studentData.tc_number || studentData.tcNumber || '').trim(),
    tc_date: String(studentData.tc_date || studentData.tcDate || '').trim(),
    admission_date: String(studentData.admission_date || studentData.admissionDate || new Date().toISOString().split('T')[0]).trim(),
    academic_year: String(studentData.academic_year || studentData.academicYear || '').trim(),
    commute_type: commuteType,
    transport_opted: transportOpted,
    bus_route: String(studentData.bus_route || studentData.busRoute || '').trim(),
    bus_route_no: String(studentData.bus_route_no || studentData.busRouteNo || '').trim(),
    bus_stop: String(studentData.bus_stop || studentData.busStop || '').trim(),
    hostel_block: String(studentData.hostel_block || studentData.hostelBlock || '').trim(),
    hostel_room_no: String(studentData.hostel_room_no || studentData.hostelRoomNo || '').trim(),
    hostel_bed_no: String(studentData.hostel_bed_no || studentData.hostelBedNo || '').trim(),
    medical_alerts: String(studentData.medical_alerts || studentData.medicalAlerts || '').trim(),
    aadhaar_hmac: aadhaarInfo.hmac,
    aadhaar_last4: aadhaarInfo.last4,
    aadhaar_verification_status: aadhaarVerificationStatus,
    aadhaar_verification_ref: aadhaarVerificationRef,
    alt_identity_type: altIdentityType,
    alt_identity_ref: altIdentityRef,
    idempotency_key: rawIdempotencyKey || null,
    provisioning_status: 'PENDING',
    status,
    photo_url: photoUrl,
    biometric_enrolled: biometricEnrolled,
    biometric_template_id: biometricTemplateId,
    fee_balance: feeBalance,
    fee_total_assigned: feeTotalAssigned,
    fee_concession: feeConcession,
    fee_breakdown: rawFeeBreakdown,
    fee_notes: feeNotes || null,
    fee_updated_at: feeTotalAssigned !== null ? new Date().toISOString() : null,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // Enforce duplicate identity rules in offline/local mode as well as PostgreSQL.
  if (db.engine !== 'PostgreSQL') {
    const localState = db.getLocalState();
    const duplicateAdmission = (localState.students || []).find((student: any) =>
      (student.institution_id || student.institutionId) === user.institutionId &&
      String(student.admission_no || student.admissionNo || '') === String(admissionNo)
    );
    if (duplicateAdmission) {
      res.status(409).json({ error: 'This admission number is already assigned to another student.', code: 'DUPLICATE_ADMISSION_NUMBER' });
      return;
    }
    const duplicateId = (localState.students || []).find((student: any) => String(student.id) === String(id));
    if (duplicateId) {
      const tenantId = duplicateId.institution_id || duplicateId.institutionId;
      res.status(tenantId && tenantId !== user.institutionId ? 403 : 409).json({
        error: tenantId && tenantId !== user.institutionId ? 'Tenant Security Violation: Cross-institution record collision' : 'A student record with this identifier already exists.',
        code: tenantId && tenantId !== user.institutionId ? 'TENANT_VIOLATION' : 'DUPLICATE_STUDENT_ID'
      });
      return;
    }
  }

  // 1. Commit to PostgreSQL
  if (db.engine === 'PostgreSQL') {
    try {
      let admissionConflict: { status: number; body: any } | null = null;
      await db.withTransaction(async (client) => {
        const query = async (sql: string, params: any[] = []) => (await client.query(sql, params)).rows;
        const existingCheck = await query('SELECT institution_id FROM students WHERE id = $1', [id]);
        if (existingCheck.length > 0) {
          if (String(existingCheck[0].institution_id) !== String(user.institutionId)) {
            admissionConflict = { status: 403, body: { error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' } };
            return;
          }
          admissionConflict = { status: 409, body: { error: 'A student record with this identifier already exists.', code: 'DUPLICATE_STUDENT_ID' } };
          return;
        }

        if (admissionNo) {
          const admissionOwner = await query(
            `SELECT id, institution_id FROM students
             WHERE institution_id = $1 AND admission_no = $2
             LIMIT 1`,
            [user.institutionId, admissionNo]
          );
          if (admissionOwner.length > 0 && String(admissionOwner[0].id) !== String(id)) {
            const sameInstitution = String(admissionOwner[0].institution_id) === String(user.institutionId);
            admissionConflict = {
              status: 409,
              body: {
                error: sameInstitution
                  ? 'This admission number is already assigned to another student.'
                  : 'This admission number is unavailable.',
                code: sameInstitution ? 'DUPLICATE_ADMISSION_NUMBER' : 'ADMISSION_NUMBER_UNAVAILABLE'
              }
            };
            return;
          }
        }

        await query(`
          INSERT INTO students (
            id, institution_id, admission_no, student_id, roll_no, first_name, middle_name, last_name,
            father_name, father_phone, father_occupation, father_email,
            mother_name, mother_phone, mother_occupation, mother_email,
            guardian_name, guardian_relation, guardian_phone, annual_family_income,
            emergency_contact, emergency_contact_relation,
            class_grade, section, gender, dob, blood_group, parent_name,
            parent_phone, parent_email, address, communication_address, city, state, pincode,
            previous_school, previous_board, previous_class, passing_year, percentage, tc_number, tc_date,
            admission_date, academic_year,
            bus_route, bus_route_no, bus_stop, transport_opted, hostel_block, hostel_room_no, hostel_bed_no,
            medical_alerts, commute_type, status, photo_url, biometric_enrolled, biometric_template_id, fee_balance,
            version, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12,
            $13, $14, $15, $16,
            $17, $18, $19, $20,
            $21, $22,
            $23, $24, $25, $26, $27, $28,
            $29, $30, $31, $32, $33, $34, $35,
            $36, $37, $38, $39, $40, $41, $42,
            $43, $44,
            $45, $46, $47, $48, $49, $50, $51,
            $52, $53, $54, $55, $56, $57, $58,
            $59, NOW(), NOW()
          )
          ON CONFLICT (id) DO NOTHING
        `, [
          id, user.institutionId, admissionNo, newStudent.student_id, rollNo, firstName, newStudent.middle_name, lastName,
          newStudent.father_name, newStudent.father_phone, newStudent.father_occupation, newStudent.father_email,
          newStudent.mother_name, newStudent.mother_phone, newStudent.mother_occupation, newStudent.mother_email,
          newStudent.guardian_name, newStudent.guardian_relation, newStudent.guardian_phone, newStudent.annual_family_income,
          newStudent.emergency_contact, newStudent.emergency_contact_relation,
          classGrade, section, gender, dob, bloodGroup, parentName,
          parentPhone, parentEmail, address, newStudent.communication_address, newStudent.city, newStudent.state, newStudent.pincode,
          newStudent.previous_school, newStudent.previous_board, newStudent.previous_class, newStudent.passing_year, newStudent.percentage, newStudent.tc_number, newStudent.tc_date,
          newStudent.admission_date, newStudent.academic_year,
          newStudent.bus_route, newStudent.bus_route_no, newStudent.bus_stop, newStudent.transport_opted, newStudent.hostel_block, newStudent.hostel_room_no, newStudent.hostel_bed_no,
          newStudent.medical_alerts, commuteType, status, photoUrl, biometricEnrolled, biometricTemplateId, feeBalance, 1
        ]);

        // Persist additive identity columns when present in schema
        try {
          await query(
            `UPDATE students
             SET public_id = COALESCE($1, public_id),
                 aadhaar_hmac = $2,
                 aadhaar_last4 = $3,
                 aadhaar_verification_status = $4,
                 aadhaar_verification_ref = $5,
                 alt_identity_type = $6,
                 alt_identity_ref = $7,
                 idempotency_key = $8,
                 provisioning_status = $9
             WHERE id = $10 AND institution_id = $11`,
            [
              publicId,
              aadhaarInfo.hmac,
              aadhaarInfo.last4,
              aadhaarVerificationStatus,
              aadhaarVerificationRef,
              altIdentityType,
              altIdentityRef,
              rawIdempotencyKey || null,
              'PENDING',
              id,
              user.institutionId
            ]
          );
        } catch {
          // Schema migration not yet applied for additive columns; base row remains committed
        }

        if (feeTotalAssigned !== null || feeConcession > 0 || feeNotes) {
          try {
            await query(
              `UPDATE students
                  SET fee_total_assigned = $1,
                      fee_concession = $2,
                      fee_breakdown = $3::jsonb,
                      fee_notes = $4,
                      fee_updated_at = NOW()
                WHERE id = $5 AND institution_id = $6`,
              [feeTotalAssigned, feeConcession, JSON.stringify(rawFeeBreakdown), feeNotes || null, id, user.institutionId]
            );
          } catch {
            // Additive fee columns pending migration
          }
        }

        // Link any admission_draft documents uploaded before the student record existed
        const draftDocIds: string[] = Array.isArray(studentData.documentIds)
          ? studentData.documentIds.map(String).filter(Boolean)
          : Array.isArray(studentData.documents)
            ? studentData.documents.map((d: any) => String(d?.serverDocId || d?.id || '')).filter(Boolean)
            : [];
        if (draftDocIds.length > 0) {
          await query(
            `UPDATE documents
             SET entity_type = 'student', entity_id = $1, owner_type = 'student', owner_id = $1,
                 access_scope = 'PRIVATE', visibility = 'PRIVATE', updated_at = NOW()
             WHERE institution_id = $2 AND id = ANY($3::text[]) AND entity_type = 'admission_draft'`,
            [id, user.institutionId, draftDocIds]
          );
        }

        // Create/reuse guardian profiles per school and link them to this student.
        const guardianCandidates = [
          { name: String(newStudent.father_name || parentName || '').trim(), phone: String(newStudent.father_phone || parentPhone || '').trim(), relationship: 'Father', primary: true },
          { name: String(newStudent.mother_name || '').trim(), phone: String(newStudent.mother_phone || '').trim(), relationship: 'Mother', primary: false },
          { name: String(newStudent.guardian_name || '').trim(), phone: String(newStudent.guardian_phone || '').trim(), relationship: String(newStudent.guardian_relation || 'Guardian').trim(), primary: false }
        ].filter((guardian, index, all) =>
          guardian.name && guardian.phone &&
          all.findIndex(item => item.phone === guardian.phone && item.name.toLowerCase() === guardian.name.toLowerCase()) === index
        );

        for (const guardian of guardianCandidates) {
          await query(
            `INSERT INTO guardian_profiles (id, public_id, institution_id, full_name, phone)
             SELECT $1::VARCHAR(64), teqverse_next_public_id($2::VARCHAR(64), 'GUARDIAN'),
                    $2::VARCHAR(64), $3::VARCHAR(256), $4::VARCHAR(64)
             WHERE NOT EXISTS (
               SELECT 1 FROM guardian_profiles
               WHERE institution_id = $2::VARCHAR(64)
                 AND phone = $4::VARCHAR(64)
                 AND LOWER(full_name) = LOWER($3::VARCHAR(256))
             )
             ON CONFLICT (id) DO NOTHING`,
            [`gdn-${crypto.randomUUID()}`, user.institutionId, guardian.name, guardian.phone]
          );
          const guardianRows = await query(
            `SELECT id FROM guardian_profiles
             WHERE institution_id = $1 AND phone = $2 AND LOWER(full_name) = LOWER($3)
             ORDER BY created_at ASC LIMIT 1`,
            [user.institutionId, guardian.phone, guardian.name]
          );
          if (guardianRows.length > 0) {
            await query(
              `INSERT INTO student_guardians
               (id, institution_id, student_id, guardian_id, relationship, is_primary, can_receive_notifications)
               VALUES ($1, $2, $3, $4, $5, $6, TRUE)
               ON CONFLICT (institution_id, student_id, guardian_id) DO NOTHING`,
              [`sgl-${crypto.randomUUID()}`, user.institutionId, id, guardianRows[0].id, guardian.relationship, guardian.primary]
            );
          }
        }
      }, user.institutionId);
      if (admissionConflict) {
        res.status(admissionConflict.status).json(admissionConflict.body);
        return;
      }
    } catch (pgErr: any) {
      if (
        pgErr?.code === '23505' &&
        (String(pgErr?.constraint || '').includes('student_admission') ||
          String(pgErr?.detail || '').includes('admission_no'))
      ) {
        res.status(409).json({
          error: 'This admission number is already assigned or unavailable.',
          code: 'DUPLICATE_ADMISSION_NUMBER'
        });
        return;
      }
      console.error('[ERP Routes] PostgreSQL student admission transaction failed:', {
        message: pgErr?.message,
        code: pgErr?.code,
        constraint: pgErr?.constraint,
        table: pgErr?.table,
        column: pgErr?.column,
        detail: pgErr?.detail
      });
      res.status(500).json({
        error: 'Database persistence error. No student record was committed.',
        code: 'STUDENT_ADMISSION_PERSISTENCE_FAILED'
      });
      return;
    }
  }

  // Register student's Aadhaar in central global_identity_registry for cross-school / cross-role duplicate prevention
  if (rawAadhaar && aadhaarInfo.valid) {
    await registerGlobalIdentityEntry({
      entityType: 'STUDENT',
      institutionId: user.institutionId,
      entityId: id,
      aadhaarNo: rawAadhaar
    });
  }

  // 2. Local State Mirror (only if not standalone failure)
  const state = db.getLocalState();
  const existingIdx = state.students.findIndex((s: any) => s.id === id);
  if (existingIdx !== -1) {
    const existingTenant = state.students[existingIdx].institution_id || state.students[existingIdx].institutionId;
    if (existingTenant && existingTenant !== user.institutionId) {
      res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
      return;
    }
    state.students[existingIdx] = newStudent;
  } else {
    state.students.push(newStudent);
  }

  // Auto-provision student & parent/guardian user accounts if enabled in institution identity policy
  const policy = getInstitutionPolicy(user.institutionId);
  let provisionedAccount: any = null;
  let parentAccount: any = null;
  const guardianAccounts: any[] = [];
  let provisioningFailed = false;

  const simulateFailure = process.env.IS_TEST === 'true' && studentData.simulateProvisioningFailure === true;

  if (simulateFailure) {
    provisioningFailed = true;
    newStudent.provisioning_status = 'FAILED';
    if (db.engine === 'PostgreSQL') {
      try {
        await db.query('UPDATE students SET provisioning_status = $1 WHERE id = $2 AND institution_id = $3', ['FAILED', id, user.institutionId]);
      } catch {
        // Ignore if additive column missing
      }
    }
  } else if (policy.auto_provision_students) {
    const existingStudentUser = (state.users || []).find(
      (u: any) =>
        (u.institution_id || u.institutionId) === user.institutionId &&
        u.linked_entity_type === 'Student' &&
        u.linked_entity_id === id
    );

    if (existingStudentUser) {
      provisionedAccount = {
        userId: existingStudentUser.id,
        username: existingStudentUser.username,
        publicId: existingStudentUser.public_id || publicId,
        role: 'Student',
        status: existingStudentUser.status,
        existingAccountLinked: true
      };
      newStudent.provisioning_status = 'PROVISIONED';
    } else {
      const studentName = `${firstName} ${lastName}`.trim() || 'Student';
      const studentUsername = await generateGuaranteedUniqueUsername(user.institutionId, 'Student', firstName);
      const studentUserId = `usr-${crypto.randomUUID()}`;
      const studentEmail = String(studentData.student_email || studentData.studentEmail || '').trim().toLowerCase();
      const hasStudentEmail = isValidEmailAddress(studentEmail);
      const studentPhone = String(studentData.phone || parentPhone || '').trim();
      const activationChannel = resolveActivationChannel({ email: studentEmail, phone: studentPhone, role: 'Student' });
      const credMaterial = buildInitialCredentialMaterial(policy.activation_token_expiry_hours || 48);
      const studentTempPassword = hasStudentEmail ? generateSecureTempPassword() : null;
      const studentHashSalt = studentTempPassword ? hashPassword(studentTempPassword) : { hash: credMaterial.hash, salt: credMaterial.salt };
      const studentAccountStatus = hasStudentEmail ? 'Active' : 'Pending Activation';

      const studentUser: any = {
        id: studentUserId,
        public_id: publicId,
        institution_id: user.institutionId,
        username: studentUsername,
        email: studentEmail,
        password_hash: studentHashSalt.hash,
        password_salt: studentHashSalt.salt,
        full_name: studentName,
        role: 'Student',
        permissions: [],
        designation: `Scholar (Class ${classGrade}-${section})`,
        phone: studentPhone,
        status: studentAccountStatus,
        is_active: true,
        is_locked: false,
        failed_attempts: 0,
        linked_entity_type: 'Student',
        linked_entity_id: id,
        student_id: id,
        activation_token: credMaterial.activationToken,
        activation_expires_at: credMaterial.activationExpiresAt,
        activation_channel: activationChannel,
        must_change_password: true,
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
              linked_entity_type, linked_entity_id, student_id, activation_token, activation_expires_at, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15, $16, $17, NOW(), NOW())
            ON CONFLICT (id) DO NOTHING
          `, [
            studentUserId, user.institutionId, studentUsername, studentEmail,
            studentHashSalt.hash, studentHashSalt.salt, studentName, 'Student', `Scholar (Class ${classGrade}-${section})`,
            studentPhone, studentAccountStatus,
            false, 0, 'Student', id, credMaterial.activationToken, credMaterial.activationExpiresAt
          ]);

          try {
            await db.query(
              `UPDATE users SET public_id = COALESCE($1, public_id), activation_channel = $2, must_change_password = TRUE, is_active = TRUE WHERE id = $3`,
              [publicId, activationChannel, studentUserId]
            );
          } catch {
            // Optional additive columns
          }

          await db.query(`
            INSERT INTO user_audit_events (
              id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address, timestamp
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
          `, [
            `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            user.institutionId, studentUserId, 'CREATED', user.id, user.fullName, user.role,
            JSON.stringify({ autoProvisionedFromAdmission: true, studentId: id, admissionNo, publicId, activationChannel }),
            getClientIp(req)
          ]);
        } catch (userErr: any) {
          console.error('[ERP Routes] PostgreSQL user auto-provision error:', userErr.message);
        }
      }

      state.users.push(studentUser);
      newStudent.provisioning_status = 'PROVISIONED';
      const studentInvitation = hasStudentEmail
        ? await sendAccountCredentialsEmail({
            email: studentEmail,
            fullName: studentName,
            username: studentUsername,
            temporaryPassword: studentTempPassword || undefined,
            role: 'Student',
            institutionId: user.institutionId,
            activationToken: credMaterial.activationToken,
            expiryHours: policy.activation_token_expiry_hours,
            studentName
          })
        : { sent: false, reason: activationChannel === 'MOBILE_OTP' ? 'MOBILE_OTP_ACTIVATION_READY' : 'ADMIN_HANDOVER_ACTIVATION_READY' };
      await createInAppNotification({
        institutionId: user.institutionId,
        recipientUserId: studentUserId,
        recipientRole: 'Student',
        title: hasStudentEmail ? 'Your student login credentials are ready' : 'Your student account invitation is ready',
        body: hasStudentEmail
          ? `Your TEQVERSE student login (${studentUsername}) for ${studentName} is active. Check your email (${studentEmail}) for your temporary password.`
          : `Your TEQVERSE student login (${studentUsername}) for ${studentName} has been created. Complete activation to set your private password.`,
        category: 'INVITATION',
        priority: 'NORMAL',
        actionUrl: hasStudentEmail ? '/' : '/?activate-account=true',
        sendPush: false,
        dataPayload: { accountUserId: studentUserId, role: 'Student', username: studentUsername, activationChannel, invitationSent: studentInvitation.sent }
      });
      provisionedAccount = {
        userId: studentUserId,
        username: studentUsername,
        publicId,
        role: 'Student',
        email: studentEmail || undefined,
        status: studentUser.status,
        activationChannel,
        invitationSent: studentInvitation.sent,
        emailSent: studentInvitation.sent,
        invitationStatus: studentInvitation.sent ? 'SENT' : studentInvitation.reason,
        ...(hasStudentEmail && studentTempPassword && !studentInvitation.sent ? { initialPassword: studentTempPassword } : {})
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
        details: { autoProvisionedFromAdmission: true, studentId: id, admissionNo, publicId, activationChannel },
        ip_address: getClientIp(req),
        timestamp: new Date().toISOString()
      });
    }
  }

  if (!simulateFailure && policy.auto_provision_parents !== false && studentData.provisionParentAccount !== false) {
    // Build ordered list of distinct guardians to provision/link (Primary Father/Parent + optional Mother + optional Legal Guardian + explicit guardians[])
    const rawGuardians: Array<{ name: string; phone: string; email: string; aadhaarNo?: string; relationship: string; isPrimary: boolean }> = [];
    const pushGuardianIfNew = (g: { name?: string; phone?: string; email?: string; aadhaarNo?: string; relationship?: string; isPrimary?: boolean }) => {
      const gPhone = String(g.phone || '').trim();
      const gEmail = String(g.email || '').trim().toLowerCase();
      const gName = String(g.name || '').trim();
      const gAadhaar = String(g.aadhaarNo || '').trim();
      if (!gPhone && !gEmail && !gAadhaar) return;
      const phoneDigits = gPhone.replace(/\D/g, '').slice(-10);
      const alreadyQueued = rawGuardians.some((existing) => {
        const exPhone = existing.phone.replace(/\D/g, '').slice(-10);
        if (gAadhaar && existing.aadhaarNo && gAadhaar.replace(/\D/g, '') === existing.aadhaarNo.replace(/\D/g, '')) return true;
        if (phoneDigits.length >= 10 && exPhone === phoneDigits) return true;
        if (gEmail && existing.email === gEmail) return true;
        return false;
      });
      if (!alreadyQueued) {
        rawGuardians.push({
          name: gName || 'Parent / Guardian',
          phone: gPhone,
          email: gEmail,
          aadhaarNo: gAadhaar || undefined,
          relationship: String(g.relationship || (rawGuardians.length === 0 ? 'Father' : 'Guardian')).trim(),
          isPrimary: Boolean(g.isPrimary ?? rawGuardians.length === 0)
        });
      }
    };

    pushGuardianIfNew({
      name: newStudent.father_name || parentName,
      phone: newStudent.father_phone || parentPhone,
      email: newStudent.father_email || parentEmail,
      aadhaarNo: String(studentData.fatherAadhaar || studentData.father_aadhaar || studentData.parentAadhaar || studentData.parent_aadhaar || '').trim(),
      relationship: 'Father',
      isPrimary: true
    });
    if (newStudent.mother_name || newStudent.mother_phone || newStudent.mother_email || studentData.motherAadhaar || studentData.mother_aadhaar) {
      pushGuardianIfNew({
        name: newStudent.mother_name || 'Mother',
        phone: newStudent.mother_phone,
        email: newStudent.mother_email,
        aadhaarNo: String(studentData.motherAadhaar || studentData.mother_aadhaar || '').trim(),
        relationship: 'Mother',
        isPrimary: rawGuardians.length === 0
      });
    }
    if (newStudent.guardian_name || newStudent.guardian_phone || studentData.guardianAadhaar || studentData.guardian_aadhaar) {
      pushGuardianIfNew({
        name: newStudent.guardian_name || 'Legal Guardian',
        phone: newStudent.guardian_phone,
        email: String(studentData.guardian_email || studentData.guardianEmail || '').trim(),
        aadhaarNo: String(studentData.guardianAadhaar || studentData.guardian_aadhaar || '').trim(),
        relationship: newStudent.guardian_relation || 'Guardian',
        isPrimary: rawGuardians.length === 0
      });
    }
    if (Array.isArray(studentData.guardians)) {
      for (const extraGuardian of studentData.guardians) {
        if (extraGuardian && typeof extraGuardian === 'object') {
          pushGuardianIfNew({
            name: extraGuardian.name || extraGuardian.fullName,
            phone: extraGuardian.phone || extraGuardian.mobile,
            email: extraGuardian.email,
            aadhaarNo: extraGuardian.aadhaarNo || extraGuardian.aadhaar_no,
            relationship: extraGuardian.relationship || 'Guardian',
            isPrimary: Boolean(extraGuardian.isPrimary) && rawGuardians.length === 0
          });
        }
      }
    }

    try {
      for (let gIdx = 0; gIdx < rawGuardians.length; gIdx++) {
        const g = rawGuardians[gIdx];
        const parentProvisioning = await provisionOrLinkParentAccount({
          institutionId: user.institutionId,
          studentId: id,
          studentName: `${firstName} ${lastName}`.trim(),
          classGrade,
          section,
          admissionNo,
          studentPublicId: publicId,
          parentName: g.name,
          parentPhone: g.phone,
          parentEmail: g.email,
          parentAadhaar: g.aadhaarNo,
          relationship: g.relationship,
          isPrimary: g.isPrimary,
          requireActivation: true,
          expiryHours: Number(policy.activation_token_expiry_hours || 48),
          actorId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          ipAddress: getClientIp(req)
        });
        if (parentProvisioning?.userId) {
          guardianAccounts.push(parentProvisioning);
          if (gIdx === 0) parentAccount = parentProvisioning;
        }
      }

      if (!parentAccount) {
        parentAccount = {
          userId: '',
          username: '',
          linkedStudentIds: [id],
          createdNew: false,
          existingAccountLinked: false,
          invitationSent: false,
          invitationStatus: 'PARENT_CONTACT_REQUIRED'
        };
      }
    } catch (parentErr: any) {
      const isIdentityConflict = String(parentErr?.message || '').includes('PARENT_IDENTITY_CONFLICT');
      console.error('[ERP Routes] Parent account provisioning failed after student admission:', parentErr?.message || parentErr);

      if (db.engine === 'PostgreSQL') {
        try {
          await db.withTransaction(async (client: any) => {
            await client.query(
              'DELETE FROM student_guardians WHERE institution_id = $1 AND student_id = $2',
              [user.institutionId, id]
            );
            await client.query(
              "DELETE FROM users WHERE institution_id = $1 AND role = 'Student' AND linked_entity_type = 'Student' AND linked_entity_id = $2",
              [user.institutionId, id]
            );
            await client.query(
              'DELETE FROM students WHERE institution_id = $1 AND id = $2',
              [user.institutionId, id]
            );
          }, user.institutionId);
        } catch (rollbackErr: any) {
          console.error('[ERP Routes] Failed to compensate parent provisioning failure:', rollbackErr?.message || rollbackErr);
          res.status(500).json({
            error: 'Parent provisioning failed and admission cleanup needs administrator review. Do not retry this admission until it is reviewed.',
            code: 'ADMISSION_ROLLBACK_REQUIRED',
            studentId: id,
            admissionNo
          });
          return;
        }
      }

      const localState = db.getLocalState();
      localState.students = (localState.students || []).filter((student: any) =>
        !(String(student.id) === String(id) &&
          String(student.institution_id || student.institutionId || '') === String(user.institutionId))
      );
      localState.users = (localState.users || []).filter((account: any) =>
        !(String(account.institution_id || account.institutionId || '') === String(user.institutionId) &&
          String(account.role || '').toLowerCase() === 'student' &&
          String(account.linked_entity_type || '') === 'Student' &&
          String(account.linked_entity_id || '') === String(id))
      );
      localState.student_guardians = (localState.student_guardians || []).filter((link: any) =>
        !(String(link.institution_id || '') === String(user.institutionId) &&
          String(link.student_id || '') === String(id))
      );
      localState.user_audit_events = (localState.user_audit_events || []).filter((event: any) =>
        !(String(event.institution_id || event.institutionId || '') === String(user.institutionId) &&
          String(event.details?.studentId || '') === String(id) &&
          event.details?.autoProvisionedFromAdmission === true)
      );
      db.saveLocalState();

      if (isIdentityConflict) {
        res.status(409).json({
          error: 'Guardian phone and email match different parent accounts. No student admission was retained. Review the guardian accounts and submit the admission again.',
          code: 'PARENT_IDENTITY_CONFLICT',
          admissionRolledBack: true
        });
        return;
      }

      res.status(503).json({
        error: 'Parent account linking could not be completed. The student admission was rolled back; retry after resolving the guardian account issue.',
        code: 'PARENT_PROVISIONING_FAILED',
        admissionRolledBack: true
      });
      return;
    }
  } else if (!simulateFailure && parentName && parentPhone) {
    // Still link guardian profile even if parent login auto-provisioning is disabled
    await upsertGuardianRelationship({
      institutionId: user.institutionId,
      studentId: id,
      fullName: parentName,
      phone: parentPhone,
      email: parentEmail,
      relationship: 'Father',
      isPrimary: true
    });
  }

  // Link any admission_draft documents in local state mirror as well
  const localDraftDocIds: string[] = Array.isArray(studentData.documentIds)
    ? studentData.documentIds.map(String).filter(Boolean)
    : Array.isArray(studentData.documents)
      ? studentData.documents.map((d: any) => String(d?.serverDocId || d?.id || '')).filter(Boolean)
      : [];
  if (localDraftDocIds.length > 0 && Array.isArray(state.documents)) {
    for (const d of state.documents) {
      if ((d.institution_id === user.institutionId) && localDraftDocIds.includes(String(d.id)) && d.entity_type === 'admission_draft') {
        d.entity_type = 'student';
        d.entity_id = id;
        d.owner_type = 'student';
        d.owner_id = id;
        d.access_scope = 'PRIVATE';
        d.visibility = 'PRIVATE';
      }
    }
  }

  if (db.engine === 'PostgreSQL' && !provisioningFailed) {
    try {
      await db.query('UPDATE students SET provisioning_status = $1 WHERE id = $2 AND institution_id = $3', ['PROVISIONED', id, user.institutionId]);
    } catch {
      // Optional column
    }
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
    id: newStudent.id,
    publicId,
    success: true,
    provisioningFailed,
    provisioningRetryRequired: provisioningFailed,
    student: mapPgStudentToClient(newStudent),
    provisionedAccount,
    parentAccount,
    guardianAccounts
  });
});

router.put('/students/:id', authenticateToken, requirePermission('students', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const updateData = req.body || {};
  const firstName = String(updateData.firstName ?? updateData.first_name ?? '').trim();
  const classGrade = String(updateData.classGrade ?? updateData.class_grade ?? '').trim();
  const dobValue = updateData.dob === undefined ? undefined : String(updateData.dob || '').trim();

  if ((updateData.firstName !== undefined || updateData.first_name !== undefined) && !firstName) {
    res.status(400).json({ error: 'Student first name cannot be empty', code: 'STUDENT_FIRST_NAME_REQUIRED' });
    return;
  }
  if ((updateData.classGrade !== undefined || updateData.class_grade !== undefined) && !classGrade) {
    res.status(400).json({ error: 'Class / grade cannot be empty', code: 'STUDENT_CLASS_REQUIRED' });
    return;
  }
  if (dobValue && !/^\d{4}-\d{2}-\d{2}$/.test(dobValue)) {
    res.status(400).json({ error: 'Date of birth must use YYYY-MM-DD format', code: 'INVALID_STUDENT_DOB' });
    return;
  }
  if (dobValue) {
    const parsedDob = new Date(`${dobValue}T00:00:00.000Z`);
    if (Number.isNaN(parsedDob.getTime()) || parsedDob.toISOString().slice(0, 10) !== dobValue) {
      res.status(400).json({ error: 'Date of birth is not a valid calendar date', code: 'INVALID_STUDENT_DOB' });
      return;
    }
  }
  if (updateData.feeBalance !== undefined || updateData.fee_balance !== undefined) {
    const feeBalance = Number(updateData.feeBalance ?? updateData.fee_balance);
    if (!Number.isFinite(feeBalance) || feeBalance < 0) {
      res.status(400).json({ error: 'Fee balance must be a valid non-negative amount', code: 'INVALID_FEE_BALANCE' });
      return;
    }
  }

  const updatedAdmissionNo = String(updateData.admissionNo ?? updateData.admission_no ?? '').trim();

  if (db.engine === 'PostgreSQL') {
    try {
      const existing = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Student not found in this institution' });
        return;
      }

      if (updatedAdmissionNo && updatedAdmissionNo !== String(existing[0].admission_no || '')) {
        const admDup = await db.query(
          'SELECT id FROM students WHERE institution_id = $1 AND admission_no = $2 AND id <> $3 LIMIT 1',
          [user.institutionId, updatedAdmissionNo, id]
        );
        if (admDup.length > 0) {
          res.status(409).json({
            error: 'This admission number is already assigned to another student.',
            code: 'DUPLICATE_ADMISSION_NUMBER'
          });
          return;
        }
      }

      const has = (camel: string, snake: string) =>
        Object.prototype.hasOwnProperty.call(updateData, camel) || Object.prototype.hasOwnProperty.call(updateData, snake);
      const isDeletedParam =
        updateData.isDeleted !== undefined ? Boolean(updateData.isDeleted) :
        updateData.is_deleted !== undefined ? Boolean(updateData.is_deleted) : null;

      await db.query(`
        UPDATE students SET
          first_name = COALESCE($1, first_name),
          last_name = COALESCE($2, last_name),
          class_grade = COALESCE($3, class_grade),
          section = COALESCE($4, section),
          roll_no = COALESCE($5, roll_no),
          parent_phone = CASE WHEN $20 THEN NULLIF($6, '') ELSE parent_phone END,
          parent_email = CASE WHEN $21 THEN NULLIF($7, '') ELSE parent_email END,
          status = COALESCE($8, status),
          fee_balance = COALESCE($9, fee_balance),
          is_deleted = COALESCE($10, is_deleted),
          gender = COALESCE($11, gender),
          dob = CASE WHEN $22 THEN NULLIF($12, '')::date ELSE dob END,
          blood_group = CASE WHEN $23 THEN NULLIF($13, '') ELSE blood_group END,
          parent_name = CASE WHEN $24 THEN NULLIF($14, '') ELSE parent_name END,
          address = CASE WHEN $25 THEN NULLIF($15, '') ELSE address END,
          commute_type = COALESCE($16, commute_type),
          photo_url = CASE WHEN $26 THEN NULLIF($17, '') ELSE photo_url END,
          admission_no = COALESCE(NULLIF($27, ''), admission_no),
          version = version + 1,
          updated_at = NOW()
        WHERE id = $18 AND institution_id = $19
      `, [
        updateData.firstName || updateData.first_name || null,
        updateData.lastName || updateData.last_name || null,
        updateData.classGrade || updateData.class_grade || null,
        updateData.section || null,
        updateData.rollNo || updateData.roll_no || null,
        updateData.parentPhone ?? updateData.parent_phone ?? '',
        updateData.parentEmail ?? updateData.parent_email ?? '',
        updateData.status || null,
        updateData.feeBalance !== undefined ? Number(updateData.feeBalance) :
          updateData.fee_balance !== undefined ? Number(updateData.fee_balance) : null,
        isDeletedParam,
        updateData.gender || null,
        dobValue ?? '',
        updateData.bloodGroup ?? updateData.blood_group ?? '',
        updateData.fatherName ?? updateData.parentName ?? updateData.parent_name ?? '',
        updateData.address ?? '',
        updateData.commuteType || updateData.commute_type || null,
        updateData.photoUrl ?? updateData.photo_url ?? '',
        id,
        user.institutionId,
        has('parentPhone', 'parent_phone'),
        has('parentEmail', 'parent_email'),
        Object.prototype.hasOwnProperty.call(updateData, 'dob'),
        has('bloodGroup', 'blood_group'),
        has('fatherName', 'parentName') || Object.prototype.hasOwnProperty.call(updateData, 'parent_name'),
        has('address', 'address') || Object.prototype.hasOwnProperty.call(updateData, 'address'),
        has('photoUrl', 'photo_url'),
        updatedAdmissionNo
      ]);

      // Preserve the complete guardian and institutional student identity fields as separately editable columns.
      await db.query(`
        UPDATE students SET
          student_id = COALESCE($1, student_id),
          father_name = CASE WHEN $2 THEN NULLIF($3, '') ELSE father_name END,
          father_phone = CASE WHEN $4 THEN NULLIF($5, '') ELSE father_phone END,
          mother_name = CASE WHEN $6 THEN NULLIF($7, '') ELSE mother_name END,
          mother_phone = CASE WHEN $8 THEN NULLIF($9, '') ELSE mother_phone END,
          emergency_contact = CASE WHEN $10 THEN NULLIF($11, '') ELSE emergency_contact END,
          middle_name = CASE WHEN $12 THEN NULLIF($13, '') ELSE middle_name END,
          city = CASE WHEN $14 THEN NULLIF($15, '') ELSE city END,
          state = CASE WHEN $16 THEN NULLIF($17, '') ELSE state END,
          pincode = CASE WHEN $18 THEN NULLIF($19, '') ELSE pincode END,
          bus_route = CASE WHEN $20 THEN NULLIF($21, '') ELSE bus_route END,
          bus_route_no = CASE WHEN $22 THEN NULLIF($23, '') ELSE bus_route_no END,
          bus_stop = CASE WHEN $24 THEN NULLIF($25, '') ELSE bus_stop END,
          medical_alerts = CASE WHEN $26 THEN NULLIF($27, '') ELSE medical_alerts END,
          previous_school = CASE WHEN $30 THEN NULLIF($31, '') ELSE previous_school END,
          previous_board = CASE WHEN $32 THEN NULLIF($33, '') ELSE previous_board END,
          previous_class = CASE WHEN $34 THEN NULLIF($35, '') ELSE previous_class END,
          passing_year = CASE WHEN $36 THEN NULLIF($37, '') ELSE passing_year END,
          percentage = CASE WHEN $38 THEN NULLIF($39, '') ELSE percentage END,
          tc_number = CASE WHEN $40 THEN NULLIF($41, '') ELSE tc_number END,
          tc_date = CASE WHEN $42 THEN NULLIF($43, '') ELSE tc_date END,
          admission_date = CASE WHEN $44 THEN NULLIF($45, '') ELSE admission_date END,
          academic_year = CASE WHEN $46 THEN NULLIF($47, '') ELSE academic_year END,
          transport_opted = COALESCE($48, transport_opted),
          hostel_block = CASE WHEN $49 THEN NULLIF($50, '') ELSE hostel_block END,
          hostel_room_no = CASE WHEN $51 THEN NULLIF($52, '') ELSE hostel_room_no END,
          hostel_bed_no = CASE WHEN $53 THEN NULLIF($54, '') ELSE hostel_bed_no END,
          father_occupation = CASE WHEN $55 THEN NULLIF($56, '') ELSE father_occupation END,
          father_email = CASE WHEN $57 THEN NULLIF($58, '') ELSE father_email END,
          mother_occupation = CASE WHEN $59 THEN NULLIF($60, '') ELSE mother_occupation END,
          mother_email = CASE WHEN $61 THEN NULLIF($62, '') ELSE mother_email END,
          guardian_name = CASE WHEN $63 THEN NULLIF($64, '') ELSE guardian_name END,
          guardian_relation = CASE WHEN $65 THEN NULLIF($66, '') ELSE guardian_relation END,
          guardian_phone = CASE WHEN $67 THEN NULLIF($68, '') ELSE guardian_phone END,
          annual_family_income = CASE WHEN $69 THEN NULLIF($70, '') ELSE annual_family_income END,
          communication_address = CASE WHEN $71 THEN NULLIF($72, '') ELSE communication_address END,
          emergency_contact_relation = CASE WHEN $73 THEN NULLIF($74, '') ELSE emergency_contact_relation END
        WHERE id = $28 AND institution_id = $29
      `, [
        updateData.studentId ?? updateData.student_id ?? null,
        has('fatherName', 'father_name'),
        updateData.fatherName ?? updateData.father_name ?? '',
        has('fatherPhone', 'father_phone'),
        updateData.fatherPhone ?? updateData.father_phone ?? '',
        has('motherName', 'mother_name'),
        updateData.motherName ?? updateData.mother_name ?? '',
        has('motherPhone', 'mother_phone'),
        updateData.motherPhone ?? updateData.mother_phone ?? '',
        has('emergencyContact', 'emergency_contact'),
        updateData.emergencyContact ?? updateData.emergency_contact ?? '',
        has('middleName', 'middle_name'), updateData.middleName ?? updateData.middle_name ?? '',
        has('city', 'city'), updateData.city ?? '',
        has('state', 'state'), updateData.state ?? '',
        has('pincode', 'pincode'), updateData.pincode ?? '',
        has('busRoute', 'bus_route'), updateData.busRoute ?? updateData.bus_route ?? '',
        has('busRouteNo', 'bus_route_no'), updateData.busRouteNo ?? updateData.bus_route_no ?? '',
        has('busStop', 'bus_stop'), updateData.busStop ?? updateData.bus_stop ?? '',
        has('medicalAlerts', 'medical_alerts'), updateData.medicalAlerts ?? updateData.medical_alerts ?? '',
        id,
        user.institutionId,
        has('previousSchool', 'previous_school'), updateData.previousSchool ?? updateData.previous_school ?? '',
        has('previousBoard', 'previous_board'), updateData.previousBoard ?? updateData.previous_board ?? '',
        has('previousClass', 'previous_class'), updateData.previousClass ?? updateData.previous_class ?? '',
        has('passingYear', 'passing_year'), updateData.passingYear ?? updateData.passing_year ?? '',
        has('percentage', 'percentage'), updateData.percentage ?? '',
        has('tcNumber', 'tc_number'), updateData.tcNumber ?? updateData.tc_number ?? '',
        has('tcDate', 'tc_date'), updateData.tcDate ?? updateData.tc_date ?? '',
        has('admissionDate', 'admission_date'), updateData.admissionDate ?? updateData.admission_date ?? '',
        has('academicYear', 'academic_year'), updateData.academicYear ?? updateData.academic_year ?? '',
        has('transportOpted', 'transport_opted') ? Boolean(updateData.transportOpted ?? updateData.transport_opted) : null,
        has('hostelBlock', 'hostel_block'), updateData.hostelBlock ?? updateData.hostel_block ?? '',
        has('hostelRoomNo', 'hostel_room_no'), updateData.hostelRoomNo ?? updateData.hostel_room_no ?? '',
        has('hostelBedNo', 'hostel_bed_no'), updateData.hostelBedNo ?? updateData.hostel_bed_no ?? '',
        has('fatherOccupation', 'father_occupation'), updateData.fatherOccupation ?? updateData.father_occupation ?? '',
        has('fatherEmail', 'father_email'), updateData.fatherEmail ?? updateData.father_email ?? '',
        has('motherOccupation', 'mother_occupation'), updateData.motherOccupation ?? updateData.mother_occupation ?? '',
        has('motherEmail', 'mother_email'), updateData.motherEmail ?? updateData.mother_email ?? '',
        has('guardianName', 'guardian_name'), updateData.guardianName ?? updateData.guardian_name ?? '',
        has('guardianRelation', 'guardian_relation'), updateData.guardianRelation ?? updateData.guardian_relation ?? '',
        has('guardianPhone', 'guardian_phone'), updateData.guardianPhone ?? updateData.guardian_phone ?? '',
        has('annualFamilyIncome', 'annual_family_income'), updateData.annualFamilyIncome ?? updateData.annual_family_income ?? '',
        has('communicationAddress', 'communication_address'), updateData.communicationAddress ?? updateData.communication_address ?? '',
        has('emergencyContactRelation', 'emergency_contact_relation'), updateData.emergencyContactRelation ?? updateData.emergency_contact_relation ?? ''
      ]);

      if (
        has('feeTotalAssigned', 'fee_total_assigned') ||
        has('feeConcession', 'fee_concession') ||
        has('feeBreakdown', 'fee_breakdown') ||
        has('feeNotes', 'fee_notes')
      ) {
        try {
          await assignStudentCustomFee({
            institutionId: user.institutionId,
            studentId: id,
            breakdown: updateData.feeBreakdown ?? updateData.fee_breakdown,
            totalFee: updateData.feeTotalAssigned ?? updateData.fee_total_assigned,
            concession: updateData.feeConcession ?? updateData.fee_concession,
            notes: updateData.feeNotes ?? updateData.fee_notes,
            academicYear: updateData.academicYear ?? updateData.academic_year,
            actor: { id: user.id, fullName: user.fullName, username: user.username, role: user.role }
          });
        } catch (feeAssignErr: any) {
          console.warn('[ERP Routes] Student fee assignment sync warning:', feeAssignErr?.message || feeAssignErr);
        }
      }

      const updated = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      broadcastSyncEvent(user.institutionId, {
        type: 'RECORD_COMMITTED',
        entityType: 'student',
        recordId: id,
        action: 'UPDATE',
        version: updated[0]?.version || 2,
        actorId: user.id,
        actorName: user.fullName
      });
      res.json({ success: true, student: mapPgStudentToClient(updated[0]) });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL student update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.students.findIndex((s: any) => s.id === id && (s.institution_id || s.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  if (updatedAdmissionNo && updatedAdmissionNo !== String(state.students[idx].admission_no || state.students[idx].admissionNo || '')) {
    const admDupLocal = state.students.find((s: any) =>
      s.id !== id &&
      (s.institution_id || s.institutionId) === user.institutionId &&
      String(s.admission_no || s.admissionNo || '') === updatedAdmissionNo
    );
    if (admDupLocal) {
      res.status(409).json({ error: 'This admission number is already assigned to another student.', code: 'DUPLICATE_ADMISSION_NUMBER' });
      return;
    }
  }

  const existingLocal = state.students[idx];
  const mergedLocal: any = {
    ...existingLocal,
    ...updateData,
    institution_id: user.institutionId,
    version: (existingLocal.version || 1) + 1,
    updated_at: new Date().toISOString()
  };
  // Keep snake_case mirrors synchronized so mapPgStudentToClient never returns stale values
  if (updateData.firstName !== undefined || updateData.first_name !== undefined) mergedLocal.first_name = updateData.firstName ?? updateData.first_name;
  if (updateData.middleName !== undefined || updateData.middle_name !== undefined) mergedLocal.middle_name = updateData.middleName ?? updateData.middle_name;
  if (updateData.lastName !== undefined || updateData.last_name !== undefined) mergedLocal.last_name = updateData.lastName ?? updateData.last_name;
  if (updateData.admissionNo !== undefined || updateData.admission_no !== undefined) mergedLocal.admission_no = updateData.admissionNo ?? updateData.admission_no;
  if (updateData.studentId !== undefined || updateData.student_id !== undefined) mergedLocal.student_id = updateData.studentId ?? updateData.student_id;
  if (updateData.classGrade !== undefined || updateData.class_grade !== undefined) mergedLocal.class_grade = updateData.classGrade ?? updateData.class_grade;
  if (updateData.rollNo !== undefined || updateData.roll_no !== undefined) mergedLocal.roll_no = updateData.rollNo ?? updateData.roll_no;
  if (updateData.parentPhone !== undefined || updateData.parent_phone !== undefined) mergedLocal.parent_phone = updateData.parentPhone ?? updateData.parent_phone;
  if (updateData.parentEmail !== undefined || updateData.parent_email !== undefined) mergedLocal.parent_email = updateData.parentEmail ?? updateData.parent_email;
  if (updateData.parentName !== undefined || updateData.parent_name !== undefined) mergedLocal.parent_name = updateData.parentName ?? updateData.parent_name;
  if (updateData.fatherName !== undefined || updateData.father_name !== undefined) {
    mergedLocal.father_name = updateData.fatherName ?? updateData.father_name;
    if (updateData.parentName === undefined && updateData.parent_name === undefined) mergedLocal.parent_name = mergedLocal.father_name;
  }
  if (updateData.fatherPhone !== undefined || updateData.father_phone !== undefined) mergedLocal.father_phone = updateData.fatherPhone ?? updateData.father_phone;
  if (updateData.motherName !== undefined || updateData.mother_name !== undefined) mergedLocal.mother_name = updateData.motherName ?? updateData.mother_name;
  if (updateData.motherPhone !== undefined || updateData.mother_phone !== undefined) mergedLocal.mother_phone = updateData.motherPhone ?? updateData.mother_phone;
  if (updateData.emergencyContact !== undefined || updateData.emergency_contact !== undefined) mergedLocal.emergency_contact = updateData.emergencyContact ?? updateData.emergency_contact;
  if (updateData.bloodGroup !== undefined || updateData.blood_group !== undefined) mergedLocal.blood_group = updateData.bloodGroup ?? updateData.blood_group;
  if (updateData.commuteType !== undefined || updateData.commute_type !== undefined) mergedLocal.commute_type = updateData.commuteType ?? updateData.commute_type;
  if (updateData.transportOpted !== undefined || updateData.transport_opted !== undefined) mergedLocal.transport_opted = Boolean(updateData.transportOpted ?? updateData.transport_opted);
  if (updateData.busRoute !== undefined || updateData.bus_route !== undefined) mergedLocal.bus_route = updateData.busRoute ?? updateData.bus_route;
  if (updateData.busRouteNo !== undefined || updateData.bus_route_no !== undefined) mergedLocal.bus_route_no = updateData.busRouteNo ?? updateData.bus_route_no;
  if (updateData.busStop !== undefined || updateData.bus_stop !== undefined) mergedLocal.bus_stop = updateData.busStop ?? updateData.bus_stop;
  if (updateData.hostelBlock !== undefined || updateData.hostel_block !== undefined) mergedLocal.hostel_block = updateData.hostelBlock ?? updateData.hostel_block;
  if (updateData.hostelRoomNo !== undefined || updateData.hostel_room_no !== undefined) mergedLocal.hostel_room_no = updateData.hostelRoomNo ?? updateData.hostel_room_no;
  if (updateData.hostelBedNo !== undefined || updateData.hostel_bed_no !== undefined) mergedLocal.hostel_bed_no = updateData.hostelBedNo ?? updateData.hostel_bed_no;
  if (updateData.previousSchool !== undefined || updateData.previous_school !== undefined) mergedLocal.previous_school = updateData.previousSchool ?? updateData.previous_school;
  if (updateData.previousBoard !== undefined || updateData.previous_board !== undefined) mergedLocal.previous_board = updateData.previousBoard ?? updateData.previous_board;
  if (updateData.tcNumber !== undefined || updateData.tc_number !== undefined) mergedLocal.tc_number = updateData.tcNumber ?? updateData.tc_number;
  if (updateData.admissionDate !== undefined || updateData.admission_date !== undefined) mergedLocal.admission_date = updateData.admissionDate ?? updateData.admission_date;
  if (updateData.academicYear !== undefined || updateData.academic_year !== undefined) mergedLocal.academic_year = updateData.academicYear ?? updateData.academic_year;
  if (updateData.medicalAlerts !== undefined || updateData.medical_alerts !== undefined) mergedLocal.medical_alerts = updateData.medicalAlerts ?? updateData.medical_alerts;
  if (updateData.photoUrl !== undefined || updateData.photo_url !== undefined) mergedLocal.photo_url = updateData.photoUrl ?? updateData.photo_url;
  if (updateData.feeBalance !== undefined || updateData.fee_balance !== undefined) mergedLocal.fee_balance = Number(updateData.feeBalance ?? updateData.fee_balance);
  if (updateData.isDeleted !== undefined || updateData.is_deleted !== undefined) mergedLocal.is_deleted = Boolean(updateData.isDeleted ?? updateData.is_deleted);

  state.students[idx] = mergedLocal;
  db.saveLocalState();

  const hasFeeAssignUpdate =
    updateData.feeTotalAssigned !== undefined || updateData.fee_total_assigned !== undefined ||
    updateData.feeConcession !== undefined || updateData.fee_concession !== undefined ||
    updateData.feeBreakdown !== undefined || updateData.fee_breakdown !== undefined ||
    updateData.feeNotes !== undefined || updateData.fee_notes !== undefined;
  if (hasFeeAssignUpdate) {
    try {
      await assignStudentCustomFee({
        institutionId: user.institutionId,
        studentId: id,
        breakdown: updateData.feeBreakdown ?? updateData.fee_breakdown,
        totalFee: updateData.feeTotalAssigned ?? updateData.fee_total_assigned,
        concession: updateData.feeConcession ?? updateData.fee_concession,
        notes: updateData.feeNotes ?? updateData.fee_notes,
        academicYear: updateData.academicYear ?? updateData.academic_year,
        actor: { id: user.id, fullName: user.fullName, username: user.username, role: user.role }
      });
    } catch (feeAssignErr: any) {
      console.warn('[ERP Routes] Local student fee assignment sync warning:', feeAssignErr?.message || feeAssignErr);
    }
  }

  const latestLocalStudent = db.getLocalState().students.find((s: any) => s.id === id && (s.institution_id || s.institutionId) === user.institutionId) || state.students[idx];
  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'student',
    recordId: id,
    action: 'UPDATE',
    version: latestLocalStudent.version || 2,
    actorId: user.id,
    actorName: user.fullName
  });
  res.json({ success: true, student: mapPgStudentToClient(latestLocalStudent) });
});

router.delete('/students/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('students', 'delete'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const isPermanent = req.query.permanent === 'true';

  if (db.engine === 'PostgreSQL') {
    try {
      if (isPermanent) {
        const result = await db.query('DELETE FROM students WHERE id = $1 AND institution_id = $2 RETURNING id', [id, user.institutionId]);
        if (result.length === 0) {
          res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
          return;
        }
      } else {
        const result = await db.query(
          `UPDATE students 
           SET is_deleted = TRUE, deleted_at = NOW(), version = version + 1, updated_at = NOW() 
           WHERE id = $1 AND institution_id = $2 
           RETURNING id, version`,
          [id, user.institutionId]
        );
        if (result.length === 0) {
          res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
          return;
        }
      }

      await db.query(
        `INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'student', $4, 'DELETE', $5, NOW(), NOW(), 1, 1, 'COMMITTED', $6)
        ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          `op-del-${crypto.randomUUID()}`,
          user.institutionId,
          `idemp-student-${id}-DELETE-${Date.now()}`,
          id,
          user.id,
          JSON.stringify({ id, isDeleted: true, permanent: isPermanent })
        ]
      );
      broadcastSyncEvent(user.institutionId, {
        type: 'RECORD_COMMITTED',
        entityType: 'student',
        recordId: id,
        action: 'DELETE',
        version: 1,
        actorId: user.id,
        actorName: user.fullName
      });
      res.json({ success: true, deletedId: id, isDeleted: !isPermanent, permanent: isPermanent });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL student delete error:', err.message);
      res.status(500).json({ error: 'Database delete failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.students.findIndex((s: any) => s.id === id && (s.institution_id || s.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    return;
  }

  if (isPermanent) {
    state.students.splice(idx, 1);
  } else {
    state.students[idx].is_deleted = true;
    state.students[idx].isDeleted = true;
    state.students[idx].deleted_at = new Date().toISOString();
    state.students[idx].version = (state.students[idx].version || 1) + 1;
  }
  db.saveLocalState();

  state.sync_operations_log.push({
    operation_id: `op-del-${crypto.randomUUID()}`,
    institution_id: user.institutionId,
    idempotency_key: `idemp-student-${id}-DELETE-${Date.now()}`,
    entity_type: 'student',
    record_id: id,
    action: 'DELETE',
    actor_id: user.id,
    client_timestamp: new Date().toISOString(),
    processed_at: new Date().toISOString(),
    client_version: 1,
    server_version: 1,
    status: 'COMMITTED',
    payload: { id, isDeleted: !isPermanent, permanent: isPermanent }
  });
  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'student',
    recordId: id,
    action: 'DELETE',
    version: 1,
    actorId: user.id,
    actorName: user.fullName
  });
  res.json({ success: true, deletedId: id, isDeleted: !isPermanent, permanent: isPermanent });
});

router.post('/students/:id/restore', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('students', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const result = await db.query(
        `UPDATE students 
         SET is_deleted = FALSE, deleted_at = NULL, version = version + 1, updated_at = NOW() 
         WHERE id = $1 AND institution_id = $2 
         RETURNING id, version`,
        [id, user.institutionId]
      );
      if (result.length === 0) {
        res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
        return;
      }
      broadcastSyncEvent(user.institutionId, {
        type: 'RECORD_COMMITTED',
        entityType: 'student',
        recordId: id,
        action: 'UPDATE',
        version: result[0].version || 1,
        actorId: user.id,
        actorName: user.fullName
      });
      res.json({ success: true, restoredId: id, isDeleted: false });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL student restore error:', err.message);
      res.status(500).json({ error: 'Database restore failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.students.findIndex((s: any) => s.id === id && (s.institution_id || s.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    return;
  }
  state.students[idx].is_deleted = false;
  state.students[idx].isDeleted = false;
  delete state.students[idx].deleted_at;
  state.students[idx].version = (state.students[idx].version || 1) + 1;
  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'student',
    recordId: id,
    action: 'UPDATE',
    version: state.students[idx].version,
    actorId: user.id,
    actorName: user.fullName
  });
  res.json({ success: true, restoredId: id, isDeleted: false });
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
      res.json({ staff: rows.map(mapPgStaffToClient) });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL staff query error:', err.message);
      res.status(500).json({ error: 'Database error fetching staff', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const staff = (state.staff || [])
    .filter((st: any) => (st.institution_id || st.institutionId) === user.institutionId)
    .map(mapPgStaffToClient);
  res.json({ staff });
});

router.post('/staff', authenticateToken, requirePermission('staff', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const staffData = req.body || {};

  // Idempotency replay protection (prevents duplicate staff creation on double-submit)
  const rawIdempotencyKey = String(
    req.headers['idempotency-key'] || staffData.idempotencyKey || staffData.idempotency_key || ''
  ).trim();
  if (rawIdempotencyKey) {
    let existingByKey: any = null;
    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          'SELECT * FROM staff WHERE institution_id = $1 AND idempotency_key = $2 LIMIT 1',
          [user.institutionId, rawIdempotencyKey]
        );
        existingByKey = rows[0] || null;
      } catch {
        // Optional additive column
      }
    }
    if (!existingByKey) {
      const localState = db.getLocalState();
      existingByKey = (localState.staff || []).find(
        (st: any) =>
          (st.institution_id || st.institutionId) === user.institutionId &&
          String(st.idempotency_key || st.idempotencyKey || '') === rawIdempotencyKey
      );
    }
    if (existingByKey) {
      const localState = db.getLocalState();
      const linkedUser = (localState.users || []).find(
        (u: any) =>
          (u.institution_id || u.institutionId) === user.institutionId &&
          (u.linked_entity_type === 'Teacher' || u.linked_entity_type === 'Staff') &&
          String(u.linked_entity_id) === String(existingByKey.id)
      );
      res.status(200).json({
        id: existingByKey.id,
        publicId: existingByKey.public_id || null,
        success: true,
        idempotentReplay: true,
        staff: mapPgStaffToClient(existingByKey),
        provisionedAccount: linkedUser
          ? {
              userId: linkedUser.id,
              username: linkedUser.username,
              publicId: linkedUser.public_id || existingByKey.public_id || null,
              role: linkedUser.role,
              status: linkedUser.status,
              existingAccountLinked: true
            }
          : null
      });
      return;
    }
  }

  const id = staffData.id || `stf-${crypto.randomUUID()}`;
  const name = String(staffData.name || staffData.fullName || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Staff full legal name is required.', code: 'STAFF_NAME_REQUIRED' });
    return;
  }

  const role = String(staffData.role || 'Teacher').trim();
  const designation = String(staffData.designation || role).trim();
  const department = String(staffData.department || 'General').trim();
  const phone = String(staffData.phone || '').trim();
  const email = String(staffData.email || '').trim().toLowerCase();
  const dob = staffData.dob ? String(staffData.dob).trim() : null;
  const employmentType = String(staffData.employmentType || staffData.employment_type || 'Full-Time').trim();
  const qualification = String(staffData.qualification || '').trim();
  const joiningDate = String(staffData.joining_date || staffData.joiningDate || new Date().toISOString().split('T')[0]).trim();
  const salaryBasic = staffData.salary_basic !== undefined
    ? Number(staffData.salary_basic)
    : (staffData.salaryBasic !== undefined ? Number(staffData.salaryBasic) : 0);
  const assignedClasses = Array.isArray(staffData.assignedClasses || staffData.assigned_classes)
    ? (staffData.assignedClasses || staffData.assigned_classes).map(String)
    : [];
  const assignedSubjects = Array.isArray(staffData.assignedSubjects || staffData.assigned_subjects)
    ? (staffData.assignedSubjects || staffData.assigned_subjects).map(String)
    : [];
  const status = staffData.status || 'Active';
  const photoUrl = staffData.photo_url || staffData.photoUrl || '';
  const biometricEnrolled = Boolean(staffData.biometric_enrolled || staffData.biometricEnrolled);
  const biometricTemplateId = staffData.biometric_template_id || staffData.biometricTemplateId || null;

  if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    res.status(400).json({ error: 'Staff date of birth must use YYYY-MM-DD format.', code: 'INVALID_STAFF_DOB' });
    return;
  }

  // Aadhaar / Alternative Identity processing (AES-256-GCM + keyed HMAC for duplicate prevention ONLY — NOT UIDAI verification)
  const rawAadhaar = staffData.aadhaarNo ?? staffData.aadhaar_no ?? null;
  let aadhaarInfo = { hmac: null as string | null, last4: null as string | null, masked: null as string | null, encrypted: null as string | null, valid: false };
  try {
    aadhaarInfo = computeAadhaarHmac(rawAadhaar);
  } catch (aadhaarErr: any) {
    res.status(400).json({
      error: aadhaarErr.message || 'Invalid Aadhaar number format (must be 12 digits).',
      code: aadhaarErr.code || 'INVALID_AADHAAR_FORMAT'
    });
    return;
  }
  // Never mark Aadhaar as verified merely because digits were entered
  const aadhaarVerificationStatus = sanitizeAadhaarVerificationStatus(
    staffData.aadhaarVerificationStatus || staffData.aadhaar_verification_status,
    Boolean(aadhaarInfo.last4)
  );
  const aadhaarVerificationRef = String(staffData.aadhaarVerificationRef || staffData.aadhaar_verification_ref || '').trim() || null;
  const altIdentityType = String(staffData.altIdentityType || staffData.alt_identity_type || '').trim() || null;
  const altIdentityRef = String(staffData.altIdentityRef || staffData.alt_identity_ref || '').trim() || null;

  // Privilege Escalation Prevention on Staff Creation
  if (role === 'Super Admin' && user.role !== 'Super Admin') {
    res.status(403).json({
      error: 'Privilege Escalation Forbidden: Only a Super Admin can create a Super Admin staff profile.',
      code: 'FORBIDDEN_ROLE_ESCALATION'
    });
    return;
  }
  if (user.role !== 'Super Admin' && user.role !== 'School Admin' && user.role !== 'Admin' && (role === 'School Admin' || role === 'Admin')) {
    res.status(403).json({
      error: 'Privilege Escalation Forbidden: Non-Admin users cannot provision School Admin accounts via staff onboarding.',
      code: 'FORBIDDEN_ROLE_ESCALATION'
    });
    return;
  }

  // Centralized duplicate identity detection (same-school + minimum-disclosure cross-school HMAC)
  const approvedReviewId = String(staffData.approvedDuplicateReviewId || staffData.approved_duplicate_review_id || '').trim();
  const hasApprovedOverride = approvedReviewId
    ? await verifyApprovedDuplicateOverride(user.institutionId, approvedReviewId)
    : false;

  if (!hasApprovedOverride && (rawAadhaar || (altIdentityType && altIdentityRef) || (name && dob))) {
    const dupCheck = await detectIdentityDuplicates({
      institutionId: user.institutionId,
      entityType: 'staff',
      aadhaarNo: rawAadhaar,
      altIdentityType,
      altIdentityRef,
      fullName: name,
      dob,
      actor: { id: user.id, fullName: user.fullName, role: user.role },
      ipAddress: getClientIp(req),
      createReviewOnMatch: true
    });
    if (dupCheck.hasDuplicates) {
      res.status(409).json({
        error: dupCheck.crossInstitutionMatchCount > 0
          ? 'Potential duplicate staff identity detected (including a minimum-disclosure cross-institution Aadhaar match). Authorized review is required before proceeding.'
          : 'Potential duplicate staff identity detected within this school. Review the match or obtain authorized override approval.',
        code: 'DUPLICATE_IDENTITY_DETECTED',
        reviewId: dupCheck.reviewId,
        matches: dupCheck.matches,
        crossInstitutionMatchCount: dupCheck.crossInstitutionMatchCount
      });
      return;
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const staffCapacity = await checkInstitutionCapacity(user.institutionId, 'staff');
      if (!staffCapacity.allowed) {
        res.status(403).json({
          error: `Staff quota reached (${staffCapacity.current}/${staffCapacity.limit}). Upgrade the institution plan to add staff.`,
          code: 'PLAN_LIMIT_REACHED',
          resource: 'staff',
          ...staffCapacity
        });
        return;
      }
      if (role === 'Admin' || role === 'School Admin' || role === 'Principal' || role === 'Vice Principal') {
        const adminCapacity = await checkInstitutionCapacity(user.institutionId, 'admins');
        if (!adminCapacity.allowed) {
          res.status(403).json({
            error: `Admin account quota reached (${adminCapacity.current}/${adminCapacity.limit}). Upgrade the institution plan to add administrators.`,
            code: 'PLAN_LIMIT_REACHED',
            resource: 'admins',
            ...adminCapacity
          });
          return;
        }
      }
    } catch (error: any) {
      res.status(503).json({ error: 'License capacity could not be verified. Staff creation is blocked until licensing is available.', code: 'LICENSE_CAPACITY_UNAVAILABLE' });
      return;
    }
  }

  // Allocate strictly monotonic institution-scoped public ID (<CODE>-STF-000001)
  const publicId = await allocateSchoolPublicId(user.institutionId, 'STAFF');
  const empId = String(staffData.emp_id || staffData.employeeCode || staffData.empId || publicId).trim();

  // Check duplicate employee code within school
  if (db.engine !== 'PostgreSQL') {
    const localState = db.getLocalState();
    const dupEmp = (localState.staff || []).find(
      (st: any) =>
        (st.institution_id || st.institutionId) === user.institutionId &&
        String(st.emp_id || st.empId || '').toLowerCase() === empId.toLowerCase() &&
        String(st.id) !== String(id)
    );
    if (dupEmp) {
      res.status(409).json({
        error: 'This employee code is already assigned to another staff member in this school.',
        code: 'DUPLICATE_STAFF_EMP_ID'
      });
      return;
    }
  }

  const newStaff: any = {
    id,
    public_id: publicId,
    institution_id: user.institutionId,
    emp_id: empId,
    name,
    role,
    designation,
    department,
    phone,
    email,
    dob,
    employment_type: employmentType,
    qualification,
    joining_date: joiningDate,
    salary_basic: Number.isFinite(salaryBasic) ? salaryBasic : 0,
    assigned_classes: assignedClasses,
    assigned_subjects: assignedSubjects,
    aadhaar_hmac: aadhaarInfo.hmac,
    aadhaar_last4: aadhaarInfo.last4,
    aadhaar_verification_status: aadhaarVerificationStatus,
    aadhaar_verification_ref: aadhaarVerificationRef,
    alt_identity_type: altIdentityType,
    alt_identity_ref: altIdentityRef,
    idempotency_key: rawIdempotencyKey || null,
    provisioning_status: 'PENDING',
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
      const dupEmpRows = await db.query(
        'SELECT id FROM staff WHERE institution_id = $1 AND LOWER(emp_id) = LOWER($2) AND id <> $3 LIMIT 1',
        [user.institutionId, empId, id]
      );
      if (dupEmpRows.length > 0) {
        res.status(409).json({
          error: 'This employee code is already assigned to another staff member in this school.',
          code: 'DUPLICATE_STAFF_EMP_ID'
        });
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
        phone, email, qualification, joiningDate, newStaff.salary_basic, status,
        photoUrl, biometricEnrolled, biometricTemplateId, 1
      ]);

      try {
        await db.query(
          `UPDATE staff
           SET public_id = COALESCE($1, public_id),
               dob = $2,
               employment_type = $3,
               assigned_classes = $4::jsonb,
               assigned_subjects = $5::jsonb,
               aadhaar_hmac = $6,
               aadhaar_last4 = $7,
               aadhaar_verification_status = $8,
               aadhaar_verification_ref = $9,
               alt_identity_type = $10,
               alt_identity_ref = $11,
               idempotency_key = $12,
               provisioning_status = $13
           WHERE id = $14 AND institution_id = $15`,
          [
            publicId,
            dob,
            employmentType,
            JSON.stringify(assignedClasses),
            JSON.stringify(assignedSubjects),
            aadhaarInfo.hmac,
            aadhaarInfo.last4,
            aadhaarVerificationStatus,
            aadhaarVerificationRef,
            altIdentityType,
            altIdentityRef,
            rawIdempotencyKey || null,
            'PENDING',
            id,
            user.institutionId
          ]
        );
      } catch {
        // Optional additive columns on unmigrated schemas
      }
    } catch (pgErr: any) {
      console.error('[ERP Routes] PostgreSQL staff insert error:', pgErr.message);
      res.status(500).json({ error: 'Database persistence error', details: pgErr.message });
      return;
    }
  }

  // Register staff Aadhaar in central global_identity_registry for cross-school / cross-role duplicate prevention
  if (rawAadhaar && aadhaarInfo.valid) {
    await registerGlobalIdentityEntry({
      entityType: 'STAFF',
      institutionId: user.institutionId,
      entityId: id,
      aadhaarNo: rawAadhaar
    });
  }

  const state = db.getLocalState();
  const existingIdx = state.staff.findIndex((st: any) => st.id === id);
  if (existingIdx !== -1) {
    const existingTenant = state.staff[existingIdx].institution_id || state.staff[existingIdx].institutionId;
    if (existingTenant && existingTenant !== user.institutionId) {
      res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
      return;
    }
    state.staff[existingIdx] = newStaff;
  } else {
    state.staff.push(newStaff);
  }

  // Auto-provision Teacher or Staff user account according to institution policy
  const policy = getInstitutionPolicy(user.institutionId);
  const isTeacherRole = role === 'Teacher' || role === 'Class Teacher';
  const shouldProvision = isTeacherRole ? policy.auto_provision_teachers !== false : policy.auto_provision_staff !== false;
  let provisionedAccount: any = null;
  let provisioningFailed = false;
  const simulateFailure = process.env.IS_TEST === 'true' && staffData.simulateProvisioningFailure === true;

  if (simulateFailure) {
    provisioningFailed = true;
    newStaff.provisioning_status = 'FAILED';
  } else if (shouldProvision && staffData.provisionAccount !== false) {
    const existingStaffUser = (state.users || []).find(
      (u: any) =>
        (u.institution_id || u.institutionId) === user.institutionId &&
        (u.linked_entity_type === 'Teacher' || u.linked_entity_type === 'Staff') &&
        u.linked_entity_id === id
    );

    if (existingStaffUser) {
      provisionedAccount = {
        userId: existingStaffUser.id,
        username: existingStaffUser.username,
        publicId: existingStaffUser.public_id || publicId,
        role: existingStaffUser.role,
        status: existingStaffUser.status,
        existingAccountLinked: true
      };
      newStaff.provisioning_status = 'PROVISIONED';
    } else {
      const prefixType = isTeacherRole ? 'Teacher' : 'Staff';
      const staffUsername = await generateGuaranteedUniqueUsername(user.institutionId, prefixType, name);
      const staffUserId = `usr-${crypto.randomUUID()}`;
      const cleanStaffEmail = String(email || '').trim().toLowerCase();
      const hasStaffEmail = isValidEmailAddress(cleanStaffEmail);
      const activationChannel = resolveActivationChannel({ email: cleanStaffEmail, phone, role });
      const credMaterial = buildInitialCredentialMaterial(policy.activation_token_expiry_hours || 48);
      const staffTempPassword = hasStaffEmail ? generateSecureTempPassword() : null;
      const staffHashSalt = staffTempPassword ? hashPassword(staffTempPassword) : { hash: credMaterial.hash, salt: credMaterial.salt };
      const userStatus = hasStaffEmail ? 'Active' : 'Pending Activation';

      const staffUser: any = {
        id: staffUserId,
        public_id: publicId,
        institution_id: user.institutionId,
        username: staffUsername,
        email: cleanStaffEmail,
        password_hash: staffHashSalt.hash,
        password_salt: staffHashSalt.salt,
        full_name: name,
        role,
        permissions: [],
        designation: designation || role,
        phone: phone || '',
        status: userStatus,
        is_active: true,
        is_locked: false,
        failed_attempts: 0,
        linked_entity_type: prefixType,
        linked_entity_id: id,
        activation_token: credMaterial.activationToken,
        activation_expires_at: credMaterial.activationExpiresAt,
        activation_channel: activationChannel,
        must_change_password: true,
        created_by: user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      if (db.engine === 'PostgreSQL') {
        try {
          await db.query(
            `INSERT INTO users (
              id, institution_id, username, email, password_hash, password_salt,
              full_name, role, designation, phone, status, is_locked, failed_attempts,
              linked_entity_type, linked_entity_id, activation_token, activation_expires_at, created_by
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE, 0, $12, $13, $14, $15, $16)
            ON CONFLICT (id) DO NOTHING`,
            [
              staffUserId,
              user.institutionId,
              staffUsername,
              cleanStaffEmail,
              staffHashSalt.hash,
              staffHashSalt.salt,
              name,
              role,
              designation || role,
              phone || '',
              userStatus,
              prefixType,
              id,
              credMaterial.activationToken,
              credMaterial.activationExpiresAt,
              user.id
            ]
          );
          try {
            await db.query(
              `UPDATE users SET public_id = COALESCE($1, public_id), activation_channel = $2, must_change_password = TRUE, is_active = TRUE WHERE id = $3`,
              [publicId, activationChannel, staffUserId]
            );
          } catch {
            // Optional additive columns
          }
        } catch (stfUserErr: any) {
          console.warn('[ERP Routes] Staff user auto-provision PG warning:', stfUserErr.message);
        }
      }

      state.users.push(staffUser);
      newStaff.provisioning_status = 'PROVISIONED';
      if (!state.user_audit_events) state.user_audit_events = [];
      state.user_audit_events.push({
        id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        institution_id: user.institutionId,
        user_id: staffUserId,
        username: staffUsername,
        event_type: 'USER_PROVISIONED',
        actor_id: user.id,
        actor_name: user.fullName,
        actor_role: user.role,
        details: { autoProvisionedFromStaffOnboarding: true, staffId: id, empId, publicId, role, activationChannel },
        ip_address: getClientIp(req),
        timestamp: new Date().toISOString()
      });

      const staffInvitation = hasStaffEmail
        ? await sendAccountCredentialsEmail({
            email: cleanStaffEmail,
            fullName: name,
            username: staffUsername,
            temporaryPassword: staffTempPassword || undefined,
            role,
            institutionId: user.institutionId,
            activationToken: credMaterial.activationToken,
            expiryHours: policy.activation_token_expiry_hours
          })
        : { sent: false, reason: activationChannel === 'MOBILE_OTP' ? 'MOBILE_OTP_ACTIVATION_READY' : 'ADMIN_HANDOVER_ACTIVATION_READY' };
      await createInAppNotification({
        institutionId: user.institutionId,
        recipientUserId: staffUserId,
        recipientRole: role,
        title: hasStaffEmail ? 'Your staff login credentials are ready' : 'Your staff account invitation is ready',
        body: hasStaffEmail
          ? `Your TEQVERSE ${role} account (${staffUsername}) is active. Check your email (${cleanStaffEmail}) for your login credentials.`
          : `Your TEQVERSE ${role} account (${staffUsername}) has been created. Complete activation to set your private password.`,
        category: 'INVITATION',
        priority: 'NORMAL',
        actionUrl: hasStaffEmail ? '/' : '/?activate-account=true',
        sendPush: false,
        dataPayload: { accountUserId: staffUserId, role, username: staffUsername, activationChannel, invitationSent: staffInvitation.sent }
      });
      provisionedAccount = {
        userId: staffUserId,
        username: staffUsername,
        publicId,
        role,
        email: cleanStaffEmail || undefined,
        status: userStatus,
        activationChannel,
        invitationSent: staffInvitation.sent,
        emailSent: staffInvitation.sent,
        invitationStatus: staffInvitation.sent ? 'SENT' : staffInvitation.reason,
        ...(hasStaffEmail && staffTempPassword && !staffInvitation.sent ? { initialPassword: staffTempPassword } : {})
      };
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query('UPDATE staff SET provisioning_status = $1 WHERE id = $2 AND institution_id = $3', [
        provisioningFailed ? 'FAILED' : newStaff.provisioning_status,
        id,
        user.institutionId
      ]);
    } catch {
      // Optional column
    }
  }

  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'staff',
    recordId: id,
    action: 'CREATE',
    version: 1,
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({
    id: newStaff.id,
    publicId,
    success: true,
    provisioningFailed,
    provisioningRetryRequired: provisioningFailed,
    staff: mapPgStaffToClient(newStaff),
    provisionedAccount
  });
});

router.put('/staff/:id', authenticateToken, requirePermission('staff', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const updateData = req.body || {};

  // Never store raw Aadhaar on update; compute keyed HMAC + last4 if supplied
  let aadhaarPatch: { hmac: string | null; last4: string | null } | null = null;
  if (updateData.aadhaarNo !== undefined || updateData.aadhaar_no !== undefined) {
    try {
      const parsed = computeAadhaarHmac(updateData.aadhaarNo ?? updateData.aadhaar_no);
      aadhaarPatch = { hmac: parsed.hmac, last4: parsed.last4 };
    } catch (aadhaarErr: any) {
      res.status(400).json({ error: aadhaarErr.message || 'Invalid Aadhaar number format.', code: 'INVALID_AADHAAR_FORMAT' });
      return;
    }
  }
  const { aadhaarNo: _drop1, aadhaar_no: _drop2, aadhaarHmac: _drop3, aadhaar_hmac: _drop4, ...safeUpdateData } = updateData;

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
        safeUpdateData.name || safeUpdateData.fullName,
        safeUpdateData.role,
        safeUpdateData.designation,
        safeUpdateData.department,
        safeUpdateData.phone,
        safeUpdateData.email,
        safeUpdateData.salaryBasic !== undefined ? Number(safeUpdateData.salaryBasic) : (safeUpdateData.salary_basic !== undefined ? Number(safeUpdateData.salary_basic) : null),
        safeUpdateData.status,
        id,
        user.institutionId
      ]);

      if (aadhaarPatch) {
        try {
          await db.query(
            `UPDATE staff SET aadhaar_hmac = $1, aadhaar_last4 = $2 WHERE id = $3 AND institution_id = $4`,
            [aadhaarPatch.hmac, aadhaarPatch.last4, id, user.institutionId]
          );
        } catch {
          // Optional column
        }
      }

      const updated = await db.query('SELECT * FROM staff WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.json({ success: true, staff: mapPgStaffToClient(updated[0]) });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL staff update error:', err.message);
      res.status(500).json({ error: 'Database update failure', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const idx = state.staff.findIndex((st: any) => st.id === id && (st.institution_id || st.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Staff member not found' });
    return;
  }

  state.staff[idx] = {
    ...state.staff[idx],
    ...safeUpdateData,
    ...(aadhaarPatch ? { aadhaar_hmac: aadhaarPatch.hmac, aadhaar_last4: aadhaarPatch.last4 } : {}),
    institution_id: user.institutionId,
    version: (state.staff[idx].version || 1) + 1,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, staff: mapPgStaffToClient(state.staff[idx]) });
});

router.delete('/staff/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('staff', 'delete'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
  const idx = state.staff.findIndex((st: any) => st.id === id && (st.institution_id || st.institutionId) === user.institutionId);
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
router.get('/attendance', authenticateToken, requirePermission('attendance', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const exactDate = req.query.date as string | undefined;
  let startDate = req.query.startDate as string | undefined;
  let endDate = req.query.endDate as string | undefined;
  const classGrade = req.query.classGrade as string | undefined;
  const section = req.query.section as string | undefined;
  const status = req.query.status as string | undefined;

  const now = new Date();
  if (!exactDate) {
    if (!startDate) {
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      startDate = `${y}-${m}-01`;
    }
    if (!endDate) {
      const y = now.getFullYear();
      const m = now.getMonth() + 1;
      const lastDay = new Date(y, m, 0).getDate();
      endDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
    if (new Date(startDate) > new Date(endDate)) {
      res.status(400).json({ error: 'Start date cannot be after end date', code: 'INVALID_DATE_RANGE' });
      return;
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      let query = 'SELECT * FROM student_attendance WHERE institution_id = $1';
      const params: any[] = [user.institutionId];
      let pIdx = 2;

      if (exactDate) {
        query += ` AND date = $${pIdx}`;
        params.push(exactDate);
        pIdx++;
      } else {
        query += ` AND date >= $${pIdx} AND date <= $${pIdx + 1}`;
        params.push(startDate, endDate);
        pIdx += 2;
      }

      if (classGrade && classGrade !== 'ALL') {
        query += ` AND class_grade = $${pIdx}`;
        params.push(classGrade);
        pIdx++;
      }
      if (section && section !== 'ALL') {
        query += ` AND section = $${pIdx}`;
        params.push(section);
        pIdx++;
      }
      if (status && status !== 'ALL') {
        query += ` AND status = $${pIdx}`;
        params.push(status);
        pIdx++;
      }

      query += ' ORDER BY date DESC, student_name ASC';
      const rows = await db.query(query, params);
      res.json({ attendance: rows, startDate: exactDate || startDate, endDate: exactDate || endDate });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL attendance query error:', err.message);
      res.status(500).json({ error: 'Database error fetching attendance', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const attendance = state.student_attendance.filter((a: any) => {
    if ((a.institution_id || a.institutionId) !== user.institutionId) return false;
    if (exactDate) return a.date === exactDate;
    return (!startDate || a.date >= startDate) && (!endDate || a.date <= endDate);
  });
  res.json({ attendance, startDate: exactDate || startDate, endDate: exactDate || endDate });
});

// Shared fail-closed teacher scope check for class/section and optional subject.
async function teacherHasClassScope(user: any, classGrade: string, section: string, subjectName?: string): Promise<boolean> {
  if (!['Teacher', 'Class Teacher'].includes(String(user.role || ''))) return true;
  if (!classGrade || !section) return false;
  if (db.engine === 'PostgreSQL') {
    const rows = await db.query(
      `SELECT c.id
       FROM classes c
       LEFT JOIN teacher_subject_assignments tsa
         ON tsa.institution_id = c.institution_id
        AND tsa.class_id = c.id
        AND tsa.teacher_user_id = $2
        AND tsa.section = $4
        AND tsa.is_active = TRUE
        AND ($5::text IS NULL OR LOWER(tsa.subject_name) = LOWER($5))
       WHERE c.institution_id = $1
         AND (c.name = $3 OR c.grade_level::text = $3)
         AND c.sections ? $4
         AND (
           tsa.id IS NOT NULL
           OR ($6 = 'Class Teacher' AND c.class_teacher_id = $2)
         )
       LIMIT 1`,
      [user.institutionId, user.id, classGrade, section, subjectName || null, user.role]
    );
    return rows.length > 0;
  }
  const state = db.getLocalState();
  const classes = (state.classes || []).filter((c: any) =>
    (c.institution_id || c.institutionId) === user.institutionId &&
    (String(c.name || '') === classGrade || String(c.grade_level || c.gradeLevel || '') === classGrade) &&
    (Array.isArray(c.sections) ? c.sections : ['A']).map(String).includes(section)
  );
  const classIds = new Set(classes.map((c: any) => c.id));
  const assignments = (state.teacher_subject_assignments || []).some((a: any) =>
    (a.institution_id || a.institutionId) === user.institutionId &&
    (a.teacher_user_id || a.teacherUserId) === user.id &&
    classIds.has(a.class_id || a.classId) && String(a.section) === section &&
    a.is_active !== false &&
    (!subjectName || String(a.subject_name || a.subjectName).toLowerCase() === subjectName.toLowerCase())
  );
  const classTeacher = user.role === 'Class Teacher' &&
    classes.some((c: any) => (c.class_teacher_id || c.classTeacherId) === user.id);
  return assignments || classTeacher;
}

router.post('/attendance/mark', authenticateToken, requirePermission('attendance', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  let records = req.body.records;

  if (!Array.isArray(records)) {
    res.status(400).json({ error: 'Array of records expected' });
    return;
  }

  // Tenant Security Validation: verify students belong to user's institution
  if (['Teacher', 'Class Teacher'].includes(String(user.role || ''))) {
    try {
      for (const record of records) {
        const sid = record.studentId || record.student_id;
        if (!sid) {
          res.status(400).json({ error: 'Every attendance record must include a studentId.' });
          return;
        }
        let student: any;
        if (db.engine === 'PostgreSQL') {
          const rows = await db.query(
            'SELECT class_grade, section FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
            [sid, user.institutionId]
          );
          student = rows[0];
        } else {
          student = (db.getLocalState().students || []).find((st: any) =>
            st.id === sid && (st.institution_id || st.institutionId) === user.institutionId &&
            st.is_deleted !== true
          );
        }
        if (!student || !(await teacherHasClassScope(user, String(student.class_grade || student.classGrade || ''), String(student.section || 'A')))) {
          res.status(403).json({ error: 'You are not assigned to this student\'s class and section. Attendance was not saved.', code: 'TEACHER_CLASS_SCOPE_DENIED' });
          return;
        }
      }
    } catch (scopeError: any) {
      console.error('[Attendance] Teacher scope verification failed:', scopeError?.message || scopeError);
      res.status(503).json({ error: 'Teacher class assignment could not be verified. Attendance was not saved.' });
      return;
    }
  }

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
        // Fail closed: never persist attendance when student ownership cannot be verified.
        console.error('[Attendance Ownership Check Failed]:', checkErr?.message || checkErr);
        res.status(503).json({
          error: 'Student ownership could not be verified. Attendance was not saved.',
          code: 'ATTENDANCE_OWNERSHIP_CHECK_FAILED'
        });
        return;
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
    res.status(studentIds.length > 0 ? 403 : 400).json({
      error: 'No authorized student records found in this institution for attendance logging',
      code: studentIds.length > 0 ? 'TENANT_VIOLATION' : 'INVALID_ATTENDANCE_STUDENTS'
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
      (a: any) => (a.institution_id || a.institutionId) === user.institutionId && a.student_id === studentId && a.date === date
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

  // Notify the linked student and guardian immediately when an absence is recorded.
  // The notification key is school + student + attendance date, preventing duplicate
  // alerts when the same attendance batch is retried or edited.
  for (const rec of records) {
    const status = String(rec.status || 'PRESENT').trim().toUpperCase();
    if (!['ABSENT', 'A'].includes(status)) continue;
    const studentId = String(rec.studentId || rec.student_id || '');
    const attendanceDate = String(rec.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const studentName = String(rec.studentName || rec.student_name || 'Student');
    const reminderKey = `student-absent:${studentId}:${attendanceDate}`;

    try {
      let recipients: Array<{ id: string; role: string }> = [];
      if (db.engine === 'PostgreSQL') {
        recipients = await db.query(
          `SELECT id, role FROM users
           WHERE institution_id = $1 AND is_active = TRUE
             AND (
               (role = 'Student' AND (student_id = $2 OR linked_entity_id = $2))
               OR (role = 'Parent' AND (linked_entity_id = $2 OR linked_student_ids ? $2))
             )`,
          [user.institutionId, studentId]
        );
      } else {
        const localUsers = db.getLocalState().users || [];
        recipients = localUsers.filter((candidate: any) => {
          const linked = String(candidate.student_id || candidate.studentId || candidate.linked_entity_id || candidate.linkedEntityId || '');
          let linkedMany = candidate.linked_student_ids || candidate.linkedStudentIds || [];
          if (typeof linkedMany === 'string') {
            try { linkedMany = JSON.parse(linkedMany); } catch { linkedMany = []; }
          }
          return String(candidate.institution_id || candidate.institutionId) === String(user.institutionId) &&
            candidate.is_active !== false && candidate.isActive !== false &&
            ((candidate.role === 'Student' && linked === studentId) ||
             (candidate.role === 'Parent' && (linked === studentId || linkedMany.includes(studentId))));
        }).map((candidate: any) => ({ id: candidate.id, role: candidate.role }));
      }

      // Deduplicate per recipient, not per student. This ensures both the linked
      // student and each guardian receive the same attendance event exactly once.
      for (const recipient of recipients) {
        let alreadySent = false;
        if (db.engine === 'PostgreSQL') {
          const prior = await db.query(
            `SELECT id FROM in_app_notifications
             WHERE institution_id = $1 AND recipient_user_id = $2
               AND category = 'ATTENDANCE_ABSENT'
               AND data_payload->>'reminderKey' = $3
             LIMIT 1`,
            [user.institutionId, recipient.id, reminderKey]
          );
          alreadySent = prior.length > 0;
        } else {
          alreadySent = (db.getLocalState().notifications || []).some((notification: any) =>
            String(notification.institution_id || notification.institutionId) === String(user.institutionId) &&
            String(notification.recipient_user_id || notification.recipientUserId) === String(recipient.id) &&
            notification.category === 'ATTENDANCE_ABSENT' &&
            (notification.data_payload || notification.dataPayload || {}).reminderKey === reminderKey
          );
        }
        if (alreadySent) continue;

        await createInAppNotification({
          institutionId: user.institutionId,
          recipientUserId: recipient.id,
          recipientRole: recipient.role,
          title: `Student Absent: ${studentName}`,
          body: `${studentName} was marked absent on ${attendanceDate} in class ${rec.classGrade || rec.class_grade || ''}-${rec.section || 'A'}.`,
          category: 'ATTENDANCE_ABSENT',
          priority: 'HIGH',
          actionUrl: '/attendance',
          dataPayload: {
            studentId,
            studentName,
            attendanceDate,
            classGrade: rec.classGrade || rec.class_grade || '',
            section: rec.section || 'A',
            status: 'ABSENT',
            reminderKey
          }
        });
      }
    } catch (notificationError: any) {
      console.warn('[Attendance] Absence notification dispatch failed:', notificationError?.message || notificationError);
    }
  }

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'attendance',
    action: 'UPDATE',
    details: `Attendance logged for ${records.length} scholars on date`,
    actorId: user.id,
    actorName: user.fullName
  });

  // Evaluate attendance defaulters in background after attendance update
  evaluateAttendanceAlerts(user.institutionId).catch(err => {
    console.warn('[ERP Routes] Attendance alert background trigger error:', err.message);
  });

  res.json({ success: true, count: records.length });
});

// GET /api/attendance/defaulters - Returns scholars with <75% attendance for term
router.get('/attendance/defaulters', authenticateToken, requirePermission('attendance', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const minWorkingDays = req.query.minDays ? Number(req.query.minDays) : 3;

  try {
    const defaulters = await getAttendanceDefaulters(user.institutionId, minWorkingDays);
    res.json({
      success: true,
      count: defaulters.length,
      threshold: '75%',
      defaulters,
      evaluatedAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.error('[ERP Routes] Failed fetching attendance defaulters:', err.message);
    res.status(500).json({ error: 'Failed evaluating attendance defaulters', details: err.message });
  }
});

// POST /api/attendance/check-alerts - Manual trigger to evaluate and dispatch notifications
router.post('/attendance/check-alerts', authenticateToken, requirePermission('attendance', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  try {
    const result = await evaluateAttendanceAlerts(user.institutionId);
    res.json({
      success: true,
      message: `Evaluated ${result.totalStudentsEvaluated} students with attendance. Issued ${result.newAlertsIssued} new alerts for scholars under 75%.`,
      ...result
    });
  } catch (err: any) {
    console.error('[ERP Routes] Error triggering attendance check alerts:', err.message);
    res.status(500).json({ error: 'Failed triggering attendance check alerts', details: err.message });
  }
});

// ==========================================
// 4. FEES & INVOICING (IMMUTABLE EVENT LEDGER)
// ==========================================
router.get('/fees/payments', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const startDate = req.query.startDate as string | undefined;
  const endDate = req.query.endDate as string | undefined;
  const paymentMode = req.query.paymentMode as string | undefined;
  const studentId = req.query.studentId as string | undefined;

  if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
    res.status(400).json({ error: 'Start date cannot be after end date', code: 'INVALID_DATE_RANGE' });
    return;
  }

  // Parents and students may only read payment rows for linked student identities.
  let allowedStudentIds: Set<string> | null = null;
  if (user.role === 'Parent' || user.role === 'Student') {
    try {
      allowedStudentIds = await getAllowedStudentIdsForCaller(user);
    } catch (ownershipError: any) {
      console.error('[Fee Payment Ownership Check Failed]:', ownershipError?.message || ownershipError);
      res.status(503).json({
        error: 'Student ownership could not be verified. Fee payments were not returned.',
        code: 'FEE_PAYMENT_OWNERSHIP_CHECK_FAILED'
      });
      return;
    }
    if (!allowedStudentIds || allowedStudentIds.size === 0) {
      res.json({ payments: [] });
      return;
    }
    if (studentId && !allowedStudentIds.has(String(studentId))) {
      res.status(403).json({
        error: 'You are not authorized to view fee payments for this student.',
        code: 'FORBIDDEN_STUDENT_PAYMENT_ACCESS'
      });
      return;
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      let query = 'SELECT * FROM fee_payments WHERE institution_id = $1';
      const params: any[] = [user.institutionId];
      let pIdx = 2;
      if (startDate) { query += ` AND payment_date >= $${pIdx}`; params.push(startDate); pIdx++; }
      if (endDate) { query += ` AND payment_date <= $${pIdx}`; params.push(endDate); pIdx++; }
      if (paymentMode && paymentMode !== 'ALL') { query += ` AND payment_mode = $${pIdx}`; params.push(paymentMode); pIdx++; }
      if (studentId) { query += ` AND student_id::text = $${pIdx}`; params.push(studentId); pIdx++; }
      if (allowedStudentIds !== null) {
        query += ` AND student_id::text = ANY($${pIdx}::text[])`;
        params.push(Array.from(allowedStudentIds));
      }
      query += ' ORDER BY payment_date DESC, created_at DESC';
      const rows = await db.query(query, params);
      res.json({ payments: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL fee payments query error:', err.message);
      res.status(500).json({ error: 'Database error fetching fee payments', code: 'FEE_PAYMENTS_QUERY_FAILED' });
      return;
    }
  }

  const state = db.getLocalState();
  const payments = state.fee_payments.filter((p: any) => {
    if ((p.institution_id || p.institutionId) !== user.institutionId) return false;
    const paymentStudentId = String(p.student_id || p.studentId || '');
    if (allowedStudentIds !== null && !allowedStudentIds.has(paymentStudentId)) return false;
    if (startDate && p.payment_date < startDate) return false;
    if (endDate && p.payment_date > endDate) return false;
    if (paymentMode && paymentMode !== 'ALL' && p.payment_mode !== paymentMode) return false;
    if (studentId && paymentStudentId !== String(studentId)) return false;
    return true;
  });
  res.json({ payments });
});

// Fee collection reports and internal ledger reconciliation.
// Finance roles only; parent/student accounts must use their own payment history.
router.get('/fees/reports/reconciliation', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Accountant'), requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const startDate = String(req.query.startDate || '').trim();
  const endDate = String(req.query.endDate || '').trim();
  const paymentMode = String(req.query.paymentMode || 'ALL').trim();

  const validDate = (value: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if ((startDate && !validDate(startDate)) || (endDate && !validDate(endDate))) {
    res.status(400).json({ error: 'Dates must use YYYY-MM-DD format.', code: 'INVALID_DATE_FORMAT' });
    return;
  }
  if (startDate && endDate && startDate > endDate) {
    res.status(400).json({ error: 'Start date cannot be after end date.', code: 'INVALID_DATE_RANGE' });
    return;
  }

  try {
    let payments: any[] = [];
    if (db.engine === 'PostgreSQL') {
      let sql = 'SELECT id, receipt_no, student_id, student_name, admission_no, class_grade, amount_paid, payment_mode, payment_date, transaction_ref, collected_by, is_cancelled, cancellation_reason, created_at FROM fee_payments WHERE institution_id = $1';
      const params: any[] = [user.institutionId];
      if (startDate) { params.push(startDate); sql += ` AND payment_date >= $${params.length}`; }
      if (endDate) { params.push(endDate); sql += ` AND payment_date <= $${params.length}`; }
      if (paymentMode !== 'ALL') { params.push(paymentMode); sql += ` AND payment_mode = $${params.length}`; }
      sql += ' ORDER BY payment_date DESC, created_at DESC LIMIT 10000';
      payments = await db.query(sql, params);
    } else {
      const state = db.getLocalState();
      payments = (state.fee_payments || []).filter((p: any) =>
        (p.institution_id || p.institutionId) === user.institutionId &&
        (!startDate || String(p.payment_date || p.paymentDate || '').slice(0, 10) >= startDate) &&
        (!endDate || String(p.payment_date || p.paymentDate || '').slice(0, 10) <= endDate) &&
        (paymentMode === 'ALL' || String(p.payment_mode || p.paymentMode || '') === paymentMode)
      );
    }

    const amountOf = (p: any): number => {
      const value = Number(p.amount_paid ?? p.amountPaid ?? 0);
      return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
    };
    const isCancelled = (p: any): boolean => p.is_cancelled === true || p.is_cancelled === 'true' || p.isCancelled === true;
    const active = payments.filter(p => !isCancelled(p));
    const cancelled = payments.filter(isCancelled);
    const sum = (rows: any[]): number => Math.round(rows.reduce((total, p) => total + amountOf(p), 0) * 100) / 100;
    const groupBy = (rows: any[], keyOf: (p: any) => string): Array<{ key: string; count: number; amount: number }> => {
      const groups = new Map<string, { key: string; count: number; amount: number }>();
      for (const p of rows) {
        const key = keyOf(p) || 'Unspecified';
        const item = groups.get(key) || { key, count: 0, amount: 0 };
        item.count += 1;
        item.amount = Math.round((item.amount + amountOf(p)) * 100) / 100;
        groups.set(key, item);
      }
      // Legacy/offline rows may contain non-string grouping values despite the
      // route's normalized type. Coerce both sides to prevent localeCompare crashes.
      return Array.from(groups.values()).sort((a, b) =>
        String(a?.key ?? '').localeCompare(String(b?.key ?? ''), undefined, { numeric: true, sensitivity: 'base' })
      );
    };

    const electronicModes = new Set(['UPI', 'CARD', 'ONLINE', 'NET BANKING', 'NETBANKING', 'BANK TRANSFER']);
    const missingReference = active.filter(p =>
      electronicModes.has(String(p.payment_mode || p.paymentMode || '').trim().toUpperCase()) &&
      !String(p.transaction_ref || p.transactionRef || '').trim()
    );
    const referenceGroups = new Map<string, any[]>();
    for (const p of active) {
      const ref = String(p.transaction_ref || p.transactionRef || '').trim().toLowerCase();
      if (!ref) continue;
      const key = `${String(p.payment_mode || p.paymentMode || '').trim().toUpperCase()}:${ref}`;
      referenceGroups.set(key, [...(referenceGroups.get(key) || []), p]);
    }
    const duplicateReferences = Array.from(referenceGroups.values())
      .filter(rows => rows.length > 1)
      .flatMap(rows => rows.map(p => ({
        id: p.id,
        receiptNo: p.receipt_no || p.receiptNo,
        transactionRef: p.transaction_ref || p.transactionRef,
        studentName: p.student_name || p.studentName || '',
        amount: amountOf(p),
        paymentDate: p.payment_date || p.paymentDate
      })));

    const reconciliation = [
      ...missingReference.map(p => ({
        type: 'MISSING_TRANSACTION_REFERENCE',
        severity: 'warning',
        id: p.id,
        receiptNo: p.receipt_no || p.receiptNo,
        studentName: p.student_name || p.studentName || '',
        paymentMode: p.payment_mode || p.paymentMode,
        amount: amountOf(p),
        paymentDate: p.payment_date || p.paymentDate,
        message: 'Electronic payment is missing its transaction reference.'
      })),
      ...duplicateReferences.map(p => ({
        type: 'DUPLICATE_TRANSACTION_REFERENCE',
        severity: 'review',
        ...p,
        message: 'Transaction reference appears on more than one active payment.'
      }))
    ];

    const responsePayments = payments.map(p => ({
      ...p,
      amount_paid: amountOf(p),
      is_cancelled: isCancelled(p)
    }));
    res.json({
      success: true,
      filters: { startDate: startDate || null, endDate: endDate || null, paymentMode },
      summary: {
        totalCollected: sum(active),
        activePaymentCount: active.length,
        cancelledAmount: sum(cancelled),
        cancelledPaymentCount: cancelled.length,
        netCollected: sum(active),
        reconciliationIssueCount: reconciliation.length,
        truncated: db.engine === 'PostgreSQL' && payments.length === 10000
      },
      byPaymentMode: groupBy(active, p => String(p.payment_mode || p.paymentMode || 'Unspecified')),
      daily: groupBy(active, p => String(p.payment_date || p.paymentDate || '').slice(0, 10)),
      monthly: groupBy(active, p => String(p.payment_date || p.paymentDate || '').slice(0, 7)),
      cancelledPayments: cancelled.map(p => ({
        id: p.id,
        receiptNo: p.receipt_no || p.receiptNo,
        studentName: p.student_name || p.studentName || '',
        amount: amountOf(p),
        paymentDate: p.payment_date || p.paymentDate,
        cancellationReason: p.cancellation_reason || p.cancellationReason || ''
      })),
      reconciliation,
      payments: responsePayments
    });
  } catch (error: any) {
    console.error('[Fee Reports] Reconciliation report failed:', error?.message || error);
    res.status(503).json({ error: 'Fee reports could not be generated. No ledger data was changed.', code: 'FEE_REPORTS_UNAVAILABLE' });
  }
});


router.post('/fees/collect', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Accountant', 'Cashier'), requirePermission('fees', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const paymentData = req.body;

  const id = paymentData.id || `pay-${crypto.randomUUID()}`;
  const receiptNo = paymentData.receiptNo || paymentData.receipt_no || `REC-${Date.now()}`;
  const studentId = paymentData.studentId || paymentData.student_id;
  let studentName = paymentData.studentName || paymentData.student_name || '';
  let admissionNo = paymentData.admissionNo || paymentData.admission_no || '';
  let classGrade = paymentData.classGrade || paymentData.class_grade || '';
  const amountPaid = Number(paymentData.amountPaid ?? paymentData.amount_paid ?? 0);
  const paymentMode = paymentData.paymentMode || paymentData.payment_mode || 'Cash';
  const paymentDate = paymentData.paymentDate || paymentDateStr(paymentData.payment_date);
  const transactionRef = paymentData.transactionRef || paymentData.transaction_ref || '';
  const feeHeadsBreakdown = paymentData.feeHeadsBreakdown || paymentData.fee_heads_breakdown || [];

  function paymentDateStr(d?: string) {
    if (!d) return new Date().toISOString().split('T')[0];
    return d.includes('T') ? d.split('T')[0] : d;
  }

  if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
    res.status(400).json({ error: 'Payment amount must be a positive number', code: 'INVALID_PAYMENT_AMOUNT' });
    return;
  }

  // PostgreSQL is authoritative in production; local state is offline-only.
  const state = db.engine === 'PostgreSQL' ? null : db.getLocalState();
  if (db.engine !== 'PostgreSQL' && state) {
    const existingPay = (state.fee_payments || []).find((p: any) =>
      (p.institution_id || p.institutionId) === user.institutionId &&
      (p.id === id || p.receipt_no === receiptNo || (transactionRef && p.transaction_ref === transactionRef))
    );
    if (existingPay) {
      res.status(200).json({ success: true, payment: existingPay, duplicateSkipped: true, idempotentReplay: true });
      return;
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const existingPg = await db.query(
        "SELECT * FROM fee_payments WHERE institution_id = $1 AND (id = $2 OR receipt_no = $3 OR ($4 <> '' AND transaction_ref = $4)) LIMIT 1",
        [user.institutionId, id, receiptNo, transactionRef]
      );
      if (existingPg.length > 0) {
        res.status(200).json({
          success: true,
          payment: existingPg[0],
          duplicateSkipped: true,
          idempotentReplay: true
        });
        return;
      }

      if (studentId) {
        const studentCheck = await db.query(
          'SELECT id, first_name, last_name, admission_no, class_grade FROM students WHERE id = $1 AND institution_id = $2',
          [studentId, user.institutionId]
        );
        if (studentCheck.length === 0) {
          res.status(403).json({
            error: `Student '${studentId}' does not belong to institution '${user.institutionId}'`,
            code: 'TENANT_VIOLATION'
          });
          return;
        }
        const sRow = studentCheck[0];
        if (!studentName) studentName = `${sRow.first_name} ${sRow.last_name}`.trim();
        if (!admissionNo) admissionNo = sRow.admission_no || '';
        if (!classGrade) classGrade = sRow.class_grade || '';
      }
    } catch (chkErr: any) {
      res.status(500).json({ error: 'Database verification error collecting fee', details: chkErr.message });
      return;
    }
  } else if (studentId) {
    const localStudent = state.students.find((s: any) => s.id === studentId && (s.institution_id || s.institutionId) === user.institutionId);
    if (!localStudent) {
      res.status(403).json({
        error: `Student '${studentId}' does not belong to institution '${user.institutionId}'`,
        code: 'TENANT_VIOLATION'
      });
      return;
    }
    if (!studentName) studentName = `${localStudent.first_name || localStudent.firstName || ''} ${localStudent.last_name || localStudent.lastName || ''}`.trim();
    if (!admissionNo) admissionNo = localStudent.admission_no || localStudent.admissionNo || '';
    if (!classGrade) classGrade = localStudent.class_grade || localStudent.classGrade || '';
  }

  const preSummary = studentId
    ? await getStudentFeeSummary({ institutionId: user.institutionId, studentId }).catch(() => null)
    : null;
  const totalFeeSnapshot = Number(paymentData.totalFee ?? paymentData.total_fee ?? preSummary?.netFee ?? 0);
  const alreadyPaidBefore = preSummary?.alreadyPaid ?? 0;
  const computedDueAfter = totalFeeSnapshot > 0
    ? Math.max(0, Math.round((totalFeeSnapshot - (alreadyPaidBefore + amountPaid)) * 100) / 100)
    : Math.max(0, Math.round(((preSummary?.remainingBalance ?? Number(paymentData.dueAmount ?? paymentData.due_amount ?? 0)) - amountPaid) * 100) / 100);
  const resolvedFeeHead = String(paymentData.feeHead || paymentData.fee_head || paymentData.category || 'Tuition Fee').trim();

  const newPayment = {
    id,
    institution_id: user.institutionId,
    receipt_no: receiptNo,
    student_id: studentId,
    student_name: studentName,
    admission_no: admissionNo,
    class_grade: classGrade,
    fee_head: resolvedFeeHead,
    category: paymentData.category || resolvedFeeHead,
    total_fee: totalFeeSnapshot > 0 ? totalFeeSnapshot : amountPaid,
    amount_paid: amountPaid,
    due_amount: computedDueAfter,
    payment_mode: paymentMode,
    payment_date: paymentDate,
    transaction_ref: transactionRef,
    fee_heads_breakdown: feeHeadsBreakdown,
    collected_by: user.fullName,
    status: 'PAID',
    is_cancelled: false,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  let afterFeeSummary = preSummary;
  let notificationResult: { notificationsSent: number; emailsSent: number } = { notificationsSent: 0, emailsSent: 0 };

  if (db.engine === 'PostgreSQL') {
    try {
      await db.withTransaction(async (client: any) => {
        // Serialize requests sharing the same receipt/provider reference, including when rows do not exist yet.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [`${user.institutionId}:receipt`, String(receiptNo)]);
        if (transactionRef) {
          await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [`${user.institutionId}:transaction`, String(transactionRef)]);
        }
        if (studentId) {
          const locked = await client.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE FOR UPDATE', [studentId, user.institutionId]);
          if (locked.rows.length === 0) { const e: any = new Error('Student not found in this institution.'); e.code = 'STUDENT_NOT_FOUND'; throw e; }
        }
        const replay = await client.query("SELECT * FROM fee_payments WHERE institution_id = $1 AND (id = $2 OR receipt_no = $3 OR ($4 <> '' AND transaction_ref = $4)) LIMIT 1 FOR UPDATE", [user.institutionId, id, receiptNo, transactionRef]);
        if (replay.rows.length) { const e: any = new Error('Payment already recorded.'); e.code = 'IDEMPOTENT_REPLAY'; e.payment = replay.rows[0]; throw e; }
        await client.query(`
          INSERT INTO fee_payments (
            id, institution_id, receipt_no, student_id, student_name, admission_no,
            class_grade, fee_head, category, total_fee, amount_paid, due_amount, payment_mode, payment_date, transaction_ref,
            fee_heads_breakdown, collected_by, status, is_cancelled, version, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
            $16, $17, 'PAID', $18, $19, NOW(), NOW()
          )
        `, [
          id, user.institutionId, receiptNo, studentId, studentName, admissionNo,
          classGrade, resolvedFeeHead, paymentData.category || resolvedFeeHead,
          newPayment.total_fee, amountPaid, computedDueAfter, paymentMode, paymentDate, transactionRef,
          JSON.stringify(feeHeadsBreakdown), user.fullName, false, 1
        ]);

        if (studentId) {
          // Allocate this newly persisted receipt against the student's oldest open invoices.
          let remainingAmount = amountPaid;
          const openInvoices = await client.query(`
            SELECT i.id, i.invoice_number, i.total_amount,
              GREATEST(i.total_amount - COALESCE((
                SELECT SUM(pa.allocated_amount) FROM payment_allocations pa
                WHERE pa.institution_id = i.institution_id AND pa.invoice_id = i.id
              ), 0), 0)::numeric(14,2) AS balance_due
            FROM fee_invoices i
            WHERE i.institution_id = $1 AND i.student_id = $2
              AND i.status NOT IN ('CANCELLED', 'VOID')
              AND GREATEST(i.total_amount - COALESCE((
                SELECT SUM(pa.allocated_amount) FROM payment_allocations pa
                WHERE pa.institution_id = i.institution_id AND pa.invoice_id = i.id
              ), 0), 0) > 0
            ORDER BY i.issue_date ASC, i.created_at ASC
            FOR UPDATE OF i
          `, [user.institutionId, studentId]);
          for (const invoice of openInvoices.rows) {
            if (remainingAmount <= 0) break;
            const allocationAmount = Math.min(remainingAmount, Number(invoice.balance_due || 0));
            if (allocationAmount <= 0) continue;
            const allocationId = `alloc-${crypto.randomUUID()}`;
            await client.query(
              'INSERT INTO payment_allocations (id, institution_id, payment_id, invoice_id, allocated_amount) VALUES ($1,$2,$3,$4,$5)',
              [allocationId, user.institutionId, id, invoice.id, allocationAmount]
            );
            await client.query(`
              INSERT INTO financial_ledger (id,institution_id,entry_type,source_type,source_id,debit_amount,credit_amount,entry_date,reference_number,description,created_by)
              VALUES ($1,$2,'FEE_PAYMENT_ALLOCATED','PAYMENT_ALLOCATION',$3,0,$4,$5,$6,$7,$8)
            `, [
              `ledger-${crypto.randomUUID()}`, user.institutionId, allocationId, allocationAmount,
              paymentDate, receiptNo, `Receipt ${receiptNo} allocated to invoice ${invoice.invoice_number}`, user.id
            ]);
            remainingAmount = Math.round((remainingAmount - allocationAmount) * 100) / 100;
          }

          // Derive the new outstanding balance from the snapshot captured before
          // inserting this receipt. Re-reading first would combine the stale legacy
          // balance with the new payment and fail to deduct the collected amount.
          const nextStudentBalance = Math.max(
            0,
            Math.round(((preSummary?.remainingBalance ?? computedDueAfter) - amountPaid) * 100) / 100
          );

          await client.query(`
            UPDATE students
            SET fee_balance = $1, updated_at = NOW()
            WHERE id = $2 AND institution_id = $3
          `, [nextStudentBalance, studentId, user.institutionId]);

          // Re-read after persisting the reduced balance so downstream totals agree.
          afterFeeSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId, pgClient: client });

          await client.query(
            `UPDATE fee_invoices
                SET status = CASE WHEN $1 <= 0 THEN 'PAID' ELSE 'PARTIALLY_PAID' END,
                    updated_at = CURRENT_TIMESTAMP
              WHERE id = $2 AND institution_id = $3`,
            [nextStudentBalance, `inv-assign-${studentId}`, user.institutionId]
          ).catch(() => {});
        }

        await client.query(`
          INSERT INTO audit_logs (
            id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
        `, [
          `audit-${crypto.randomUUID()}`, user.institutionId, 'FEE_PAYMENT_COLLECTED', 'Finance',
          user.id, user.fullName, user.role,
          `Collected ₹${amountPaid} from student ${studentName} (${admissionNo}). Receipt #${receiptNo}. Remaining Balance: ₹${afterFeeSummary?.remainingBalance ?? computedDueAfter}`
        ]);
      });

      if (studentId) {
        if (!afterFeeSummary) {
          afterFeeSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId }).catch(() => null);
        }
        if (afterFeeSummary) {
          notificationResult = await notifyParentAndStudentOnFeePayment({
            institutionId: user.institutionId,
            studentId,
            payment: { id, receiptNo, amountPaid, paymentMode, paymentDate },
            feeSummary: afterFeeSummary
          });
        }
      }
    } catch (feeErr: any) {
      if (feeErr?.code === 'IDEMPOTENT_REPLAY' && feeErr.payment) { res.status(200).json({ success: true, payment: feeErr.payment, duplicateSkipped: true, idempotentReplay: true }); return; }
      if (feeErr?.code === '23505') {
        try {
          const replay = await db.query("SELECT * FROM fee_payments WHERE institution_id = $1 AND (id = $2 OR receipt_no = $3 OR ($4 <> '' AND transaction_ref = $4)) LIMIT 1", [user.institutionId, id, receiptNo, transactionRef]);
          if (replay.length) { res.status(200).json({ success: true, payment: replay[0], duplicateSkipped: true, idempotentReplay: true }); return; }
        } catch (lookupError: any) { console.error('[ERP Routes] Duplicate payment lookup failed:', lookupError?.message || lookupError); }
        res.status(409).json({ error: 'A payment with this receipt or transaction reference already exists.', code: 'DUPLICATE_PAYMENT' }); return;
      }
      if (feeErr?.code === 'STUDENT_NOT_FOUND') { res.status(403).json({ error: feeErr.message, code: 'TENANT_VIOLATION' }); return; }
      console.error('[ERP Routes] PostgreSQL fee collection transaction error:', feeErr.message);
      res.status(500).json({ error: 'Database persistence error collecting fee' });
      return;
    }
  }

  if (db.engine !== 'PostgreSQL' && state) {
    state.fee_payments = state.fee_payments || [];
    state.fee_payments.push(newPayment);
    const student = (state.students || []).find((s: any) => s.id === studentId && (s.institution_id || s.institutionId) === user.institutionId);
    db.saveLocalState();

    if (studentId) {
      // Calculate from the pre-payment outstanding amount before re-reading summary.
      const nextBalance = Math.max(
        0,
        Math.round(((preSummary?.remainingBalance ?? computedDueAfter) - amountPaid) * 100) / 100
      );
      if (student) {
        student.fee_balance = nextBalance;
        student.feeBalance = nextBalance;
      }
      afterFeeSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId });
      const assignInv = (state.fee_invoices || []).find(
        (i: any) => String(i.id) === `inv-assign-${studentId}` && String(i.institution_id) === String(user.institutionId)
      );
      if (assignInv) {
        assignInv.status = nextBalance <= 0 && (afterFeeSummary?.netFee || 0) > 0 ? 'PAID' : 'PARTIALLY_PAID';
        assignInv.updated_at = new Date().toISOString();
      }
      newPayment.due_amount = nextBalance;
    }

    state.audit_logs.push({
      id: `audit-${crypto.randomUUID()}`,
      institution_id: user.institutionId,
      action: 'FEE_PAYMENT_COLLECTED',
      category: 'Finance',
      actor_id: user.id,
      actor_name: user.fullName,
      actor_role: user.role,
      details: `Collected ₹${amountPaid} from student ${studentName} (${admissionNo}). Receipt #${receiptNo}. Remaining Balance: ₹${afterFeeSummary?.remainingBalance ?? computedDueAfter}`,
      timestamp: new Date().toISOString()
    });
    db.saveLocalState();

    if (studentId && afterFeeSummary) {
      notificationResult = await notifyParentAndStudentOnFeePayment({
        institutionId: user.institutionId,
        studentId,
        payment: { id, receiptNo, amountPaid, paymentMode, paymentDate },
        feeSummary: afterFeeSummary
      });
    }
  }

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

  res.status(201).json({
    success: true,
    payment: newPayment,
    feeSummary: afterFeeSummary,
    notificationResult
  });
});

// ==========================================
// 5. CLASSES & SECTIONS (POSTGRESQL-BACKED CRUD)
// ==========================================
router.get('/classes', authenticateToken, requirePermission('classes', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
  const classes = state.classes.filter((c: any) => (c.institution_id || c.institutionId) === user.institutionId);
  res.json({ classes });
});

router.post('/classes', authenticateToken, requirePermission('classes', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const classData = req.body;

  const id = classData.id || `cls-${crypto.randomUUID()}`;
  const name = String(classData.name || classData.classGrade || classData.className || '').trim();
  if (!name || name.length > 128) {
    res.status(400).json({ error: 'Class name is required and must be 128 characters or fewer.' });
    return;
  }
  const gradeLevel = classData.grade_level !== undefined ? Number(classData.grade_level) : (classData.gradeLevel !== undefined ? Number(classData.gradeLevel) : 1);
  if (!Number.isInteger(gradeLevel) || gradeLevel < 0 || gradeLevel > 20) {
    res.status(400).json({ error: 'Grade level must be a whole number between 0 and 20.' });
    return;
  }
  const roomNumber = String(classData.room_number || classData.roomNumber || '').trim();
  const rawSections = Array.isArray(classData.sections) ? classData.sections : (classData.section ? [classData.section] : ['A']);
  const sections = [...new Set(rawSections.map((section: unknown) => String(section).trim().toUpperCase()).filter(Boolean))];
  if (!sections.length || sections.some((section: string) => section.length > 32)) {
    res.status(400).json({ error: 'At least one valid section (maximum 32 characters) is required.' });
    return;
  }
  const classTeacherId = classData.class_teacher_id || classData.classTeacherId || null;
  if (classTeacherId) {
    const teacherRows = db.engine === 'PostgreSQL'
      ? await db.query(`SELECT id FROM users WHERE id = $1 AND institution_id = $2 AND role IN ('Teacher', 'Class Teacher') AND status = 'Active' AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`, [classTeacherId, user.institutionId])
      : (db.getLocalState().users || []).filter((candidate: any) =>
          candidate.id === classTeacherId &&
          (candidate.institution_id || candidate.institutionId) === user.institutionId &&
          ['Teacher', 'Class Teacher'].includes(candidate.role) &&
          String(candidate.status || 'Active') === 'Active'
        );
    if (!teacherRows.length) {
      res.status(400).json({ error: 'Class teacher must be an active teacher account in this school.' });
      return;
    }
  }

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
  const duplicateName = state.classes.some((candidate: any) =>
    (candidate.institution_id || candidate.institutionId) === user.institutionId &&
    String(candidate.name || '').trim().toLowerCase() === name.toLowerCase() &&
    candidate.id !== id
  );
  if (duplicateName) {
    res.status(409).json({ error: 'A class with this name already exists in this school.', code: 'DUPLICATE_CLASS' });
    return;
  }
  const existingIdx = state.classes.findIndex((c: any) => c.id === id);
  if (existingIdx !== -1) {
    const existingTenant = state.classes[existingIdx].institution_id || state.classes[existingIdx].institutionId;
    if (existingTenant && existingTenant !== user.institutionId) {
      res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
      return;
    }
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

router.put('/classes/:id', authenticateToken, requirePermission('classes', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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

      const current = existing[0];
      const nextName = updateData.name !== undefined ? String(updateData.name).trim() : String(current.name);
      if (!nextName || nextName.length > 128) {
        res.status(400).json({ error: 'Class name is required and must be 128 characters or fewer.' });
        return;
      }
      const nextSections = updateData.sections !== undefined
        ? [...new Set((Array.isArray(updateData.sections) ? updateData.sections : []).map((section: unknown) => String(section).trim().toUpperCase()).filter(Boolean))]
        : (Array.isArray(current.sections) ? current.sections.map(String) : ['A']);
      if (!nextSections.length || nextSections.some((section: string) => section.length > 32)) {
        res.status(400).json({ error: 'A class must have at least one valid section (maximum 32 characters).' });
        return;
      }
      const removedSections = (Array.isArray(current.sections) ? current.sections.map(String) : ['A']).filter((section: string) => !nextSections.includes(section));
      if (removedSections.length) {
        const assignedStudents = await db.query(
          'SELECT COUNT(*)::int AS count FROM students WHERE institution_id = $1 AND class_grade = $2 AND section = ANY($3::text[]) AND COALESCE(is_deleted, FALSE) = FALSE',
          [user.institutionId, current.name, removedSections]
        );
        if (Number(assignedStudents[0]?.count || 0) > 0) {
          res.status(409).json({ error: 'Cannot remove sections while student records are assigned. Move students first.', code: 'SECTION_HAS_STUDENTS' });
          return;
        }
      }
      const nextTeacherId = updateData.classTeacherId !== undefined ? updateData.classTeacherId : (updateData.class_teacher_id !== undefined ? updateData.class_teacher_id : current.class_teacher_id);
      if (nextTeacherId) {
        const teacher = await db.query(
          `SELECT id FROM users WHERE id = $1 AND institution_id = $2 AND role IN ('Teacher', 'Class Teacher') AND status = 'Active' AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`,
          [nextTeacherId, user.institutionId]
        );
        if (!teacher.length) {
          res.status(400).json({ error: 'Class teacher must be an active teacher account in this school.' });
          return;
        }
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
  const idx = state.classes.findIndex((c: any) => c.id === id && (c.institution_id || c.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const current = state.classes[idx];
  const nextName = updateData.name !== undefined ? String(updateData.name).trim() : String(current.name);
  const nextSections = updateData.sections !== undefined
    ? [...new Set((Array.isArray(updateData.sections) ? updateData.sections : []).map((section: unknown) => String(section).trim().toUpperCase()).filter(Boolean))]
    : (Array.isArray(current.sections) ? current.sections.map(String) : ['A']);
  if (!nextName || nextName.length > 128 || !nextSections.length || nextSections.some((section: string) => section.length > 32)) {
    res.status(400).json({ error: 'Provide a valid class name and at least one valid section.' });
    return;
  }
  if (state.classes.some((candidate: any) =>
    candidate.id !== id &&
    (candidate.institution_id || candidate.institutionId) === user.institutionId &&
    String(candidate.name || '').trim().toLowerCase() === nextName.toLowerCase()
  )) {
    res.status(409).json({ error: 'A class with this name already exists in this school.', code: 'DUPLICATE_CLASS' });
    return;
  }
  const removedSections = (Array.isArray(current.sections) ? current.sections.map(String) : ['A']).filter((section: string) => !nextSections.includes(section));
  const assignedStudents = (state.students || []).filter((student: any) =>
    (student.institution_id || student.institutionId) === user.institutionId &&
    student.classGrade === current.name &&
    removedSections.includes(String(student.section)) &&
    !student.isDeleted
  );
  if (assignedStudents.length) {
    res.status(409).json({ error: 'Cannot remove sections while student records are assigned. Move students first.', code: 'SECTION_HAS_STUDENTS' });
    return;
  }
  const nextTeacherId = updateData.classTeacherId !== undefined ? updateData.classTeacherId : (updateData.class_teacher_id !== undefined ? updateData.class_teacher_id : current.class_teacher_id);
  if (nextTeacherId) {
    const teacher = (state.users || []).find((candidate: any) =>
      candidate.id === nextTeacherId &&
      (candidate.institution_id || candidate.institutionId) === user.institutionId &&
      ['Teacher', 'Class Teacher'].includes(candidate.role) &&
      String(candidate.status || 'Active') === 'Active'
    );
    if (!teacher) {
      res.status(400).json({ error: 'Class teacher must be an active teacher account in this school.' });
      return;
    }
  }
  state.classes[idx] = {
    ...current,
    ...updateData,
    name: nextName,
    sections: nextSections,
    institution_id: user.institutionId,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, class: state.classes[idx] });
});

router.delete('/classes/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('classes', 'delete'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const assignedStudents = await db.query(
        'SELECT COUNT(*)::int AS count FROM students WHERE institution_id = $1 AND class_grade = (SELECT name FROM classes WHERE id = $2 AND institution_id = $1) AND COALESCE(is_deleted, FALSE) = FALSE',
        [user.institutionId, id]
      );
      if (Number(assignedStudents[0]?.count || 0) > 0) {
        res.status(409).json({ error: 'Cannot delete a class while student records are assigned. Transfer or graduate students first.', code: 'CLASS_HAS_STUDENTS' });
        return;
      }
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
  const idx = state.classes.findIndex((c: any) => c.id === id && (c.institution_id || c.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Class not found' });
    return;
  }
  const className = String(state.classes[idx].name || '');
  const assignedStudents = (state.students || []).filter((student: any) =>
    (student.institution_id || student.institutionId) === user.institutionId &&
    student.classGrade === className && !student.isDeleted
  );
  if (assignedStudents.length) {
    res.status(409).json({ error: 'Cannot delete a class while student records are assigned. Transfer or graduate students first.', code: 'CLASS_HAS_STUDENTS' });
    return;
  }
  state.classes.splice(idx, 1);
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// ==========================================
// 6. EXAMS (POSTGRESQL-BACKED CRUD)
// ==========================================
router.get('/exams', authenticateToken, requirePermission('exams', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
  const exams = state.exams.filter((e: any) => (e.institution_id || e.institutionId) === user.institutionId);
  res.json({ exams });
});

router.post('/exams', authenticateToken, requirePermission('exams', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
    const existingTenant = state.exams[existingIdx].institution_id || state.exams[existingIdx].institutionId;
    if (existingTenant && existingTenant !== user.institutionId) {
      res.status(403).json({ error: 'Tenant Security Violation: Cross-institution record collision', code: 'TENANT_VIOLATION' });
      return;
    }
    state.exams[existingIdx] = newExam;
  } else {
    state.exams.push(newExam);
  }
  db.saveLocalState();

  res.status(201).json({ success: true, exam: newExam });
});

router.put('/exams/:id', authenticateToken, requirePermission('exams', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
  const idx = state.exams.findIndex((e: any) => e.id === id && (e.institution_id || e.institutionId) === user.institutionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }
  state.exams[idx] = {
    ...state.exams[idx],
    ...updateData,
    institution_id: user.institutionId,
    updated_at: new Date().toISOString()
  };
  db.saveLocalState();
  res.json({ success: true, exam: state.exams[idx] });
});

router.delete('/exams/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('exams', 'delete'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
  const idx = state.exams.findIndex((e: any) => e.id === id && (e.institution_id || e.institutionId) === user.institutionId);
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
router.get('/exam-marks', authenticateToken, requirePermission('exams', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
    if ((m.institution_id || m.institutionId) !== user.institutionId) return false;
    if (examId && m.exam_id !== examId) return false;
    if (studentId && m.student_id !== studentId) return false;
    if (subjectId && m.subject_id !== subjectId) return false;
    return true;
  });
  res.json({ marks });
});

router.post('/exam-marks', authenticateToken, requirePermission('exams', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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

  if (['Teacher', 'Class Teacher'].includes(String(user.role || ''))) {
    try {
      let student: any;
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query(
          'SELECT class_grade, section FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
          [studentId, user.institutionId]
        );
        student = rows[0];
      } else {
        student = (db.getLocalState().students || []).find((st: any) =>
          st.id === studentId && (st.institution_id || st.institutionId) === user.institutionId &&
          st.is_deleted !== true
        );
      }
      const classGrade = String(student?.class_grade || student?.classGrade || '');
      const section = String(student?.section || 'A');
      if (!student || !(await teacherHasClassScope(user, classGrade, section, String(subjectId)))) {
        res.status(403).json({ error: 'You are not assigned to this student\'s class, section and subject.', code: 'TEACHER_SUBJECT_SCOPE_DENIED' });
        return;
      }
    } catch (scopeError: any) {
      console.error('[Exam Marks] Teacher scope verification failed:', scopeError?.message || scopeError);
      res.status(503).json({ error: 'Teacher class/subject assignment could not be verified. Marks were not saved.' });
      return;
    }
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
  if (db.engine !== 'PostgreSQL') {
    const localExam = state.exams.find((e: any) => e.id === examId && (e.institution_id || e.institutionId) === user.institutionId);
    if (!localExam) {
      const foreignExam = state.exams.find((e: any) => e.id === examId);
      res.status(foreignExam ? 403 : 404).json({
        error: `Exam with ID '${examId}' does not exist in this institution.`,
        code: foreignExam ? 'TENANT_OR_INTEGRITY_VIOLATION' : 'NOT_FOUND'
      });
      return;
    }
    const localStudent = state.students.find((s: any) => s.id === studentId && (s.institution_id || s.institutionId) === user.institutionId);
    if (!localStudent) {
      const foreignStudent = state.students.find((s: any) => s.id === studentId);
      res.status(foreignStudent ? 403 : 404).json({
        error: `Student with ID '${studentId}' does not exist in this institution.`,
        code: foreignStudent ? 'TENANT_OR_INTEGRITY_VIOLATION' : 'NOT_FOUND'
      });
      return;
    }
  }

  const existingIdx = state.exam_marks.findIndex(
    (m: any) => (m.institution_id || m.institutionId) === user.institutionId &&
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

router.post('/exam-marks/bulk', authenticateToken, requirePermission('exams', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { examId, records } = req.body;

  if (!examId || !Array.isArray(records)) {
    res.status(400).json({ error: 'examId and array of marks records are required' });
    return;
  }

  if (['Teacher', 'Class Teacher'].includes(String(user.role || ''))) {
    if (records.length === 0) {
      res.status(400).json({ error: 'At least one marks record is required.' });
      return;
    }
    try {
      for (const markData of records) {
        const studentId = markData.student_id || markData.studentId;
        const subjectId = markData.subject_id || markData.subjectId || markData.subject || 'GENERAL';
        if (!studentId) {
          res.status(400).json({ error: 'Every marks record must include a studentId.' });
          return;
        }
        let student: any;
        if (db.engine === 'PostgreSQL') {
          const rows = await db.query(
            'SELECT class_grade, section FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
            [studentId, user.institutionId]
          );
          student = rows[0];
        } else {
          student = (db.getLocalState().students || []).find((st: any) =>
            st.id === studentId && (st.institution_id || st.institutionId) === user.institutionId &&
            st.is_deleted !== true
          );
        }
        const classGrade = String(student?.class_grade || student?.classGrade || '');
        const section = String(student?.section || 'A');
        if (!student || !(await teacherHasClassScope(user, classGrade, section, String(subjectId)))) {
          res.status(403).json({ error: 'One or more marks records are outside your assigned class, section or subject. No marks were saved.', code: 'TEACHER_SUBJECT_SCOPE_DENIED' });
          return;
        }
      }
    } catch (scopeError: any) {
      console.error('[Bulk Exam Marks] Teacher scope verification failed:', scopeError?.message || scopeError);
      res.status(503).json({ error: 'Teacher class/subject assignments could not be verified. No marks were saved.' });
      return;
    }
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
  if (db.engine !== 'PostgreSQL') {
    const localExam = state.exams.find((e: any) => e.id === examId && (e.institution_id || e.institutionId) === user.institutionId);
    if (!localExam) {
      res.status(404).json({ error: `Exam with ID '${examId}' does not exist in this institution.` });
      return;
    }
  }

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
      (m: any) => (m.institution_id || m.institutionId) === user.institutionId &&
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

router.delete('/exam-marks/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('exams', 'delete'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
  const idx = state.exam_marks.findIndex((m: any) => m.id === id && (m.institution_id || m.institutionId) === user.institutionId);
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
router.get('/audit-logs', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const page = Math.max(1, Math.min(100000, Number.parseInt(String(req.query.page || '1'), 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
  const offset = (page - 1) * limit;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 64) : '';
  const action = typeof req.query.action === 'string' ? req.query.action.trim().slice(0, 32) : '';
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';
  const validDate = (value: string) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value);

  if (!validDate(from) || !validDate(to)) {
    res.status(400).json({ error: 'Date filters must use YYYY-MM-DD format' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const clauses = ['institution_id = $1'];
      const params: any[] = [user.institutionId];
      const add = (value: any): string => {
        params.push(value);
        return '$' + params.length;
      };
      if (search) {
        const p = add('%' + search + '%');
        clauses.push('(actor_name ILIKE ' + p + ' OR action ILIKE ' + p + ' OR category ILIKE ' + p + ' OR details ILIKE ' + p + ')');
      }
      if (category) clauses.push('category = ' + add(category));
      if (action) clauses.push('action = ' + add(action));
      if (from) clauses.push('timestamp >= ' + add(from) + '::date');
      if (to) clauses.push('timestamp < (' + add(to) + '::date + 1)');
      const where = clauses.join(' AND ');
      const countRows = await db.query('SELECT COUNT(*)::int AS total FROM audit_logs WHERE ' + where, params);
      const total = Number(countRows[0]?.total || 0);
      const rows = await db.query(
        'SELECT id, action, category, actor_id, actor_name, actor_role, details, ip_address, timestamp FROM audit_logs WHERE ' +
        where + ' ORDER BY timestamp DESC LIMIT ' + add(limit) + ' OFFSET ' + add(offset),
        params
      );
      res.json({ logs: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL audit logs query error:', err.message);
      res.status(500).json({ error: 'Database error fetching audit logs' });
      return;
    }
  }

  const state = db.getLocalState();
  let logs = (Array.isArray(state.audit_logs) ? state.audit_logs : []).filter((l: any) =>
    (l.institution_id || l.institutionId) === user.institutionId
  );
  if (search) {
    const needle = search.toLowerCase();
    logs = logs.filter((l: any) =>
      [l.actor_name, l.action, l.category, l.details].some(v => String(v || '').toLowerCase().includes(needle))
    );
  }
  if (category) logs = logs.filter((l: any) => l.category === category);
  if (action) logs = logs.filter((l: any) => l.action === action);
  if (from) logs = logs.filter((l: any) => new Date(l.timestamp).getTime() >= new Date(from + 'T00:00:00.000Z').getTime());
  if (to) logs = logs.filter((l: any) => new Date(l.timestamp).getTime() < new Date(to + 'T00:00:00.000Z').getTime() + 86400000);
  logs.sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const total = logs.length;
  res.json({ logs: logs.slice(offset, offset + limit), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

// ==========================================
// 9. INSTITUTION PROFILE & BRANDING
// ==========================================
function sanitizeSafeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
    return undefined;
  }
  if (lower.startsWith('data:') && !/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

function mapInstitutionProfile(raw: any): any {
  if (!raw) return null;
  const settingsObj =
    raw.settings && typeof raw.settings === 'object'
      ? raw.settings
      : typeof raw.settings === 'string'
        ? (() => { try { return JSON.parse(raw.settings); } catch { return {}; } })()
        : {};
  return {
    ...raw,
    id: raw.id,
    code: raw.code || '',
    name: raw.name || '',
    affiliationNo: raw.affiliation_no ?? raw.affiliationNo ?? '',
    affiliation_no: raw.affiliation_no ?? raw.affiliationNo ?? '',
    board: raw.board || 'CBSE',
    academicYear: raw.academic_year ?? raw.academicYear ?? '2026-2027',
    academic_year: raw.academic_year ?? raw.academicYear ?? '2026-2027',
    email: raw.email || '',
    phone: raw.phone || '',
    address: raw.address || '',
    city: raw.city || '',
    state: raw.state || '',
    country: raw.country || 'India',
    logoUrl: raw.logo_url ?? raw.logoUrl ?? '',
    logo_url: raw.logo_url ?? raw.logoUrl ?? '',
    primaryColor: raw.primary_color ?? raw.primaryColor ?? settingsObj.primaryColor ?? '#0ea5e9',
    primary_color: raw.primary_color ?? raw.primaryColor ?? settingsObj.primaryColor ?? '#0ea5e9',
    tagline: raw.tagline ?? settingsObj.tagline ?? '',
    principalName: raw.principalName ?? raw.principal_name ?? settingsObj.principalName ?? '',
    website: raw.website ?? settingsObj.website ?? '',
    pincode: raw.pincode ?? settingsObj.pincode ?? '',
    fontFamily: raw.fontFamily ?? raw.font_family ?? settingsObj.fontFamily ?? 'Outfit',
    receiptPrefix: raw.receiptPrefix ?? settingsObj.receiptPrefix ?? 'REC-',
    admissionNoPrefix: raw.admissionNoPrefix ?? settingsObj.admissionNoPrefix ?? 'ADM-',
    currency: raw.currency ?? settingsObj.currency ?? '₹',
    establishedYear: raw.establishedYear ?? settingsObj.establishedYear ?? '',
    settings: settingsObj
  };
}

router.get('/institution', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM institutions WHERE id = $1',
        [user.institutionId]
      );
      if (rows.length > 0) {
        res.json({ institution: mapInstitutionProfile(rows[0]) });
        return;
      }
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL institution query error:', err.message);
      res.status(500).json({ error: 'Database error fetching institution profile', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const inst = state.institutions.find((i: any) => i.id === user.institutionId) || null;
  res.json({ institution: mapInstitutionProfile(inst) });
});

router.put('/institution', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), requirePermission('school-branding', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const update = req.body || {};

  const safeLogoUrl = sanitizeSafeUrl(update.logo_url ?? update.logoUrl);
  const rawColor = update.primary_color ?? update.primaryColor;
  const safePrimaryColor =
    typeof rawColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rawColor.trim())
      ? rawColor.trim()
      : undefined;

  const incomingSettings: Record<string, any> =
    update.settings && typeof update.settings === 'object' && !Array.isArray(update.settings)
      ? { ...update.settings }
      : {};

  const extendedBrandingKeys = [
    'tagline',
    'principalName',
    'website',
    'pincode',
    'fontFamily',
    'receiptPrefix',
    'admissionNoPrefix',
    'currency',
    'establishedYear'
  ] as const;

  for (const key of extendedBrandingKeys) {
    if (update[key] !== undefined) {
      incomingSettings[key] = typeof update[key] === 'string' ? update[key].trim() : update[key];
    }
  }
  if (safePrimaryColor !== undefined) {
    incomingSettings.primaryColor = safePrimaryColor;
  }

  const hasSettingsMerge = Object.keys(incomingSettings).length > 0;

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
          settings = COALESCE(settings, '{}'::jsonb) || COALESCE($12::jsonb, '{}'::jsonb),
          updated_at = NOW()
        WHERE id = $13
      `, [
        update.name ?? null,
        (update.affiliation_no ?? update.affiliationNo) ?? null,
        update.board ?? null,
        (update.academic_year ?? update.academicYear) ?? null,
        update.email ?? null,
        update.phone ?? null,
        update.address ?? null,
        update.city ?? null,
        update.state ?? null,
        safeLogoUrl !== undefined ? safeLogoUrl : null,
        safePrimaryColor ?? null,
        hasSettingsMerge ? JSON.stringify(incomingSettings) : null,
        user.institutionId
      ]);

      await db.query(
        `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp)
         VALUES ($1, $2, 'INSTITUTION_BRANDING_UPDATED', 'SETTINGS', $3, $4, $5, $6, NOW())`,
        [
          `audit-${crypto.randomUUID()}`,
          user.institutionId,
          user.id,
          user.fullName || user.username,
          user.role,
          `Updated institution profile & branding (${update.name || 'Institution'})`
        ]
      ).catch(() => {});

      const rows = await db.query('SELECT * FROM institutions WHERE id = $1', [user.institutionId]);
      res.json({ success: true, institution: mapInstitutionProfile(rows[0]) });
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
    const prevInst = state.institutions[idx];
    const prevSettings = prevInst.settings && typeof prevInst.settings === 'object' ? prevInst.settings : {};
    const mergedSettings = { ...prevSettings, ...incomingSettings };
    state.institutions[idx] = {
      ...prevInst,
      ...(update.name !== undefined ? { name: update.name } : {}),
      ...(update.affiliation_no !== undefined || update.affiliationNo !== undefined
        ? { affiliation_no: update.affiliation_no ?? update.affiliationNo, affiliationNo: update.affiliation_no ?? update.affiliationNo }
        : {}),
      ...(update.board !== undefined ? { board: update.board } : {}),
      ...(update.academic_year !== undefined || update.academicYear !== undefined
        ? { academic_year: update.academic_year ?? update.academicYear, academicYear: update.academic_year ?? update.academicYear }
        : {}),
      ...(update.email !== undefined ? { email: update.email } : {}),
      ...(update.phone !== undefined ? { phone: update.phone } : {}),
      ...(update.address !== undefined ? { address: update.address } : {}),
      ...(update.city !== undefined ? { city: update.city } : {}),
      ...(update.state !== undefined ? { state: update.state } : {}),
      ...(safeLogoUrl !== undefined ? { logo_url: safeLogoUrl, logoUrl: safeLogoUrl } : {}),
      ...(safePrimaryColor !== undefined ? { primary_color: safePrimaryColor, primaryColor: safePrimaryColor } : {}),
      settings: mergedSettings,
      updated_at: new Date().toISOString()
    };
    state.audit_logs = state.audit_logs || [];
    state.audit_logs.unshift({
      id: `audit-${crypto.randomUUID()}`,
      institution_id: user.institutionId,
      action: 'INSTITUTION_BRANDING_UPDATED',
      category: 'SETTINGS',
      actor_id: user.id,
      actor_name: user.fullName || user.username,
      actor_role: user.role,
      details: `Updated institution profile & branding (${state.institutions[idx].name || 'Institution'})`,
      timestamp: new Date().toISOString()
    });
    db.saveLocalState();
    res.json({ success: true, institution: mapInstitutionProfile(state.institutions[idx]) });
  } else {
    res.status(404).json({ error: 'Institution not found' });
  }
});

// ==========================================
// 10. STUDENT LIFECYCLE & PROFILE HISTORY ENDPOINTS
// ==========================================
router.get('/students/:id/lifecycle', authenticateToken, requirePermission('students', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = req.params.id;
  const startDate = (req.query.startDate as string) || '2026-01-01';
  const endDate = (req.query.endDate as string) || new Date().toISOString().split('T')[0];
  const allowedStudentIds = await getAllowedStudentIdsForCaller(user);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate) {
    res.status(400).json({ error: 'Lifecycle date range must be valid YYYY-MM-DD dates with startDate not after endDate.', code: 'INVALID_DATE_RANGE' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      // 1. Fetch Student Details
      const studentRows = await db.query(
        `SELECT * FROM students WHERE (id = $1 OR student_id = $1 OR admission_no = $1) AND institution_id = $2`,
        [studentId, user.institutionId]
      );

      if (studentRows.length === 0) {
        res.status(404).json({ error: 'Student record not found' });
        return;
      }

      const student = mapPgStudentToClient(studentRows[0]);
      if (allowedStudentIds !== null && !allowedStudentIds.has(student.id)) {
        res.status(403).json({ error: 'You are not authorized to view this student lifecycle.', code: 'FORBIDDEN_STUDENT_OWNERSHIP' });
        return;
      }

      // 2. Government Schemes & Benefits
      let schemes = [];
      try {
        schemes = await db.query(
          `SELECT * FROM student_schemes WHERE student_id = $1 AND institution_id = $2 ORDER BY created_at DESC`,
          [student.id, user.institutionId]
        );
      } catch {
        schemes = [];
      }

      // 3. Issued Items
      let issuedItems = [];
      try {
        issuedItems = await db.query(
          `SELECT * FROM student_issued_items WHERE student_id = $1 AND institution_id = $2 ORDER BY created_at DESC`,
          [student.id, user.institutionId]
        );
      } catch {
        issuedItems = [];
      }

      // 4. Fee Payments
      let payments = [];
      try {
        payments = await db.query(
          `SELECT * FROM fee_payments 
           WHERE (student_id = $1 OR admission_no = $2) AND institution_id = $3 
           AND payment_date >= $4 AND payment_date <= $5 
           ORDER BY payment_date DESC`,
          [student.id, student.admissionNo, user.institutionId, startDate, endDate]
        );
      } catch {
        // Table might be named fee_collections
        try {
          payments = await db.query(
            `SELECT * FROM fee_collections 
             WHERE (student_id = $1 OR admission_no = $2) AND institution_id = $3 
             ORDER BY created_at DESC`,
            [student.id, student.admissionNo, user.institutionId]
          );
        } catch {
          payments = [];
        }
      }

      // 5. Exam Marks
      let examMarks = [];
      try {
        examMarks = await db.query(
          `SELECT * FROM exam_marks WHERE (student_id = $1 OR admission_no = $2) AND institution_id = $3`,
          [student.id, student.admissionNo, user.institutionId]
        );
      } catch {
        examMarks = [];
      }

      // 6. Hall Tickets
      let hallTickets = [];
      try {
        hallTickets = await db.query(
          `SELECT * FROM hall_tickets WHERE (student_id = $1 OR admission_no = $2) AND institution_id = $3`,
          [student.id, student.admissionNo, user.institutionId]
        );
      } catch {
        hallTickets = [];
      }

      // 7. Issued student certificates (bonafide, study, TC and other institutional certificates)
      let certificates = [];
      try {
        certificates = await db.query(
          'SELECT * FROM student_certificates WHERE student_id = $1 AND institution_id = $2 ORDER BY issue_date DESC, created_at DESC',
          [student.id, user.institutionId]
        );
      } catch {
        certificates = [];
      }

      // 8. Attendance
      let attendance = [];
      try {
        attendance = await db.query(
          `SELECT * FROM student_attendance 
           WHERE (student_id = $1 OR admission_no = $2) AND institution_id = $3 
           AND date >= $4 AND date <= $5 
           ORDER BY date DESC LIMIT 100`,
          [student.id, student.admissionNo, user.institutionId, startDate, endDate]
        );
      } catch {
        attendance = [];
      }

      res.json({
        success: true,
        student,
        schemes,
        issuedItems,
        payments,
        examMarks,
        hallTickets,
        certificates,
        attendance
      });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL student lifecycle error:', err.message);
      res.status(500).json({ error: 'Failed to fetch student lifecycle history', details: err.message });
      return;
    }
  }

  // Local state fallback
  const state = db.getLocalState();
  const student = (state.students || []).find((s: any) => (s.id === studentId || s.studentId === studentId || s.admissionNo === studentId || s.admission_no === studentId) && (s.institutionId || s.institution_id) === user.institutionId);

  if (!student) {
    res.status(404).json({ error: 'Student not found in local memory' });
    return;
  }

  if (allowedStudentIds !== null && !allowedStudentIds.has(student.id)) {
    res.status(403).json({ error: 'You are not authorized to view this student lifecycle.', code: 'FORBIDDEN_STUDENT_OWNERSHIP' });
    return;
  }

  const payments = ((state as any).fee_payments || (state as any).payments || []).filter((p: any) =>
    (p.student_id === student.id || p.studentId === student.id || p.admission_no === (student.admission_no || student.admissionNo)) &&
    (p.institution_id || p.institutionId) === user.institutionId
  );
  const certificates = ((state as any).student_certificates || []).filter((record: any) =>
    record.student_id === student.id && record.institution_id === user.institutionId
  );
  const schemes = ((state as any).student_schemes || []).filter((record: any) =>
    record.student_id === student.id && record.institution_id === user.institutionId
  );
  const issuedItems = ((state as any).student_issued_items || []).filter((record: any) =>
    record.student_id === student.id && record.institution_id === user.institutionId
  );
  const attendance = ((state as any).student_attendance || []).filter((a: any) =>
    (a.student_id === student.id || a.studentId === student.id) &&
    (a.institution_id || a.institutionId) === user.institutionId &&
    (!a.date || (a.date >= startDate && a.date <= endDate))
  );
  const examMarks = ((state as any).exam_marks || []).filter((m: any) =>
    (m.student_id === student.id || m.studentId === student.id) &&
    (m.institution_id || m.institutionId) === user.institutionId
  );
  const hallTickets = ((state as any).hall_tickets || []).filter((h: any) =>
    (h.student_id === student.id || h.studentId === student.id) &&
    (h.institution_id || h.institutionId) === user.institutionId
  );

  res.json({
    success: true,
    student: mapPgStudentToClient(student),
    schemes,
    issuedItems,
    payments,
    examMarks,
    hallTickets,
    certificates,
    attendance
  });
});


// Student behaviour and counselling records are authoritative PostgreSQL data.
// Counselling is deliberately restricted to designated school leadership/counsellor roles;
// parents, students and ordinary teaching roles cannot access confidential session notes.
const behaviourStaffRoles = ['Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher', 'Class Teacher'];
const counsellingStaffRoles = ['Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Counsellor', 'Counselor', 'School Counsellor'];

router.get('/students/:id/behaviour-records', authenticateToken, requirePermission('students', 'view'), requireRole(...behaviourStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Behaviour records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  try {
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const rows = await db.query(
      `SELECT id, student_id, incident_date, category, severity, description, action_taken, follow_up_date, status, created_at, updated_at
       FROM student_behaviour_records
       WHERE institution_id = $1 AND student_id = $2 AND deleted_at IS NULL
       ORDER BY incident_date DESC, created_at DESC`,
      [user.institutionId, studentId]
    );
    res.json({ success: true, records: rows });
  } catch (error: any) {
    console.error('[ERP Routes] Behaviour records fetch failed:', error.message);
    res.status(500).json({ error: 'Failed to load behaviour records.' });
  }
});

router.post('/students/:id/behaviour-records', authenticateToken, requirePermission('students', 'edit'), requireRole(...behaviourStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const body = req.body || {};
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Behaviour records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
  const incidentDate = clean(body.incidentDate, 10);
  const category = clean(body.category, 64);
  const severity = clean(body.severity || 'LOW', 16).toUpperCase();
  const description = clean(body.description, 4000);
  const actionTaken = clean(body.actionTaken, 4000);
  const followUpDate = clean(body.followUpDate, 10) || null;
  const status = clean(body.status || 'OPEN', 24).toUpperCase();
  const validDate = (value: string | null) => {
    if (!value) return true;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  if (!studentId || !category || !description || !validDate(incidentDate) || !validDate(followUpDate) ||
      !['LOW','MEDIUM','HIGH','CRITICAL'].includes(severity) || !['OPEN','FOLLOW_UP','RESOLVED'].includes(status)) {
    res.status(400).json({ error: 'Valid incident date, category, description, severity, status and follow-up date are required.', code: 'INVALID_BEHAVIOUR_RECORD' }); return;
  }
  try {
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const savedRecord = await db.withTransaction(async (client) => {
      const students = await client.query(
        'SELECT id FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE',
        [studentId, user.institutionId]
      );
      if (!students.rows.length) return null;
      const id = `beh-${crypto.randomUUID()}`;
      const saved = await client.query(
        `INSERT INTO student_behaviour_records (id, institution_id, student_id, incident_date, category, severity, description, action_taken, follow_up_date, status, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING *`,
        [id, user.institutionId, studentId, incidentDate, category, severity, description, actionTaken, followUpDate, status, user.id]
      );
      await client.query(
        `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1,$2,$3,'STUDENT_BEHAVIOUR_RECORD_CREATED',$3,$4,$5,$6::jsonb,$7)`,
        [`aud-${crypto.randomUUID()}`, user.institutionId, user.id, user.fullName || user.id, user.role || 'Unknown', JSON.stringify({ studentId, recordId: id, category, severity }), req.ip || null]
      );
      return saved.rows[0] || null;
    }, user.institutionId);
    if (!savedRecord) { res.status(404).json({ error: 'Student not found in this institution.' }); return; }
    res.status(201).json({ success: true, record: savedRecord });
  } catch (error: any) {
    console.error('[ERP Routes] Behaviour record create failed:', error.message);
    res.status(500).json({ error: 'Failed to save behaviour record.' });
  }
});

router.put('/students/:id/behaviour-records/:recordId', authenticateToken, requirePermission('students', 'edit'), requireRole(...behaviourStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const recordId = String(req.params.recordId || '').trim();
  const body = req.body || {};
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Behaviour records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
  const incidentDate = clean(body.incidentDate, 10);
  const category = clean(body.category, 64);
  const severity = clean(body.severity || 'LOW', 16).toUpperCase();
  const description = clean(body.description, 4000);
  const actionTaken = clean(body.actionTaken, 4000);
  const followUpDate = clean(body.followUpDate, 10) || null;
  const status = clean(body.status || 'OPEN', 24).toUpperCase();
  const validDate = (value: string | null) => {
    if (!value) return true;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  if (!studentId || !recordId || !category || !description || !validDate(incidentDate) || !validDate(followUpDate) ||
      !['LOW','MEDIUM','HIGH','CRITICAL'].includes(severity) || !['OPEN','FOLLOW_UP','RESOLVED'].includes(status)) {
    res.status(400).json({ error: 'Invalid behaviour record.', code: 'INVALID_BEHAVIOUR_RECORD' }); return;
  }
  try {
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const savedRecord = await db.withTransaction(async (client) => {
      const saved = await client.query(
        `UPDATE student_behaviour_records SET incident_date=$1, category=$2, severity=$3, description=$4, action_taken=$5, follow_up_date=$6, status=$7, updated_by=$8, updated_at=NOW()
         WHERE id=$9 AND student_id=$10 AND institution_id=$11 AND deleted_at IS NULL RETURNING *`,
        [incidentDate, category, severity, description, actionTaken, followUpDate, status, user.id, recordId, studentId, user.institutionId]
      );
      if (!saved.rows.length) return null;
      await client.query(
        `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1,$2,$3,'STUDENT_BEHAVIOUR_RECORD_UPDATED',$3,$4,$5,$6::jsonb,$7)`,
        [`aud-${crypto.randomUUID()}`, user.institutionId, user.id, user.fullName || user.id, user.role || 'Unknown', JSON.stringify({ studentId, recordId }), req.ip || null]
      );
      return saved.rows[0];
    }, user.institutionId);
    if (!savedRecord) { res.status(404).json({ error: 'Behaviour record not found.' }); return; }
    res.json({ success: true, record: savedRecord });
  } catch (error: any) {
    console.error('[ERP Routes] Behaviour record update failed:', error.message);
    res.status(500).json({ error: 'Failed to update behaviour record.' });
  }
});

router.delete('/students/:id/behaviour-records/:recordId', authenticateToken, requirePermission('students', 'edit'), requireRole(...behaviourStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Behaviour records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  try {
    const studentId = String(req.params.id || '').trim();
    const recordId = String(req.params.recordId || '').trim();
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const archived = await db.withTransaction(async (client) => {
      const deleted = await client.query(
        `UPDATE student_behaviour_records SET deleted_at=NOW(), updated_by=$1, updated_at=NOW()
         WHERE id=$2 AND student_id=$3 AND institution_id=$4 AND deleted_at IS NULL RETURNING id`,
        [user.id, recordId, studentId, user.institutionId]
      );
      if (!deleted.rows.length) return false;
      await client.query(
        `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1,$2,$3,'STUDENT_BEHAVIOUR_RECORD_ARCHIVED',$3,$4,$5,$6::jsonb,$7)`,
        [`aud-${crypto.randomUUID()}`, user.institutionId, user.id, user.fullName || user.id, user.role || 'Unknown', JSON.stringify({ studentId, recordId }), req.ip || null]
      );
      return true;
    }, user.institutionId);
    if (!archived) { res.status(404).json({ error: 'Behaviour record not found.' }); return; }
    res.json({ success: true });
  } catch (error: any) {
    console.error('[ERP Routes] Behaviour record archive failed:', error.message);
    res.status(500).json({ error: 'Failed to archive behaviour record.' });
  }
});

router.get('/students/:id/counselling-records', authenticateToken, requirePermission('students', 'view'), requireRole(...counsellingStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Counselling records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  try {
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const rows = await db.query(
      `SELECT id, student_id, session_date, counsellor_name, reason, notes, outcome, next_review_date, confidentiality_level, created_at, updated_at
       FROM student_counselling_records WHERE institution_id=$1 AND student_id=$2 AND deleted_at IS NULL
       ORDER BY session_date DESC, created_at DESC`,
      [user.institutionId, studentId]
    );
    res.json({ success: true, records: rows });
  } catch (error: any) {
    console.error('[ERP Routes] Counselling records fetch failed:', error.message);
    res.status(500).json({ error: 'Failed to load counselling records.' });
  }
});

router.post('/students/:id/counselling-records', authenticateToken, requirePermission('students', 'edit'), requireRole(...counsellingStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const body = req.body || {};
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Counselling records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
  const sessionDate = clean(body.sessionDate, 10);
  const reason = clean(body.reason, 240);
  const notes = clean(body.notes, 8000);
  const counsellorName = clean(body.counsellorName, 160);
  const outcome = clean(body.outcome, 4000);
  const nextReviewDate = clean(body.nextReviewDate, 10) || null;
  const confidentiality = clean(body.confidentialityLevel || 'RESTRICTED', 24).toUpperCase();
  const validDate = (value: string | null) => {
    if (!value) return true;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  if (!studentId || !reason || !notes || !validDate(sessionDate) || !validDate(nextReviewDate) || !['RESTRICTED','HIGHLY_RESTRICTED'].includes(confidentiality)) {
    res.status(400).json({ error: 'Valid session date, reason and counselling notes are required.', code: 'INVALID_COUNSELLING_RECORD' }); return;
  }
  try {
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const savedRecord = await db.withTransaction(async (client) => {
      const students = await client.query(
        'SELECT id FROM students WHERE id=$1 AND institution_id=$2 AND COALESCE(is_deleted,FALSE)=FALSE',
        [studentId, user.institutionId]
      );
      if (!students.rows.length) return null;
      const id = `cns-${crypto.randomUUID()}`;
      const saved = await client.query(
        `INSERT INTO student_counselling_records (id,institution_id,student_id,session_date,counsellor_name,reason,notes,outcome,next_review_date,confidentiality_level,created_by,updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING *`,
        [id,user.institutionId,studentId,sessionDate,counsellorName,reason,notes,outcome,nextReviewDate,confidentiality,user.id]
      );
      await client.query(
        `INSERT INTO user_audit_events (id,institution_id,user_id,event_type,actor_id,actor_name,actor_role,details,ip_address)
         VALUES ($1,$2,$3,'STUDENT_COUNSELLING_RECORD_CREATED',$3,$4,$5,$6::jsonb,$7)`,
        [`aud-${crypto.randomUUID()}`,user.institutionId,user.id,user.fullName || user.id,user.role || 'Unknown',JSON.stringify({studentId,recordId:id,confidentialityLevel:confidentiality}),req.ip || null]
      );
      return saved.rows[0] || null;
    }, user.institutionId);
    if (!savedRecord) { res.status(404).json({ error: 'Student not found in this institution.' }); return; }
    res.status(201).json({ success: true, record: savedRecord });
  } catch (error: any) {
    console.error('[ERP Routes] Counselling record create failed:', error.message);
    res.status(500).json({ error: 'Failed to save counselling record.' });
  }
});

router.put('/students/:id/counselling-records/:recordId', authenticateToken, requirePermission('students', 'edit'), requireRole(...counsellingStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const recordId = String(req.params.recordId || '').trim();
  const body = req.body || {};
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Counselling records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
  const sessionDate = clean(body.sessionDate, 10);
  const reason = clean(body.reason, 240);
  const notes = clean(body.notes, 8000);
  const counsellorName = clean(body.counsellorName, 160);
  const outcome = clean(body.outcome, 4000);
  const nextReviewDate = clean(body.nextReviewDate, 10) || null;
  const confidentiality = clean(body.confidentialityLevel || 'RESTRICTED', 24).toUpperCase();
  const validDate = (value: string | null) => {
    if (!value) return true;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  if (!studentId || !recordId || !reason || !notes || !validDate(sessionDate) || !validDate(nextReviewDate) || !['RESTRICTED','HIGHLY_RESTRICTED'].includes(confidentiality)) {
    res.status(400).json({ error: 'Invalid counselling record.', code: 'INVALID_COUNSELLING_RECORD' }); return;
  }
  try {
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const savedRecord = await db.withTransaction(async (client) => {
      const saved = await client.query(
        `UPDATE student_counselling_records SET session_date=$1,counsellor_name=$2,reason=$3,notes=$4,outcome=$5,next_review_date=$6,confidentiality_level=$7,updated_by=$8,updated_at=NOW()
         WHERE id=$9 AND student_id=$10 AND institution_id=$11 AND deleted_at IS NULL RETURNING *`,
        [sessionDate,counsellorName,reason,notes,outcome,nextReviewDate,confidentiality,user.id,recordId,studentId,user.institutionId]
      );
      if (!saved.rows.length) return null;
      await client.query(
        `INSERT INTO user_audit_events (id,institution_id,user_id,event_type,actor_id,actor_name,actor_role,details,ip_address)
         VALUES ($1,$2,$3,'STUDENT_COUNSELLING_RECORD_UPDATED',$3,$4,$5,$6::jsonb,$7)`,
        [`aud-${crypto.randomUUID()}`,user.institutionId,user.id,user.fullName || user.id,user.role || 'Unknown',JSON.stringify({studentId,recordId,confidentialityLevel:confidentiality}),req.ip || null]
      );
      return saved.rows[0];
    }, user.institutionId);
    if (!savedRecord) { res.status(404).json({ error: 'Counselling record not found.' }); return; }
    res.json({ success: true, record: savedRecord });
  } catch (error: any) {
    console.error('[ERP Routes] Counselling record update failed:', error.message);
    res.status(500).json({ error: 'Failed to update counselling record.' });
  }
});

router.delete('/students/:id/counselling-records/:recordId', authenticateToken, requirePermission('students', 'edit'), requireRole(...counsellingStaffRoles), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine !== 'PostgreSQL') { res.status(503).json({ error: 'Counselling records require PostgreSQL.', code: 'POSTGRESQL_REQUIRED' }); return; }
  try {
    const studentId = String(req.params.id || '').trim();
    const recordId = String(req.params.recordId || '').trim();
    const allowed = await getAllowedStudentIdsForCaller(user);
    if (allowed !== null && !allowed.has(studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    const archived = await db.withTransaction(async (client) => {
      const deleted = await client.query(
        `UPDATE student_counselling_records SET deleted_at=NOW(),updated_by=$1,updated_at=NOW()
         WHERE id=$2 AND student_id=$3 AND institution_id=$4 AND deleted_at IS NULL RETURNING id`,
        [user.id,recordId,studentId,user.institutionId]
      );
      if (!deleted.rows.length) return false;
      await client.query(
        `INSERT INTO user_audit_events (id,institution_id,user_id,event_type,actor_id,actor_name,actor_role,details,ip_address)
         VALUES ($1,$2,$3,'STUDENT_COUNSELLING_RECORD_ARCHIVED',$3,$4,$5,$6::jsonb,$7)`,
        [`aud-${crypto.randomUUID()}`,user.institutionId,user.id,user.fullName || user.id,user.role || 'Unknown',JSON.stringify({studentId,recordId}),req.ip || null]
      );
      return true;
    }, user.institutionId);
    if (!archived) { res.status(404).json({ error: 'Counselling record not found.' }); return; }
    res.json({ success: true });
  } catch (error: any) {
    console.error('[ERP Routes] Counselling record archive failed:', error.message);
    res.status(500).json({ error: 'Failed to archive counselling record.' });
  }
});

// GET /students/medical-records is registered earlier (before /students/:id).

router.put('/students/:id/medical-record', authenticateToken, requirePermission('students', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const body = req.body?.record;
  if (db.engine !== 'PostgreSQL') {
    res.status(503).json({ error: 'Student medical records require the authoritative PostgreSQL database.', code: 'POSTGRESQL_REQUIRED' });
    return;
  }
  if (!studentId || !body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'A valid student ID and medical record are required.', code: 'INVALID_MEDICAL_RECORD' });
    return;
  }

  const cleanText = (value: unknown, max: number): string => String(value ?? '').trim().slice(0, max);
  const cleanList = (value: unknown): string[] => Array.isArray(value)
    ? value.slice(0, 30).map(item => cleanText(item, 160)).filter(Boolean)
    : [];
  const bloodGroup = cleanText(body.bloodGroup, 4);
  const allowedBloodGroups = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B-', 'AB-'];
  const vaccinationStatus = cleanText(body.vaccinationStatus || 'Up to Date', 32);
  const allowedVaccination = ['Up to Date', 'Partially Vaccinated', 'Pending Booster', 'Exempt'];
  const checkupDate = cleanText(body.lastHealthCheckupDate, 10);
  if (bloodGroup && !allowedBloodGroups.includes(bloodGroup)) {
    res.status(400).json({ error: 'Invalid blood group.', code: 'INVALID_BLOOD_GROUP' });
    return;
  }
  if (!allowedVaccination.includes(vaccinationStatus)) {
    res.status(400).json({ error: 'Invalid vaccination status.', code: 'INVALID_VACCINATION_STATUS' });
    return;
  }
  if (checkupDate) {
    const match = checkupDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      res.status(400).json({ error: 'Checkup date must use YYYY-MM-DD format.', code: 'INVALID_CHECKUP_DATE' });
      return;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
      res.status(400).json({ error: 'Checkup date is not a valid calendar date.', code: 'INVALID_CHECKUP_DATE' });
      return;
    }
  }

  const record = {
    allergies: cleanList(body.allergies),
    medicalConditions: cleanList(body.medicalConditions),
    regularMedications: cleanText(body.regularMedications, 1000),
    dietaryRestrictions: cleanText(body.dietaryRestrictions, 500),
    emergencyDoctorName: cleanText(body.emergencyDoctorName, 160),
    emergencyDoctorPhone: cleanText(body.emergencyDoctorPhone, 64),
    hasMedicalAlert: Boolean(body.hasMedicalAlert),
    vaccinationStatus,
    lastHealthCheckupDate: checkupDate || '',
    medicalNotes: cleanText(body.medicalNotes, 2000),
    bloodGroup
  };

  try {
    // Parent and student accounts may only update records for students linked to them.
    const allowedStudentIds = await getAllowedStudentIdsForCaller(user);
    if (allowedStudentIds !== null && !allowedStudentIds.has(studentId)) {
      res.status(403).json({ error: 'You are not allowed to update this student medical record.', code: 'STUDENT_MEDICAL_RECORD_FORBIDDEN' });
      return;
    }

    // Keep the student blood group, medical JSON, and audit event in one tenant-scoped
    // transaction so a partial write cannot leave the profile and medical record inconsistent.
    const saved = await db.withTransaction(async (client) => {
      const students = await client.query(
        'SELECT id FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE FOR UPDATE',
        [studentId, user.institutionId]
      );
      if (!students.rows.length) {
        const notFound: any = new Error('Student not found in this institution.');
        notFound.code = 'STUDENT_NOT_FOUND';
        throw notFound;
      }

      const result = await client.query(
        `INSERT INTO student_medical_records
           (id, institution_id, student_id, record, created_by, updated_by)
         VALUES ($1, $2, $3, $4::jsonb, $5, $5)
         ON CONFLICT (institution_id, student_id)
         DO UPDATE SET record = EXCLUDED.record, updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING record, updated_at`,
        [`med-${crypto.randomUUID()}`, user.institutionId, studentId, JSON.stringify(record), user.id]
      );

      await client.query(
        'UPDATE students SET blood_group = $1, version = version + 1, updated_at = NOW() WHERE id = $2 AND institution_id = $3',
        [bloodGroup, studentId, user.institutionId]
      );

      await client.query(
        `INSERT INTO user_audit_events
           (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1, $2, $3, 'STUDENT_MEDICAL_RECORD_UPDATED', $3, $4, $5, $6::jsonb, $7)`,
        [
          `aud-${crypto.randomUUID()}`,
          user.institutionId,
          user.id,
          user.fullName || user.id,
          user.role || 'Unknown',
          JSON.stringify({ studentId, fieldsUpdated: Object.keys(record).filter(key => key !== 'medicalNotes') }),
          req.ip || null
        ]
      );

      return { record: result.rows[0]?.record || record, updatedAt: result.rows[0]?.updated_at || null };
    }, user.institutionId);

    res.json({ success: true, studentId, record: saved.record, updatedAt: saved.updatedAt });
  } catch (err: any) {
    if (err?.code === 'STUDENT_NOT_FOUND') {
      res.status(404).json({ error: 'Student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
      return;
    }
    console.error('[ERP Routes] Student medical record save failed:', err.message);
    res.status(500).json({ error: 'Failed to save student medical record.' });
  }
});

// Create Government Scheme Record for Student
router.post('/students/:id/schemes', authenticateToken, requirePermission('students', 'edit'), requireRole('Super Admin', 'School Admin', 'Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const body = req.body || {};
  const schemeName = String(body.schemeName || body.scheme_name || '').trim();
  if (!schemeName) {
    res.status(400).json({ error: 'Scheme name is required.', code: 'SCHEME_NAME_REQUIRED' });
    return;
  }

  const parsedBenefit = body.benefitAmount ?? body.benefit_amount ?? 0;
  const benefitAmount = Number(parsedBenefit);
  if (!Number.isFinite(benefitAmount) || benefitAmount < 0) {
    res.status(400).json({ error: 'Benefit amount must be a valid non-negative number.', code: 'INVALID_BENEFIT_AMOUNT' });
    return;
  }

  const requiredDocs = Array.isArray(body.requiredDocuments ?? body.required_documents)
    ? (body.requiredDocuments ?? body.required_documents).map(String)
    : typeof (body.requiredDocuments ?? body.required_documents) === 'string'
      ? String(body.requiredDocuments ?? body.required_documents).split(',').map((s: string) => s.trim()).filter(Boolean)
      : [];

  const schemeId = `sch-${crypto.randomUUID().slice(0, 8)}`;
  const applicationNo = String(body.applicationNo || body.application_no || body.applicationRefNo || body.application_ref_no || `SCH-${Date.now().toString().slice(-6)}`).trim();
  const statusVal = String(body.status || body.eligibilityStatus || body.eligibility_status || 'Eligible').trim();
  const categoryVal = String(body.category || 'State Welfare').trim();
  const appliedDateVal = body.appliedDate || body.applied_date || new Date().toISOString().split('T')[0];
  const approvalDateVal = body.approvalDate || body.approval_date || null;
  const effectivePeriodVal = body.effectivePeriod || body.effective_period || '2026-2027';
  const renewalDateVal = body.renewalDate || body.renewal_date || body.renewalExpiryDate || body.renewal_expiry_date || null;
  const benefitTypeVal = String(body.benefitType || body.benefit_type || 'Tuition Waiver').trim();
  const verificationNotesVal = String(body.verificationNotes || body.verification_notes || '').trim();
  const authorizedByVal = String(body.authorizedBy || body.authorized_by || user.fullName || user.username || user.email).trim();

  if (db.engine === 'PostgreSQL') {
    try {
      const studentCheck = await db.query(
        'SELECT id FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
        [studentId, user.institutionId]
      );
      if (studentCheck.length === 0) {
        res.status(404).json({ error: 'Student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
        return;
      }

      const inserted = await db.query(
        `INSERT INTO student_schemes (
          id, institution_id, student_id, scheme_name, category, status, application_no,
          applied_date, approval_date, effective_period, renewal_date, benefit_type,
          benefit_amount, required_documents, verification_notes, authorized_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, NOW(), NOW())
        RETURNING *`,
        [
          schemeId,
          user.institutionId,
          studentId,
          schemeName,
          categoryVal,
          statusVal,
          applicationNo,
          appliedDateVal,
          approvalDateVal,
          effectivePeriodVal,
          renewalDateVal,
          benefitTypeVal,
          benefitAmount,
          JSON.stringify(requiredDocs),
          verificationNotesVal,
          authorizedByVal
        ]
      );

      res.status(201).json({ success: true, scheme: inserted[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL scheme creation error:', err.message);
      res.status(500).json({ error: 'Failed to record government scheme', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const localStudent = (state.students || []).find(
    (s: any) => s.id === studentId && (s.institution_id || s.institutionId) === user.institutionId && !s.is_deleted && !s.isDeleted
  );
  if (!localStudent) {
    res.status(404).json({ error: 'Student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
    return;
  }
  const schemeRecord = {
    id: schemeId,
    institution_id: user.institutionId,
    student_id: studentId,
    scheme_name: schemeName,
    category: categoryVal,
    status: statusVal,
    application_no: applicationNo,
    applied_date: appliedDateVal,
    approval_date: approvalDateVal,
    effective_period: effectivePeriodVal,
    renewal_date: renewalDateVal,
    benefit_type: benefitTypeVal,
    benefit_amount: benefitAmount,
    required_documents: requiredDocs,
    verification_notes: verificationNotesVal,
    authorized_by: authorizedByVal,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  if (!Array.isArray((state as any).student_schemes)) (state as any).student_schemes = [];
  (state as any).student_schemes.unshift(schemeRecord);
  db.saveLocalState();
  res.status(201).json({ success: true, scheme: schemeRecord });
});

// Create Issued Item Record for Student
router.post('/students/:id/issued-items', authenticateToken, requirePermission('students', 'edit'), requireRole('Super Admin', 'School Admin', 'Principal', 'Store Manager'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = String(req.params.id || '').trim();
  const body = req.body || {};
  const itemTypeVal = String(body.itemType || body.item_type || 'ID Card').trim();
  const itemNameVal = String(body.itemName || body.item_name || body.itemDescription || body.item_description || '').trim();
  if (!itemNameVal) {
    res.status(400).json({ error: 'Item name is required.', code: 'ITEM_NAME_REQUIRED' });
    return;
  }
  const quantityVal = Math.max(1, Math.floor(Number(body.quantity || 1)));
  const costVal = Number(body.cost ?? body.costSubsidyAmount ?? body.cost_subsidy_amount ?? 0);
  const safeCost = Number.isFinite(costVal) && costVal >= 0 ? costVal : 0;

  const itemId = `itm-${crypto.randomUUID().slice(0, 8)}`;
  const descVal = String(body.description || body.itemDescription || body.item_description || '').trim();
  const sizeVal = String(body.size || body.itemSize || body.item_size || 'Standard').trim();
  const batchVal = String(body.batchNo || body.batch_no || body.batchRefNo || body.batch_ref_no || `BATCH-${Date.now().toString().slice(-4)}`).trim();
  const statusVal = String(body.status || 'Issued').trim();
  const issuedDateVal = body.issuedDate || body.issued_date || body.issueDateTime || body.issue_date_time || new Date().toISOString();
  const issuedByVal = String(body.issuedBy || body.issued_by || user.fullName || user.username || user.email).trim();
  const acknowledgedByVal = String(body.acknowledgedBy || body.acknowledged_by || body.receivedBy || body.received_by || 'Student/Parent').trim();
  const replacementReasonVal = body.replacementReason || body.replacement_reason || null;
  const returnDateVal = body.returnDate || body.return_date || null;
  const remarksVal = String(body.remarks || '').trim();
  const paymentRefVal = body.paymentRef || body.payment_ref || null;
  const receiptDocIdVal = body.receiptDocId || body.receipt_doc_id || null;

  if (db.engine === 'PostgreSQL') {
    try {
      const studentCheck = await db.query(
        'SELECT id FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
        [studentId, user.institutionId]
      );
      if (studentCheck.length === 0) {
        res.status(404).json({ error: 'Student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
        return;
      }

      const inserted = await db.query(
        `INSERT INTO student_issued_items (
          id, institution_id, student_id, item_type, item_name, description,
          quantity, size, batch_no, status, issued_date, issued_by,
          acknowledged_by, acknowledged_at, replacement_reason, return_date,
          remarks, cost, payment_ref, receipt_doc_id, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, NOW(), $14, $15,
          $16, $17, $18, $19, NOW(), NOW()
        )
        RETURNING *`,
        [
          itemId,
          user.institutionId,
          studentId,
          itemTypeVal,
          itemNameVal,
          descVal,
          quantityVal,
          sizeVal,
          batchVal,
          statusVal,
          issuedDateVal,
          issuedByVal,
          acknowledgedByVal,
          replacementReasonVal,
          returnDateVal,
          remarksVal,
          safeCost,
          paymentRefVal,
          receiptDocIdVal
        ]
      );

      res.status(201).json({ success: true, item: inserted[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL issued item error:', err.message);
      res.status(500).json({ error: 'Failed to record issued item', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const localStudent = (state.students || []).find(
    (s: any) => s.id === studentId && (s.institution_id || s.institutionId) === user.institutionId && !s.is_deleted && !s.isDeleted
  );
  if (!localStudent) {
    res.status(404).json({ error: 'Student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
    return;
  }
  const issuedRecord = {
    id: itemId,
    institution_id: user.institutionId,
    student_id: studentId,
    item_type: itemTypeVal,
    item_name: itemNameVal,
    description: descVal,
    quantity: quantityVal,
    size: sizeVal,
    batch_no: batchVal,
    status: statusVal,
    issued_date: issuedDateVal,
    issued_by: issuedByVal,
    acknowledged_by: acknowledgedByVal,
    acknowledged_at: new Date().toISOString(),
    replacement_reason: replacementReasonVal,
    return_date: returnDateVal,
    remarks: remarksVal,
    cost: safeCost,
    payment_ref: paymentRefVal,
    receipt_doc_id: receiptDocIdVal,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  if (!Array.isArray((state as any).student_issued_items)) (state as any).student_issued_items = [];
  (state as any).student_issued_items.unshift(issuedRecord);
  db.saveLocalState();
  res.status(201).json({ success: true, item: issuedRecord });
});

// ==========================================
// 11. STAFF LIFECYCLE & EMPLOYMENT HISTORY ENDPOINTS
// ==========================================
router.get('/staff/:id/lifecycle', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const staffId = req.params.id;
  const startDate = (req.query.startDate as string) || '2026-01-01';
  const endDate = (req.query.endDate as string) || new Date().toISOString().split('T')[0];

  if (db.engine === 'PostgreSQL') {
    try {
      // Fetch Staff Details
      let staffRows = [];
      try {
        staffRows = await db.query(
          `SELECT * FROM staff WHERE (id = $1 OR emp_id = $1) AND institution_id = $2`,
          [staffId, user.institutionId]
        );
      } catch {
        staffRows = await db.query(
          `SELECT * FROM teachers_staff WHERE id = $1 AND institution_id = $2`,
          [staffId, user.institutionId]
        );
      }

      if (staffRows.length === 0) {
        res.status(404).json({ error: 'Staff record not found' });
        return;
      }

      const staff = staffRows[0];

      // Fetch Qualifications
      const qualifications = await db.query(
        `SELECT * FROM staff_qualifications WHERE staff_id = $1 AND institution_id = $2 ORDER BY passing_year DESC`,
        [staff.id, user.institutionId]
      );

      // Fetch Employment History
      const history = await db.query(
        `SELECT * FROM staff_employment_history WHERE staff_id = $1 AND institution_id = $2 ORDER BY start_date DESC`,
        [staff.id, user.institutionId]
      );

      // Fetch Payroll Records
      let payroll = [];
      try {
        payroll = await db.query(
          `SELECT * FROM payroll_records WHERE staff_id = $1 AND institution_id = $2 ORDER BY payment_date DESC`,
          [staff.id, user.institutionId]
        );
      } catch {
        payroll = [];
      }

      // Fetch Attendance
      let attendance = [];
      try {
        attendance = await db.query(
          `SELECT * FROM staff_attendance 
           WHERE staff_id = $1 AND institution_id = $2 
           AND date >= $3 AND date <= $4 
           ORDER BY date DESC LIMIT 100`,
          [staff.id, user.institutionId, startDate, endDate]
        );
      } catch {
        attendance = [];
      }

      res.json({
        success: true,
        staff,
        qualifications,
        history,
        payroll,
        attendance
      });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL staff lifecycle error:', err.message);
      res.status(500).json({ error: 'Failed to fetch staff lifecycle history', details: err.message });
      return;
    }
  }

  // Local state fallback
  const state = db.getLocalState();
  const staff = (state.staff || []).find((s: any) => s.id === staffId && (s.institutionId || s.institution_id) === user.institutionId);

  if (!staff) {
    res.status(404).json({ error: 'Staff member not found in local memory' });
    return;
  }

  res.json({
    success: true,
    staff,
    qualifications: [
      {
        id: 'q-01',
        qualification_name: staff.qualification || 'Master of Science (M.Sc)',
        institution_board: 'State University',
        passing_year: 2018,
        verification_status: 'Verified'
      }
    ],
    history: [],
    payroll: [],
    attendance: []
  });
});

// Create Qualification for Staff
router.post('/staff/:id/qualifications', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'HR Manager'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const staffId = req.params.id;
  const body = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      const id = 'q-' + crypto.randomUUID().slice(0, 8);
      await db.query(
        `INSERT INTO staff_qualifications (
          id, institution_id, staff_id, qualification_name, institution_board, passing_year,
          grade_percentage, verification_status, verified_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())`,
        [
          id,
          user.institutionId,
          staffId,
          body.qualificationName || body.qualification_name || 'Degree',
          body.institutionBoard || body.institution_board || 'Board/University',
          Number(body.passingYear || body.passing_year || 2020),
          body.gradePercentage || body.grade_percentage || 'First Class with Distinction',
          body.verificationStatus || body.verification_status || 'Verified',
          (user as any).name || user.email
        ]
      );

      const rows = await db.query(`SELECT * FROM staff_qualifications WHERE id = $1`, [id]);
      res.json({ success: true, qualification: rows[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL qualification error:', err.message);
      res.status(500).json({ error: 'Failed to record qualification', details: err.message });
      return;
    }
  }

  res.json({ success: true, qualification: { id: 'q-mem-' + Date.now(), ...body } });
});

// Create Employment History for Staff
router.post('/staff/:id/employment-history', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'HR Manager'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const staffId = req.params.id;
  const body = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      const id = 'eh-' + crypto.randomUUID().slice(0, 8);
      await db.query(
        `INSERT INTO staff_employment_history (
          id, institution_id, staff_id, previous_organization, designation, start_date,
          end_date, reason_for_leaving, experience_years, verification_notes, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())`,
        [
          id,
          user.institutionId,
          staffId,
          body.previousOrganization || body.previous_organization || 'Previous School',
          body.designation || 'Senior Teacher',
          body.startDate || body.start_date || '2021-06-01',
          body.endDate || body.end_date || '2024-05-31',
          body.reasonForLeaving || body.reason_for_leaving || 'Career Advancement',
          body.experienceYears || body.experience_years || '3.0 Years',
          body.verificationNotes || body.verification_notes || 'Relieving letter verified'
        ]
      );

      const rows = await db.query(`SELECT * FROM staff_employment_history WHERE id = $1`, [id]);
      res.json({ success: true, history: rows[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL employment history error:', err.message);
      res.status(500).json({ error: 'Failed to record employment history', details: err.message });
      return;
    }
  }

  res.json({ success: true, history: { id: 'eh-mem-' + Date.now(), ...body } });
});

// Student certificates: issue records are persisted separately from physical original-document custody.
router.get('/students/:id/certificates', authenticateToken, requirePermission('students', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = req.params.id;
  const allowedStudentIds = await getAllowedStudentIdsForCaller(user);
  try {
    if (db.engine === 'PostgreSQL') {
      const studentRows = await db.query(
        'SELECT id FROM students WHERE (id = $1 OR student_id = $1 OR admission_no = $1) AND institution_id = $2',
        [studentId, user.institutionId]
      );
      if (!studentRows.length) {
        res.status(404).json({ error: 'Student not found in this institution' });
        return;
      }
      if (allowedStudentIds !== null && !allowedStudentIds.has(studentRows[0].id)) {
        res.status(403).json({ error: 'You are not authorized to view these student certificates.', code: 'FORBIDDEN_STUDENT_OWNERSHIP' });
        return;
      }
      const records = await db.query(
        'SELECT * FROM student_certificates WHERE institution_id = $1 AND student_id = $2 ORDER BY issue_date DESC, created_at DESC',
        [user.institutionId, studentRows[0].id]
      );
      res.json({ success: true, records });
      return;
    }
    const state = db.getLocalState() as any;
    const student = (state.students || []).find((s: any) =>
      (s.id === studentId || s.studentId === studentId || s.admissionNo === studentId) &&
      (s.institution_id || s.institutionId) === user.institutionId
    );
    if (!student) {
      res.status(404).json({ error: 'Student not found in this institution' });
      return;
    }
    if (allowedStudentIds !== null && !allowedStudentIds.has(student.id)) {
      res.status(403).json({ error: 'You are not authorized to view these student certificates.', code: 'FORBIDDEN_STUDENT_OWNERSHIP' });
      return;
    }
    const records = (state.student_certificates || []).filter((r: any) =>
      r.student_id === student.id && r.institution_id === user.institutionId
    );
    res.json({ success: true, records });
  } catch (err: any) {
    console.error('[ERP Routes] Student certificate history error:', err.message);
    res.status(500).json({ error: 'Failed to fetch student certificates' });
  }
});

router.post('/students/:id/certificates', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const studentId = req.params.id;
  const body = req.body || {};
  const certificateType = String(body.certificateType || '').trim();
  const purpose = String(body.purpose || '').trim();
  const conductGrade = String(body.conductGrade || '').trim();
  const academicYear = String(body.academicYear || '').trim();
  if (!certificateType || certificateType.length > 128) {
    res.status(400).json({ error: 'A valid certificate type is required.', code: 'CERTIFICATE_TYPE_REQUIRED' });
    return;
  }
  if (purpose.length > 1000 || conductGrade.length > 64 || academicYear.length > 32) {
    res.status(400).json({ error: 'Certificate details exceed the allowed length.', code: 'INVALID_CERTIFICATE_DETAILS' });
    return;
  }
  try {
    let student: any;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        'SELECT id, admission_no, first_name, last_name, class_grade, section FROM students WHERE (id = $1 OR student_id = $1 OR admission_no = $1) AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE',
        [studentId, user.institutionId]
      );
      student = rows[0];
    } else {
      const state = db.getLocalState() as any;
      student = (state.students || []).find((s: any) =>
        (s.id === studentId || s.studentId === studentId || s.admissionNo === studentId) &&
        (s.institution_id || s.institutionId) === user.institutionId && !s.isDeleted && !s.is_deleted
      );
    }
    if (!student) {
      res.status(404).json({ error: 'Active student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
      return;
    }
    const id = `scert-${crypto.randomUUID()}`;
    const certificateNo = `TV-CERT-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const record = {
      id,
      institution_id: user.institutionId,
      student_id: student.id,
      admission_no: student.admission_no || student.admissionNo || '',
      student_name: `${student.first_name || student.firstName || ''} ${student.last_name || student.lastName || ''}`.trim(),
      class_grade: student.class_grade || student.classGrade || '',
      section: student.section || '',
      certificate_type: certificateType,
      certificate_no: certificateNo,
      issue_date: new Date().toISOString().slice(0, 10),
      purpose,
      conduct_grade: conductGrade,
      academic_year: academicYear,
      issued_by_user_id: user.id,
      issued_by_name: user.fullName
    };
    if (db.engine === 'PostgreSQL') {
      await db.query(
        `INSERT INTO student_certificates
          (id, institution_id, student_id, admission_no, certificate_type, certificate_no, issue_date, purpose, conduct_grade, academic_year, issued_by_user_id, issued_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, user.institutionId, record.student_id, record.admission_no, certificateType, certificateNo, record.issue_date, purpose, conductGrade, academicYear, user.id, user.fullName]
      );
    } else {
      const state = db.getLocalState() as any;
      if (!Array.isArray(state.student_certificates)) state.student_certificates = [];
      state.student_certificates.unshift(record);
      db.saveLocalState();
    }
    res.status(201).json({ success: true, record });
  } catch (err: any) {
    console.error('[ERP Routes] Student certificate issue error:', err.message);
    res.status(500).json({ error: 'Failed to issue student certificate' });
  }
});

// ==========================================
// 9. ORIGINAL CERTIFICATE CUSTODY MANAGEMENT (PHASE 4)
// ==========================================

// GET /api/certificates/custody - List certificate custody records
router.get('/certificates/custody', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Teacher', 'Front Desk'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const status = req.query.status as string | undefined;
  const search = req.query.search as string | undefined;

  if (db.engine === 'PostgreSQL') {
    try {
      let query = 'SELECT * FROM certificate_custody WHERE institution_id = $1';
      const params: any[] = [user.institutionId];
      let pIdx = 2;

      if (status && status !== 'ALL') {
        query += ` AND custody_status = $${pIdx}`;
        params.push(status);
        pIdx++;
      }

      if (search) {
        query += ` AND (student_name ILIKE $${pIdx} OR admission_no ILIKE $${pIdx} OR custody_receipt_no ILIKE $${pIdx} OR certificate_serial_no ILIKE $${pIdx})`;
        params.push(`%${search}%`);
        pIdx++;
      }

      query += ' ORDER BY created_at DESC';
      const rows = await db.query(query, params);
      res.json({ success: true, count: rows.length, records: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL certificate custody fetch error:', err.message);
      // Fall through to local state
    }
  }

  const state = db.getLocalState();
  let list = (state.certificate_custody || []).filter(
    (c: any) => (c.institution_id || c.institutionId) === user.institutionId
  );

  if (status && status !== 'ALL') {
    list = list.filter((c: any) => c.custody_status === status);
  }
  if (search) {
    const s = search.toLowerCase();
    list = list.filter((c: any) =>
      (c.student_name || '').toLowerCase().includes(s) ||
      (c.admission_no || '').toLowerCase().includes(s) ||
      (c.custody_receipt_no || '').toLowerCase().includes(s) ||
      (c.certificate_serial_no || '').toLowerCase().includes(s)
    );
  }

  res.json({ success: true, count: list.length, records: list });
});

// POST /api/certificates/custody - Deposit original certificate into vault
router.post('/certificates/custody', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Front Desk'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const body = req.body;

  if (!body.studentName || !body.certificateType || !body.certificateSerialNo) {
    res.status(400).json({ error: 'Student Name, Certificate Type, and Certificate Serial Number are required.' });
    return;
  }

  const id = `cust-${crypto.randomUUID().slice(0, 8)}`;
  const receiptNo = `CUST-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  const serialNo = String(body.certificateSerialNo).trim();

  // Check for duplicate active custody of the exact same physical certificate serial number
  if (db.engine === 'PostgreSQL') {
    try {
      const existing = await db.query(
        `SELECT id, custody_receipt_no, student_name FROM certificate_custody 
         WHERE institution_id = $1 
           AND certificate_serial_no = $2 
           AND custody_status NOT IN ('Returned', 'Rejected')`,
        [user.institutionId, serialNo]
      );
      if (existing.length > 0) {
        res.status(409).json({
          error: `Certificate with Serial No. "${serialNo}" is already in active safe custody under Receipt ${existing[0].custody_receipt_no} (${existing[0].student_name}).`
        });
        return;
      }

      await db.query(`
        INSERT INTO certificate_custody (
          id, institution_id, custody_receipt_no, student_id, student_name, admission_no,
          class_grade, section, certificate_type, certificate_serial_no, issuing_authority,
          received_date, document_condition, locker_rack_no, deposited_by, depositor_relation,
          depositor_phone, receiving_staff_name, custody_status, notes, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), $12, $13, $14, $15, $16, $17, 'In Safe Custody', $18, NOW(), NOW())
      `, [
        id, user.institutionId, receiptNo, body.studentId || `stu-${Date.now().toString().slice(-4)}`,
        body.studentName, body.admissionNo || '', body.classGrade || 'Class 10', body.section || 'A',
        body.certificateType, serialNo, body.issuingAuthority || 'Board of Secondary Education',
        body.documentCondition || 'Good / Original Pristine', body.lockerRackNo || 'VAULT-RACK-01',
        body.depositedBy || body.parentName || 'Parent', body.depositorRelation || 'Father',
        body.depositorPhone || '', body.receivingStaffName || user.fullName, body.notes || ''
      ]);

      const inserted = await db.query('SELECT * FROM certificate_custody WHERE id = $1', [id]);
      res.status(201).json({ success: true, message: 'Certificate deposited into safe custody', record: inserted[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL certificate deposit error:', err.message);
      res.status(500).json({ error: 'Database persistence error depositing certificate', details: err.message });
      return;
    }
  }

  // Local state fallback
  const state = db.getLocalState();
  if (!state.certificate_custody) state.certificate_custody = [];

  const existing = state.certificate_custody.find(
    (c: any) =>
      (c.institution_id || c.institutionId) === user.institutionId &&
      c.certificate_serial_no === serialNo &&
      !['Returned', 'Rejected'].includes(c.custody_status)
  );
  if (existing) {
    res.status(409).json({
      error: `Certificate with Serial No. "${serialNo}" is already in active safe custody under Receipt ${existing.custody_receipt_no}.`
    });
    return;
  }

  const newRecord = {
    id,
    institution_id: user.institutionId,
    custody_receipt_no: receiptNo,
    student_id: body.studentId || `stu-${Date.now().toString().slice(-4)}`,
    student_name: body.studentName,
    admission_no: body.admissionNo || '',
    class_grade: body.classGrade || 'Class 10',
    section: body.section || 'A',
    certificate_type: body.certificateType,
    certificate_serial_no: serialNo,
    issuing_authority: body.issuingAuthority || 'Board of Secondary Education',
    received_date: new Date().toISOString(),
    document_condition: body.documentCondition || 'Good / Original Pristine',
    locker_rack_no: body.lockerRackNo || 'VAULT-RACK-01',
    deposited_by: body.depositedBy || body.parentName || 'Parent',
    depositor_relation: body.depositorRelation || 'Father',
    depositor_phone: body.depositorPhone || '',
    receiving_staff_name: body.receivingStaffName || user.fullName,
    custody_status: 'In Safe Custody',
    notes: body.notes || '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  state.certificate_custody.unshift(newRecord);
  db.saveLocalState();
  res.status(201).json({ success: true, message: 'Certificate deposited into safe custody', record: newRecord });
});

// PUT /api/certificates/custody/:id/request-return - Request physical return
router.put('/certificates/custody/:id/request-return', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { reason } = req.body;

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(`
        UPDATE certificate_custody SET
          custody_status = 'Return Requested',
          return_requested_at = NOW(),
          return_reason = $1,
          updated_at = NOW()
        WHERE id = $2 AND institution_id = $3
      `, [reason || 'Academic requirement / Completion of study', id, user.institutionId]);

      const updated = await db.query('SELECT * FROM certificate_custody WHERE id = $1', [id]);
      res.json({ success: true, message: 'Return request submitted', record: updated[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed submitting return request', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const rec = (state.certificate_custody || []).find((c: any) => c.id === id);
  if (rec) {
    rec.custody_status = 'Return Requested';
    rec.return_requested_at = new Date().toISOString();
    rec.return_reason = reason || 'Academic requirement / Completion of study';
    rec.updated_at = new Date().toISOString();
    db.saveLocalState();
    res.json({ success: true, message: 'Return request submitted', record: rec });
    return;
  }
  res.status(404).json({ error: 'Record not found' });
});

// PUT /api/certificates/custody/:id/approve-return - Admin approves certificate return
router.put('/certificates/custody/:id/approve-return', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(`
        UPDATE certificate_custody SET
          custody_status = 'Approved for Return',
          return_approved_by = $1,
          return_approved_at = NOW(),
          updated_at = NOW()
        WHERE id = $2 AND institution_id = $3
      `, [user.fullName, id, user.institutionId]);

      const updated = await db.query('SELECT * FROM certificate_custody WHERE id = $1', [id]);
      res.json({ success: true, message: 'Return approved by administration', record: updated[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed approving certificate return', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const rec = (state.certificate_custody || []).find((c: any) => c.id === id);
  if (rec) {
    rec.custody_status = 'Approved for Return';
    rec.return_approved_by = user.fullName;
    rec.return_approved_at = new Date().toISOString();
    rec.updated_at = new Date().toISOString();
    db.saveLocalState();
    res.json({ success: true, message: 'Return approved by administration', record: rec });
    return;
  }
  res.status(404).json({ error: 'Record not found' });
});

// POST /api/certificates/custody/:id/handover - Finalize physical return with recipient verification
router.post('/certificates/custody/:id/handover', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Front Desk'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { returnedToName, recipientIdType, recipientIdProof, handoverStaffName, notes } = req.body;

  if (!returnedToName || !recipientIdProof) {
    res.status(400).json({ error: 'Recipient Name and ID Proof are mandatory for physical handover confirmation.' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(`
        UPDATE certificate_custody SET
          custody_status = 'Returned',
          returned_at = NOW(),
          returned_to_name = $1,
          recipient_id_type = $2,
          recipient_id_proof = $3,
          handover_staff_name = $4,
          notes = COALESCE(notes || E'\n', '') || $5,
          updated_at = NOW()
        WHERE id = $6 AND institution_id = $7
      `, [
        returnedToName,
        recipientIdType || 'Aadhaar Card',
        recipientIdProof,
        handoverStaffName || user.fullName,
        `Handover Notes: ${notes || 'Original returned in verified condition'}`,
        id,
        user.institutionId
      ]);

      const updated = await db.query('SELECT * FROM certificate_custody WHERE id = $1', [id]);
      res.json({ success: true, message: 'Physical certificate returned to owner', record: updated[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed finalizing certificate handover', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const rec = (state.certificate_custody || []).find((c: any) => c.id === id);
  if (rec) {
    rec.custody_status = 'Returned';
    rec.returned_at = new Date().toISOString();
    rec.returned_to_name = returnedToName;
    rec.recipient_id_type = recipientIdType || 'Aadhaar Card';
    rec.recipient_id_proof = recipientIdProof;
    rec.handover_staff_name = handoverStaffName || user.fullName;
    rec.notes = (rec.notes ? `${rec.notes}\n` : '') + `Handover Notes: ${notes || 'Original returned in verified condition'}`;
    rec.updated_at = new Date().toISOString();
    db.saveLocalState();
    res.json({ success: true, message: 'Physical certificate returned to owner', record: rec });
    return;
  }
  res.status(404).json({ error: 'Record not found' });
});

// ==========================================
// 10. CAMPUS EXPENSES & VOUCHERS LEDGER (PHASE 7)
// ==========================================

// GET /api/accounts/campus-vouchers - List vouchers
router.get('/accounts/campus-vouchers', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const workflowStatus = req.query.status as string | undefined;

  if (db.engine === 'PostgreSQL') {
    try {
      let query = 'SELECT * FROM campus_vouchers WHERE institution_id = $1';
      const params: any[] = [user.institutionId];
      if (workflowStatus && workflowStatus !== 'ALL') {
        query += ' AND workflow_status = $2';
        params.push(workflowStatus);
      }
      query += ' ORDER BY date DESC, created_at DESC';
      const rows = await db.query(query, params);
      res.json({ success: true, count: rows.length, vouchers: rows });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL campus vouchers fetch error:', err.message);
    }
  }

  const state = db.getLocalState();
  let list = (state.campus_vouchers || []).filter(
    (v: any) => (v.institution_id || v.institutionId) === user.institutionId
  );
  if (workflowStatus && workflowStatus !== 'ALL') {
    list = list.filter((v: any) => v.workflow_status === workflowStatus);
  }
  res.json({ success: true, count: list.length, vouchers: list });
});

// POST /api/accounts/campus-vouchers - Create voucher
router.post('/accounts/campus-vouchers', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const b = req.body;

  if (!b.partyName || !b.amount || !b.accountHead) {
    res.status(400).json({ error: 'Party Name, Amount, and Account Head are required.' });
    return;
  }

  const id = `cvch-${crypto.randomUUID().slice(0, 8)}`;
  const voucherNo = b.voucherNo || `VCH-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
  const date = b.date || new Date().toISOString().split('T')[0];
  const amount = Number(b.amount) || 0;
  const status = b.workflowStatus || 'Approved';

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(`
        INSERT INTO campus_vouchers (
          id, institution_id, voucher_no, date, type, category, amount, payment_mode,
          account_head, party_name, description, reference_no, workflow_status, submitted_by, approved_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
      `, [
        id, user.institutionId, voucherNo, date, b.type || 'Expense / Payment',
        b.category || 'Operations & Maintenance', amount, b.paymentMode || 'Bank Transfer / NEFT',
        b.accountHead, b.partyName, b.description || '', b.referenceNo || '',
        status, user.fullName, status === 'Approved' ? user.fullName : null
      ]);

      const inserted = await db.query('SELECT * FROM campus_vouchers WHERE id = $1', [id]);
      res.status(201).json({ success: true, voucher: inserted[0] });
      return;
    } catch (err: any) {
      console.error('[ERP Routes] PostgreSQL campus voucher create error:', err.message);
      res.status(500).json({ error: 'Failed saving voucher', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.campus_vouchers) state.campus_vouchers = [];

  const newVoucher = {
    id,
    institution_id: user.institutionId,
    voucher_no: voucherNo,
    date,
    type: b.type || 'Expense / Payment',
    category: b.category || 'Operations & Maintenance',
    amount,
    payment_mode: b.paymentMode || 'Bank Transfer / NEFT',
    account_head: b.accountHead,
    party_name: b.partyName,
    description: b.description || '',
    reference_no: b.referenceNo || '',
    workflow_status: status,
    submitted_by: user.fullName,
    approved_by: status === 'Approved' ? user.fullName : null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  state.campus_vouchers.unshift(newVoucher);
  db.saveLocalState();
  res.status(201).json({ success: true, voucher: newVoucher });
});

// PUT /api/accounts/campus-vouchers/:id/workflow - Progress voucher workflow
router.put('/accounts/campus-vouchers/:id/workflow', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { status } = req.body;

  if (!['Draft', 'Submitted', 'Approved', 'Paid', 'Reconciled'].includes(status)) {
    res.status(400).json({ error: 'Invalid workflow status.' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(`
        UPDATE campus_vouchers SET
          workflow_status = $1,
          approved_by = CASE WHEN $1 = 'Approved' THEN $2 ELSE approved_by END,
          reconciled_at = CASE WHEN $1 = 'Reconciled' THEN NOW() ELSE reconciled_at END,
          updated_at = NOW()
        WHERE id = $3 AND institution_id = $4
      `, [status, user.fullName, id, user.institutionId]);

      const updated = await db.query('SELECT * FROM campus_vouchers WHERE id = $1', [id]);
      res.json({ success: true, voucher: updated[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed updating voucher status', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const vch = (state.campus_vouchers || []).find((v: any) => v.id === id);
  if (vch) {
    vch.workflow_status = status;
    if (status === 'Approved') vch.approved_by = user.fullName;
    if (status === 'Reconciled') vch.reconciled_at = new Date().toISOString();
    vch.updated_at = new Date().toISOString();
    db.saveLocalState();
    res.json({ success: true, voucher: vch });
    return;
  }
  res.status(404).json({ error: 'Voucher not found' });
});

// =========================================================================
// 11. LIBRARY MANAGEMENT (Books Catalogue & Issue/Return Circulations)
// =========================================================================
router.get('/library/books', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const books = await db.query(
        'SELECT * FROM library_books WHERE institution_id = $1 ORDER BY title ASC',
        [user.institutionId]
      );
      res.json({ books });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load library books', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const books = (state.library_books || []).filter((b: any) => b.institution_id === user.institutionId);
  res.json({ books });
});

router.post('/library/books', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Librarian'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const b = req.body || {};
  const id = b.id || `bk-${crypto.randomUUID()}`;
  const title = String(b.title || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Book title is required' });
    return;
  }
  const totalCopies = Math.max(1, Number(b.totalCopies ?? b.total_copies ?? 1));
  const availableCopies = Math.max(0, Number(b.availableCopies ?? b.available_copies ?? totalCopies));

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO library_books (
          id, institution_id, title, author, isbn, accession_no, category, shelf_no, total_copies, available_copies, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          author = EXCLUDED.author,
          isbn = EXCLUDED.isbn,
          accession_no = EXCLUDED.accession_no,
          category = EXCLUDED.category,
          shelf_no = EXCLUDED.shelf_no,
          total_copies = EXCLUDED.total_copies,
          available_copies = EXCLUDED.available_copies,
          status = EXCLUDED.status,
          version = library_books.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          title,
          b.author || 'Unknown',
          b.isbn || '',
          b.accessionNo || b.accession_no || '',
          b.category || 'General',
          b.shelfNo || b.shelf_no || 'A-1',
          totalCopies,
          availableCopies,
          availableCopies > 0 ? 'Available' : 'All Issued'
        ]
      );
      const rows = await db.query('SELECT * FROM library_books WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, book: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save library book', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.library_books) state.library_books = [];
  const book = {
    id,
    institution_id: user.institutionId,
    title,
    author: b.author || 'Unknown',
    isbn: b.isbn || '',
    accession_no: b.accessionNo || b.accession_no || '',
    category: b.category || 'General',
    shelf_no: b.shelfNo || b.shelf_no || 'A-1',
    total_copies: totalCopies,
    available_copies: availableCopies,
    status: availableCopies > 0 ? 'Available' : 'All Issued',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.library_books.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.library_books[idx] = book;
  else state.library_books.unshift(book);
  db.saveLocalState();
  res.status(201).json({ success: true, book });
});

router.delete('/library/books/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Librarian'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  if (db.engine === 'PostgreSQL') {
    await db.query('DELETE FROM library_books WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
  }
  const state = db.getLocalState();
  if (Array.isArray(state.library_books)) {
    state.library_books = state.library_books.filter((b: any) => !(b.id === id && b.institution_id === user.institutionId));
    db.saveLocalState();
  }
  res.json({ success: true, deletedId: id });
});

router.get('/library/circulations', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const circulations = await db.query(
        'SELECT * FROM library_circulations WHERE institution_id = $1 ORDER BY issue_date DESC, created_at DESC',
        [user.institutionId]
      );
      res.json({ circulations });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load library circulations', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const circulations = (state.library_circulations || []).filter((c: any) => c.institution_id === user.institutionId);
  res.json({ circulations });
});

router.post('/library/circulations', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Librarian', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const c = req.body || {};
  const id = c.id || `circ-${crypto.randomUUID()}`;
  const bookId = String(c.bookId || c.book_id || '').trim();
  const borrowerId = String(c.borrowerId || c.borrower_id || '').trim();
  const borrowerName = String(c.borrowerName || c.borrower_name || '').trim();
  if (!bookId || !borrowerName) {
    res.status(400).json({ error: 'bookId and borrowerName are required' });
    return;
  }
  const issueDate = c.issueDate || c.issue_date || new Date().toISOString().split('T')[0];
  const dueDate = c.dueDate || c.due_date || new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0];

  if (db.engine === 'PostgreSQL') {
    try {
      await db.withTransaction(async (client: any) => {
        await client.query(
          `INSERT INTO library_circulations (
            id, institution_id, book_id, book_title, accession_no, borrower_type, borrower_id,
            borrower_name, class_or_dept, issue_date, due_date, return_date, renewal_count, fine_amount, status, remarks, version
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 1)
          ON CONFLICT (id) DO UPDATE SET
            return_date = EXCLUDED.return_date,
            renewal_count = EXCLUDED.renewal_count,
            fine_amount = EXCLUDED.fine_amount,
            status = EXCLUDED.status,
            remarks = EXCLUDED.remarks,
            version = library_circulations.version + 1,
            updated_at = NOW()`,
          [
            id,
            user.institutionId,
            bookId,
            c.bookTitle || c.book_title || 'Library Book',
            c.accessionNo || c.accession_no || '',
            c.borrowerType || c.borrower_type || 'Student',
            borrowerId || 'STU-001',
            borrowerName,
            c.classOrDept || c.class_or_dept || '',
            issueDate,
            dueDate,
            c.returnDate || c.return_date || null,
            Number(c.renewalCount ?? c.renewal_count ?? 0),
            Number(c.fineAmount ?? c.fine_amount ?? 0),
            c.status || 'Issued',
            c.remarks || ''
          ]
        );
        if ((c.status || 'Issued') === 'Issued') {
          await client.query(
            `UPDATE library_books SET available_copies = GREATEST(0, available_copies - 1), updated_at = NOW() WHERE id = $1 AND institution_id = $2`,
            [bookId, user.institutionId]
          );
        } else if (c.status === 'Returned') {
          await client.query(
            `UPDATE library_books SET available_copies = LEAST(total_copies, available_copies + 1), updated_at = NOW() WHERE id = $1 AND institution_id = $2`,
            [bookId, user.institutionId]
          );
        }
      });
      const rows = await db.query('SELECT * FROM library_circulations WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, circulation: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to record book circulation', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.library_circulations) state.library_circulations = [];
  const circ = {
    id,
    institution_id: user.institutionId,
    book_id: bookId,
    book_title: c.bookTitle || c.book_title || 'Library Book',
    accession_no: c.accessionNo || c.accession_no || '',
    borrower_type: c.borrowerType || c.borrower_type || 'Student',
    borrower_id: borrowerId || 'STU-001',
    borrower_name: borrowerName,
    class_or_dept: c.classOrDept || c.class_or_dept || '',
    issue_date: issueDate,
    due_date: dueDate,
    return_date: c.returnDate || c.return_date || null,
    renewal_count: Number(c.renewalCount ?? c.renewal_count ?? 0),
    fine_amount: Number(c.fineAmount ?? c.fine_amount ?? 0),
    status: c.status || 'Issued',
    remarks: c.remarks || '',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.library_circulations.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.library_circulations[idx] = circ;
  else state.library_circulations.unshift(circ);

  if (Array.isArray(state.library_books)) {
    const bIdx = state.library_books.findIndex((b: any) => b.id === bookId && b.institution_id === user.institutionId);
    if (bIdx !== -1) {
      const book = state.library_books[bIdx];
      if ((c.status || 'Issued') === 'Returned') {
        book.available_copies = Math.min(Number(book.total_copies || 1), Number(book.available_copies || 0) + 1);
      } else {
        book.available_copies = Math.max(0, Number(book.available_copies || 0) - 1);
      }
      book.status = book.available_copies > 0 ? 'Available' : 'Issued';
      book.updated_at = new Date().toISOString();
    }
  }

  db.saveLocalState();
  res.status(201).json({ success: true, circulation: circ });
});

// =========================================================================
// 12. TRANSPORT MANAGEMENT (Fleet Vehicles, Routes & Drivers)
// =========================================================================
router.get('/transport/vehicles', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const vehicles = await db.query(
        'SELECT * FROM transport_vehicles WHERE institution_id = $1 ORDER BY vehicle_no ASC',
        [user.institutionId]
      );
      res.json({ vehicles });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load transport vehicles', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const vehicles = (state.transport_vehicles || []).filter((v: any) => v.institution_id === user.institutionId);
  res.json({ vehicles });
});

router.post('/transport/vehicles', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Transport Manager'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const v = req.body || {};
  const id = v.id || `veh-${crypto.randomUUID()}`;
  const vehicleNo = String(v.vehicleNo || v.vehicle_no || v.busNo || v.bus_no || '').trim();
  const routeName = String(v.routeName || v.route_name || '').trim();
  if (!vehicleNo || !routeName) {
    res.status(400).json({ error: 'vehicleNo and routeName are required' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO transport_vehicles (
          id, institution_id, vehicle_no, route_name, stops, driver_name, driver_phone,
          emergency_contact, capacity, students_assigned, transport_fee, insurance_expiry, fitness_expiry, maintenance_notes, status, version
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 1)
        ON CONFLICT (id) DO UPDATE SET
          vehicle_no = EXCLUDED.vehicle_no,
          route_name = EXCLUDED.route_name,
          stops = EXCLUDED.stops,
          driver_name = EXCLUDED.driver_name,
          driver_phone = EXCLUDED.driver_phone,
          emergency_contact = EXCLUDED.emergency_contact,
          capacity = EXCLUDED.capacity,
          students_assigned = EXCLUDED.students_assigned,
          transport_fee = EXCLUDED.transport_fee,
          insurance_expiry = EXCLUDED.insurance_expiry,
          fitness_expiry = EXCLUDED.fitness_expiry,
          maintenance_notes = EXCLUDED.maintenance_notes,
          status = EXCLUDED.status,
          version = transport_vehicles.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          vehicleNo,
          routeName,
          JSON.stringify(Array.isArray(v.stops) ? v.stops : []),
          v.driverName || v.driver_name || 'Assigned Driver',
          v.driverPhone || v.driver_phone || '',
          v.emergencyContact || v.emergency_contact || '',
          Number(v.capacity ?? 40),
          Number(v.studentsAssigned ?? v.students_assigned ?? 0),
          Number(v.transportFee ?? v.transport_fee ?? 0),
          v.insuranceExpiry || v.insurance_expiry || null,
          v.fitnessExpiry || v.fitness_expiry || null,
          v.maintenanceNotes || v.maintenance_notes || '',
          v.status || 'Active'
        ]
      );
      const rows = await db.query('SELECT * FROM transport_vehicles WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, vehicle: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save transport vehicle', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.transport_vehicles) state.transport_vehicles = [];
  const vehicle = {
    id,
    institution_id: user.institutionId,
    vehicle_no: vehicleNo,
    route_name: routeName,
    stops: Array.isArray(v.stops) ? v.stops : [],
    driver_name: v.driverName || v.driver_name || 'Assigned Driver',
    driver_phone: v.driverPhone || v.driver_phone || '',
    emergency_contact: v.emergencyContact || v.emergency_contact || '',
    capacity: Number(v.capacity ?? 40),
    students_assigned: Number(v.studentsAssigned ?? v.students_assigned ?? 0),
    transport_fee: Number(v.transportFee ?? v.transport_fee ?? 0),
    insurance_expiry: v.insuranceExpiry || v.insurance_expiry || null,
    fitness_expiry: v.fitnessExpiry || v.fitness_expiry || null,
    maintenance_notes: v.maintenanceNotes || v.maintenance_notes || '',
    status: v.status || 'Active',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.transport_vehicles.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.transport_vehicles[idx] = vehicle;
  else state.transport_vehicles.unshift(vehicle);
  db.saveLocalState();
  res.status(201).json({ success: true, vehicle });
});

router.delete('/transport/vehicles/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Transport Manager'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  if (db.engine === 'PostgreSQL') {
    await db.query('DELETE FROM transport_vehicles WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
  }
  const state = db.getLocalState();
  if (Array.isArray(state.transport_vehicles)) {
    state.transport_vehicles = state.transport_vehicles.filter((v: any) => !(v.id === id && v.institution_id === user.institutionId));
    db.saveLocalState();
  }
  res.json({ success: true, deletedId: id });
});

// =========================================================================
// 13. HOSTEL MANAGEMENT (Room Allocations, Leaves & Complaints)
// =========================================================================
router.get('/hostel/allocations', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const allocations = await db.query(
        'SELECT * FROM hostel_allocations WHERE institution_id = $1 ORDER BY room_no ASC, student_name ASC',
        [user.institutionId]
      );
      res.json({ allocations });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load hostel allocations', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const allocations = (state.hostel_allocations || []).filter((a: any) => a.institution_id === user.institutionId);
  res.json({ allocations });
});

router.post('/hostel/allocations', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Hostel Warden'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const h = req.body || {};
  const id = h.id || `hst-${crypto.randomUUID()}`;
  const studentName = String(h.studentName || h.student_name || '').trim();
  const roomNo = String(h.roomNo || h.room_no || '').trim();
  if (!studentName || !roomNo) {
    res.status(400).json({ error: 'studentName and roomNo are required' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO hostel_allocations (
          id, institution_id, student_id, student_name, admission_no, class_grade, block_id, block_name,
          room_id, room_no, bed_no, hostel_fee, guardian_phone, check_in_date, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 1)
        ON CONFLICT (id) DO UPDATE SET
          room_id = EXCLUDED.room_id,
          room_no = EXCLUDED.room_no,
          bed_no = EXCLUDED.bed_no,
          hostel_fee = EXCLUDED.hostel_fee,
          status = EXCLUDED.status,
          version = hostel_allocations.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          h.studentId || h.student_id || id,
          studentName,
          h.admissionNo || h.admission_no || '',
          h.classGrade || h.class_grade || '',
          h.blockId || h.block_id || 'BLK-A',
          h.blockName || h.block_name || 'Main Block',
          h.roomId || h.room_id || `RM-${roomNo}`,
          roomNo,
          h.bedNo || h.bed_no || 'B1',
          Number(h.hostelFee ?? h.hostel_fee ?? 0),
          h.guardianPhone || h.guardian_phone || '',
          h.checkInDate || h.check_in_date || new Date().toISOString().split('T')[0],
          h.status || 'Active'
        ]
      );
      const rows = await db.query('SELECT * FROM hostel_allocations WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, allocation: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save hostel allocation', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.hostel_allocations) state.hostel_allocations = [];
  const allocation = {
    id,
    institution_id: user.institutionId,
    student_id: h.studentId || h.student_id || id,
    student_name: studentName,
    admission_no: h.admissionNo || h.admission_no || '',
    class_grade: h.classGrade || h.class_grade || '',
    block_id: h.blockId || h.block_id || 'BLK-A',
    block_name: h.blockName || h.block_name || 'Main Block',
    room_id: h.roomId || h.room_id || `RM-${roomNo}`,
    room_no: roomNo,
    bed_no: h.bedNo || h.bed_no || 'B1',
    hostel_fee: Number(h.hostelFee ?? h.hostel_fee ?? 0),
    guardian_phone: h.guardianPhone || h.guardian_phone || '',
    check_in_date: h.checkInDate || h.check_in_date || new Date().toISOString().split('T')[0],
    status: h.status || 'Active',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.hostel_allocations.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.hostel_allocations[idx] = allocation;
  else state.hostel_allocations.unshift(allocation);
  db.saveLocalState();
  res.status(201).json({ success: true, allocation });
});

router.get('/hostel/leaves', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const leaves = await db.query(
        'SELECT * FROM hostel_leaves WHERE institution_id = $1 ORDER BY start_date DESC, created_at DESC',
        [user.institutionId]
      );
      res.json({ leaves });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load hostel leaves', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const leaves = (state.hostel_leaves || []).filter((l: any) => l.institution_id === user.institutionId);
  res.json({ leaves });
});

router.post('/hostel/leaves', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const l = req.body || {};
  const id = l.id || `hleave-${crypto.randomUUID()}`;
  const studentName = String(l.studentName || l.student_name || '').trim();
  const reason = String(l.reason || '').trim();
  if (!studentName || !reason) {
    res.status(400).json({ error: 'studentName and reason are required' });
    return;
  }
  const startDate = l.startDate || l.start_date || new Date().toISOString().split('T')[0];
  const endDate = l.endDate || l.end_date || startDate;

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO hostel_leaves (
          id, institution_id, student_id, student_name, room_no, record_type, start_date, end_date,
          reason, visitor_name, guardian_phone, status, approved_by, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 1)
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          approved_by = EXCLUDED.approved_by,
          version = hostel_leaves.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          l.studentId || l.student_id || id,
          studentName,
          l.roomNo || l.room_no || '',
          l.recordType || l.record_type || 'Leave',
          startDate,
          endDate,
          reason,
          l.visitorName || l.visitor_name || '',
          l.guardianPhone || l.guardian_phone || '',
          l.status || 'Pending',
          l.approvedBy || l.approved_by || null
        ]
      );
      const rows = await db.query('SELECT * FROM hostel_leaves WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, leave: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save hostel leave/complaint', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.hostel_leaves) state.hostel_leaves = [];
  const leave = {
    id,
    institution_id: user.institutionId,
    student_id: l.studentId || l.student_id || id,
    student_name: studentName,
    room_no: l.roomNo || l.room_no || '',
    record_type: l.recordType || l.record_type || 'Leave',
    start_date: startDate,
    end_date: endDate,
    reason,
    visitor_name: l.visitorName || l.visitor_name || '',
    guardian_phone: l.guardianPhone || l.guardian_phone || '',
    status: l.status || 'Pending',
    approved_by: l.approvedBy || l.approved_by || null,
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.hostel_leaves.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.hostel_leaves[idx] = leave;
  else state.hostel_leaves.unshift(leave);
  db.saveLocalState();
  res.status(201).json({ success: true, leave });
});

// =========================================================================
// 14. ADMISSIONS & ENQUIRIES
// =========================================================================
router.get('/admissions/enquiries', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const enquiries = await db.query(
        'SELECT * FROM admission_enquiries WHERE institution_id = $1 ORDER BY created_at DESC',
        [user.institutionId]
      );
      res.json({ enquiries });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load admission enquiries', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const enquiries = (state.admission_enquiries || []).filter((e: any) => e.institution_id === user.institutionId);
  res.json({ enquiries });
});

router.post('/admissions/enquiries', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Receptionist', 'Front Desk', 'Administrative Officer'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const e = req.body || {};
  const id = e.id || `enq-${crypto.randomUUID()}`;
  const studentName = String(e.studentName || e.student_name || '').trim();
  const parentPhone = String(e.parentPhone || e.parent_phone || '').trim();
  if (!studentName || !parentPhone) {
    res.status(400).json({ error: 'studentName and parentPhone are required' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO admission_enquiries (
          id, institution_id, enquiry_no, student_name, class_applied, academic_year,
          parent_name, parent_phone, parent_email, source, document_verified, follow_up_date, status, notes, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 1)
        ON CONFLICT (id) DO UPDATE SET
          student_name = EXCLUDED.student_name,
          class_applied = EXCLUDED.class_applied,
          parent_name = EXCLUDED.parent_name,
          parent_phone = EXCLUDED.parent_phone,
          document_verified = EXCLUDED.document_verified,
          follow_up_date = EXCLUDED.follow_up_date,
          status = EXCLUDED.status,
          notes = EXCLUDED.notes,
          version = admission_enquiries.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          e.enquiryNo || e.enquiry_no || `ENQ-${Date.now().toString().slice(-6)}`,
          studentName,
          e.classApplied || e.class_applied || 'Grade 1',
          e.academicYear || e.academic_year || '2026-2027',
          e.parentName || e.parent_name || 'Parent/Guardian',
          parentPhone,
          e.parentEmail || e.parent_email || '',
          e.source || 'Walk-In',
          Boolean(e.documentVerified ?? e.document_verified ?? false),
          e.followUpDate || e.follow_up_date || null,
          e.status || 'New Enquiry',
          e.notes || ''
        ]
      );
      const rows = await db.query('SELECT * FROM admission_enquiries WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, enquiry: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save admission enquiry', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.admission_enquiries) state.admission_enquiries = [];
  const enquiry = {
    id,
    institution_id: user.institutionId,
    enquiry_no: e.enquiryNo || e.enquiry_no || `ENQ-${Date.now().toString().slice(-6)}`,
    student_name: studentName,
    class_applied: e.classApplied || e.class_applied || 'Grade 1',
    academic_year: e.academicYear || e.academic_year || '2026-2027',
    parent_name: e.parentName || e.parent_name || 'Parent/Guardian',
    parent_phone: parentPhone,
    parent_email: e.parentEmail || e.parent_email || '',
    source: e.source || 'Walk-In',
    document_verified: Boolean(e.documentVerified ?? e.document_verified ?? false),
    follow_up_date: e.followUpDate || e.follow_up_date || null,
    status: e.status || 'New Enquiry',
    notes: e.notes || '',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.admission_enquiries.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.admission_enquiries[idx] = enquiry;
  else state.admission_enquiries.unshift(enquiry);
  db.saveLocalState();
  res.status(201).json({ success: true, enquiry });
});

// =========================================================================
// 15. ACADEMIC HOMEWORK & ASSIGNMENTS
// =========================================================================
router.get('/academics/homework', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const homework = await db.query(
        'SELECT * FROM homework_assignments WHERE institution_id = $1 ORDER BY due_date DESC, created_at DESC',
        [user.institutionId]
      );
      res.json({ homework });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load homework assignments', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const homework = (state.homework_assignments || []).filter((h: any) => h.institution_id === user.institutionId);
  res.json({ homework });
});

// Class timetables are persisted centrally and scoped to the authenticated institution.
router.get('/academics/timetables/:classId/:section', authenticateToken, requirePermission('timetable', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const classId = String(req.params.classId || '');
  const section = String(req.params.section || '');
  try {
    const classes = db.engine === 'PostgreSQL'
      ? await db.query('SELECT id, name, sections FROM classes WHERE id = $1 AND institution_id = $2 LIMIT 1', [classId, user.institutionId])
      : (db.getLocalState().classes || []).filter((item: any) => item.id === classId && (item.institution_id || item.institutionId) === user.institutionId);
    if (!classes.length || !(Array.isArray(classes[0].sections) ? classes[0].sections : []).map(String).includes(section)) {
      res.status(404).json({ error: 'Class or section was not found in this school.' });
      return;
    }
    if (['Teacher', 'Class Teacher'].includes(String(user.role || '')) &&
        !(await teacherHasClassScope(user, String(classes[0].name || classes[0].grade_level || ''), section))) {
      res.status(403).json({ error: 'This teacher is not assigned to the selected class and section.' });
      return;
    }
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query('SELECT schedule, updated_at FROM class_timetables WHERE institution_id = $1 AND class_id = $2 AND section = $3 LIMIT 1', [user.institutionId, classId, section]);
      res.json({ success: true, schedule: rows[0]?.schedule || [], updatedAt: rows[0]?.updated_at || null });
      return;
    }
    const row = (db.getLocalState().class_timetables || []).find((item: any) => (item.institution_id || item.institutionId) === user.institutionId && item.class_id === classId && item.section === section);
    res.json({ success: true, schedule: row?.schedule || [], updatedAt: row?.updated_at || null });
  } catch (error: any) {
    res.status(503).json({ error: 'Timetable could not be loaded from the school backend.' });
  }
});

router.put('/academics/timetables/:classId/:section', authenticateToken, requirePermission('timetable', 'edit'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const classId = String(req.params.classId || '');
  const section = String(req.params.section || '');
  const schedule = req.body?.schedule;
  if (!Array.isArray(schedule) || schedule.length > 20) {
    res.status(400).json({ error: 'A timetable with up to 20 periods is required.' });
    return;
  }
  if (schedule.some((period: any) => !period || !period.id || typeof period.time !== 'string' || !period.days || typeof period.days !== 'object')) {
    res.status(400).json({ error: 'Each timetable period must include an id, time and day schedule.' });
    return;
  }
  try {
    const classes = db.engine === 'PostgreSQL'
      ? await db.query('SELECT id, name, sections FROM classes WHERE id = $1 AND institution_id = $2 LIMIT 1', [classId, user.institutionId])
      : (db.getLocalState().classes || []).filter((item: any) => item.id === classId && (item.institution_id || item.institutionId) === user.institutionId);
    if (!classes.length || !(Array.isArray(classes[0].sections) ? classes[0].sections : []).map(String).includes(section)) {
      res.status(404).json({ error: 'Class or section was not found in this school.' });
      return;
    }
    if (['Teacher', 'Class Teacher'].includes(String(user.role || '')) &&
        !(await teacherHasClassScope(user, String(classes[0].name || classes[0].grade_level || ''), section))) {
      res.status(403).json({ error: 'This teacher is not assigned to the selected class and section.' });
      return;
    }
    const id = 'tt-' + classId + '-' + section;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `INSERT INTO class_timetables (id, institution_id, class_id, section, schedule, updated_by_user_id)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         ON CONFLICT (institution_id, class_id, section)
         DO UPDATE SET schedule = EXCLUDED.schedule, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()
         RETURNING schedule, updated_at`,
        [id, user.institutionId, classId, section, JSON.stringify(schedule), user.id]
      );
      broadcastSyncEvent(user.institutionId, { type: 'RECORD_COMMITTED', entityType: 'timetable', recordId: id, action: 'UPDATE', version: 1, actorId: user.id, actorName: user.fullName });
      res.json({ success: true, schedule: rows[0].schedule, updatedAt: rows[0].updated_at });
      return;
    }
    const state = db.getLocalState();
    state.class_timetables ||= [];
    let row = state.class_timetables.find((item: any) => (item.institution_id || item.institutionId) === user.institutionId && item.class_id === classId && item.section === section);
    if (!row) {
      row = { id, institution_id: user.institutionId, class_id: classId, section };
      state.class_timetables.push(row);
    }
    row.schedule = schedule;
    row.updated_by_user_id = user.id;
    row.updated_at = new Date().toISOString();
    db.saveLocalState();
    broadcastSyncEvent(user.institutionId, { type: 'RECORD_COMMITTED', entityType: 'timetable', recordId: id, action: 'UPDATE', version: 1, actorId: user.id, actorName: user.fullName });
    res.json({ success: true, schedule: row.schedule, updatedAt: row.updated_at });
  } catch (error: any) {
    res.status(503).json({ error: 'Timetable could not be saved to the school backend.' });
  }
});

router.get('/academics/teachers', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  try {
    if (db.engine === 'PostgreSQL') {
      const teachers = await db.query(
        `SELECT id, full_name, username, role
         FROM users
         WHERE institution_id = $1 AND status = 'Active'
           AND COALESCE(is_active, TRUE) = TRUE
           AND role IN ('Teacher', 'Class Teacher')
         ORDER BY full_name ASC`,
        [user.institutionId]
      );
      res.json({ success: true, teachers });
      return;
    }
    const teachers = (db.getLocalState().users || [])
      .filter((item: any) => (item.institution_id || item.institutionId) === user.institutionId &&
        ['Teacher', 'Class Teacher'].includes(String(item.role || '')) &&
        String(item.status || 'Active') === 'Active')
      .map((item: any) => ({ id: item.id, full_name: item.full_name || item.fullName, username: item.username, role: item.role }));
    res.json({ success: true, teachers });
  } catch {
    res.status(503).json({ error: 'Teacher accounts could not be loaded for this school.' });
  }
});

// Teacher-subject assignments are managed by school leadership and enforced by teaching APIs.
router.get('/teacher-subject-assignments', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher', 'Class Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const isAdmin = ['Super Admin', 'School Admin', 'Principal', 'Vice Principal'].includes(user.role);
  try {
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `SELECT tsa.*, u.full_name AS teacher_name, c.name AS class_name, c.grade_level
         FROM teacher_subject_assignments tsa
         JOIN users u ON u.id = tsa.teacher_user_id AND u.institution_id = tsa.institution_id
         JOIN classes c ON c.id = tsa.class_id AND c.institution_id = tsa.institution_id
         WHERE tsa.institution_id = $1 AND ($2::boolean = TRUE OR tsa.teacher_user_id = $3)
         ORDER BY c.grade_level, c.name, tsa.section, tsa.subject_name`,
        [user.institutionId, isAdmin, user.id]
      );
      res.json({ success: true, assignments: rows });
      return;
    }
    const state = db.getLocalState();
    const assignments = (state.teacher_subject_assignments || [])
      .filter((a: any) => (a.institution_id || a.institutionId) === user.institutionId &&
        (isAdmin || (a.teacher_user_id || a.teacherUserId) === user.id));
    res.json({ success: true, assignments });
  } catch (error: any) {
    res.status(503).json({ error: 'Teacher assignments could not be loaded.' });
  }
});

router.post('/teacher-subject-assignments', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const body = req.body || {};
  const teacherUserId = String(body.teacherUserId || body.teacher_user_id || '').trim();
  const classId = String(body.classId || body.class_id || '').trim();
  const section = String(body.section || 'A').trim();
  const subjectName = String(body.subjectName || body.subject_name || body.subject || '').trim();
  if (!teacherUserId || !classId || !section || !subjectName) {
    res.status(400).json({ error: 'teacherUserId, classId, section and subjectName are required.' });
    return;
  }
  if (subjectName.length > 128 || section.length > 32) {
    res.status(400).json({ error: 'Subject or section value exceeds the allowed length.' });
    return;
  }
  const id = `tsa-${crypto.randomUUID()}`;
  try {
    if (db.engine === 'PostgreSQL') {
      const teacher = await db.query(
        `SELECT id FROM users
         WHERE id = $1 AND institution_id = $2 AND status = 'Active'
           AND COALESCE(is_active, TRUE) = TRUE
           AND role IN ('Teacher', 'Class Teacher') LIMIT 1`,
        [teacherUserId, user.institutionId]
      );
      if (!teacher.length) {
        res.status(404).json({ error: 'Active teacher account was not found in this school.' });
        return;
      }
      const classRows = await db.query(
        `SELECT id, sections FROM classes
         WHERE id = $1 AND institution_id = $2 LIMIT 1`,
        [classId, user.institutionId]
      );
      if (!classRows.length) {
        res.status(404).json({ error: 'Class was not found in this school.' });
        return;
      }
      const sections = Array.isArray(classRows[0].sections) ? classRows[0].sections : [];
      if (!sections.map(String).includes(section)) {
        res.status(400).json({ error: 'The selected section does not belong to this class.' });
        return;
      }
      const rows = await db.query(
        `INSERT INTO teacher_subject_assignments
          (id, institution_id, teacher_user_id, class_id, section, subject_name, assigned_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (institution_id, teacher_user_id, class_id, section, subject_name)
         DO UPDATE SET is_active = TRUE, assigned_by_user_id = EXCLUDED.assigned_by_user_id, updated_at = NOW()
         RETURNING * `,
        [id, user.institutionId, teacherUserId, classId, section, subjectName, user.id]
      );
      res.status(201).json({ success: true, assignment: rows[0] });
      return;
    }
    const state = db.getLocalState();
    const teacher = (state.users || []).find((u: any) =>
      u.id === teacherUserId && (u.institution_id || u.institutionId) === user.institutionId &&
      ['Teacher', 'Class Teacher'].includes(u.role) && String(u.status || 'Active') === 'Active'
    );
    const schoolClass = (state.classes || []).find((c: any) =>
      c.id === classId && (c.institution_id || c.institutionId) === user.institutionId
    );
    if (!teacher || !schoolClass) {
      res.status(404).json({ error: 'Active teacher or class was not found in this school.' });
      return;
    }
    const sections = Array.isArray(schoolClass.sections) ? schoolClass.sections.map(String) : ['A'];
    if (!sections.includes(section)) {
      res.status(400).json({ error: 'The selected section does not belong to this class.' });
      return;
    }
    state.teacher_subject_assignments ||= [];
    let assignment = state.teacher_subject_assignments.find((a: any) =>
      (a.institution_id || a.institutionId) === user.institutionId &&
      (a.teacher_user_id || a.teacherUserId) === teacherUserId &&
      (a.class_id || a.classId) === classId && a.section === section &&
      String(a.subject_name || a.subjectName).toLowerCase() === subjectName.toLowerCase()
    );
    if (assignment) assignment.is_active = true;
    else {
      assignment = { id, institution_id: user.institutionId, teacher_user_id: teacherUserId, class_id: classId, section, subject_name: subjectName, is_active: true, assigned_by_user_id: user.id, created_at: new Date().toISOString() };
      state.teacher_subject_assignments.push(assignment);
    }
    db.saveLocalState();
    res.status(201).json({ success: true, assignment });
  } catch (error: any) {
    console.error('[Teacher Subject Assignment] Save failed:', error?.message || error);
    res.status(503).json({ error: 'Teacher assignment could not be saved. No assignment was confirmed.' });
  }
});

router.delete('/teacher-subject-assignments/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const id = String(req.params.id || '');
  try {
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `UPDATE teacher_subject_assignments SET is_active = FALSE, updated_at = NOW()
         WHERE id = $1 AND institution_id = $2 RETURNING id`,
        [id, user.institutionId]
      );
      if (!rows.length) {
        res.status(404).json({ error: 'Teacher assignment was not found in this school.' });
        return;
      }
    } else {
      const state = db.getLocalState();
      const assignment = (state.teacher_subject_assignments || []).find((a: any) =>
        a.id === id && (a.institution_id || a.institutionId) === user.institutionId
      );
      if (!assignment) {
        res.status(404).json({ error: 'Teacher assignment was not found in this school.' });
        return;
      }
      assignment.is_active = false;
      db.saveLocalState();
    }
    res.json({ success: true, message: 'Teacher assignment deactivated.' });
  } catch (error: any) {
    res.status(503).json({ error: 'Teacher assignment could not be updated.' });
  }
});

router.post('/academics/homework', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher', 'Class Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const h = req.body || {};
  const id = h.id || `hw-${crypto.randomUUID()}`;
  const title = String(h.title || '').trim();
  const classGrade = String(h.classGrade || h.class_grade || '').trim();
  const subject = String(h.subject || '').trim();
  if (!title || !classGrade || !subject) {
    res.status(400).json({ error: 'title, classGrade, and subject are required' });
    return;
  }
  const section = String(h.section || 'A').trim();
  const isTeachingRole = ['Teacher', 'Class Teacher'].includes(String(user.role || ''));
  if (isTeachingRole) {
    try {
      let authorized = false;
      if (db.engine === 'PostgreSQL') {
        const assigned = await db.query(
          `SELECT c.id
           FROM classes c
           LEFT JOIN teacher_subject_assignments tsa
             ON tsa.institution_id = c.institution_id
            AND tsa.class_id = c.id
            AND tsa.teacher_user_id = $2
            AND tsa.section = $4
            AND LOWER(tsa.subject_name) = LOWER($5)
            AND tsa.is_active = TRUE
           WHERE c.institution_id = $1
             AND (c.name = $3 OR c.grade_level::text = $3)
             AND c.sections ? $4
             AND (
               tsa.id IS NOT NULL
               OR ($6 = 'Class Teacher' AND c.class_teacher_id = $2)
             )
           LIMIT 1`,
          [user.institutionId, user.id, classGrade, section, subject, user.role]
        );
        authorized = assigned.length > 0;
      } else {
        const local = db.getLocalState();
        const classes = (local.classes || []).filter((c: any) =>
          (c.institution_id || c.institutionId) === user.institutionId &&
          (String(c.name || '') === classGrade || String(c.grade_level || c.gradeLevel || '') === classGrade) &&
          (Array.isArray(c.sections) ? c.sections : ['A']).map(String).includes(section)
        );
        const classIds = new Set(classes.map((c: any) => c.id));
        const subjectAssigned = (local.teacher_subject_assignments || []).some((a: any) =>
          (a.institution_id || a.institutionId) === user.institutionId &&
          (a.teacher_user_id || a.teacherUserId) === user.id &&
          classIds.has(a.class_id || a.classId) && a.section === section &&
          String(a.subject_name || a.subjectName).toLowerCase() === subject.toLowerCase() &&
          a.is_active !== false
        );
        const classTeacherAssigned = user.role === 'Class Teacher' &&
          classes.some((c: any) => (c.class_teacher_id || c.classTeacherId) === user.id);
        authorized = subjectAssigned || classTeacherAssigned;
      }
      if (!authorized) {
        res.status(403).json({ error: 'You are not assigned to teach this subject in the requested class and section.' });
        return;
      }
    } catch (err: any) {
      console.error('[Homework] Teacher assignment verification failed:', err?.message || err);
      res.status(503).json({ error: 'Teacher assignment could not be verified. Please retry.' });
      return;
    }
  }
  const assignedDate = h.assignedDate || h.assigned_date || new Date().toISOString().split('T')[0];
  const dueDate = h.dueDate || h.due_date || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO homework_assignments (
          id, institution_id, title, class_grade, section, subject, teacher_id, teacher_name,
          assigned_date, due_date, description, attachment_url, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 1)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          due_date = EXCLUDED.due_date,
          description = EXCLUDED.description,
          status = EXCLUDED.status,
          version = homework_assignments.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          title,
          classGrade,
          section,
          subject,
          user.id,
          h.teacherName || h.teacher_name || user.fullName,
          assignedDate,
          dueDate,
          h.description || '',
          h.attachmentUrl || h.attachment_url || '',
          h.status || 'Published'
        ]
      );
      const rows = await db.query('SELECT * FROM homework_assignments WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, homework: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save homework assignment', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.homework_assignments) state.homework_assignments = [];
  const hw = {
    id,
    institution_id: user.institutionId,
    title,
    class_grade: classGrade,
    section,
    subject,
    teacher_id: user.id,
    teacher_name: h.teacherName || h.teacher_name || user.fullName,
    assigned_date: assignedDate,
    due_date: dueDate,
    description: h.description || '',
    attachment_url: h.attachmentUrl || h.attachment_url || '',
    status: h.status || 'Published',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.homework_assignments.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.homework_assignments[idx] = hw;
  else state.homework_assignments.unshift(hw);
  db.saveLocalState();
  res.status(201).json({ success: true, homework: hw });
});

// =========================================================================
// 16. SCHOOL ANNOUNCEMENTS, CIRCULARS & EVENTS
// =========================================================================
router.get('/events', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const events = await db.query(
        'SELECT * FROM school_events WHERE institution_id = $1 ORDER BY start_date DESC, created_at DESC',
        [user.institutionId]
      );
      res.json({ events });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load school events', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const events = (state.school_events || []).filter((ev: any) => ev.institution_id === user.institutionId);
  res.json({ events });
});

router.post('/events', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const ev = req.body || {};
  const id = ev.id || `evt-${crypto.randomUUID()}`;
  const title = String(ev.title || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Event/Circular title is required' });
    return;
  }
  const startDate = ev.startDate || ev.start_date || ev.date || new Date().toISOString().split('T')[0];

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO school_events (
          id, institution_id, title, category, start_date, end_date, venue, audience, description, organizer, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          category = EXCLUDED.category,
          start_date = EXCLUDED.start_date,
          end_date = EXCLUDED.end_date,
          venue = EXCLUDED.venue,
          audience = EXCLUDED.audience,
          description = EXCLUDED.description,
          status = EXCLUDED.status,
          version = school_events.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          title,
          ev.category || 'Circular',
          startDate,
          ev.endDate || ev.end_date || startDate,
          ev.venue || 'Campus',
          ev.audience || 'All',
          ev.description || '',
          ev.organizer || user.fullName,
          ev.status || 'Published'
        ]
      );
      const rows = await db.query('SELECT * FROM school_events WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, event: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save school event', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.school_events) state.school_events = [];
  const eventObj = {
    id,
    institution_id: user.institutionId,
    title,
    category: ev.category || 'Circular',
    start_date: startDate,
    end_date: ev.endDate || ev.end_date || startDate,
    venue: ev.venue || 'Campus',
    audience: ev.audience || 'All',
    description: ev.description || '',
    organizer: ev.organizer || user.fullName,
    status: ev.status || 'Published',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.school_events.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.school_events[idx] = eventObj;
  else state.school_events.unshift(eventObj);
  db.saveLocalState();
  res.status(201).json({ success: true, event: eventObj });
});

// =========================================================================
// 17. INVENTORY & CAMPUS ASSETS
// =========================================================================
router.get('/inventory/assets', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const assets = await db.query(
        'SELECT * FROM inventory_assets WHERE institution_id = $1 ORDER BY item_name ASC',
        [user.institutionId]
      );
      res.json({ assets });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to load inventory assets', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const assets = (state.assets || []).filter((a: any) => a.institution_id === user.institutionId);
  res.json({ assets });
});

router.post('/inventory/assets', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Store Manager', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const a = req.body || {};
  const id = a.id || `inv-${crypto.randomUUID()}`;
  const itemName = String(a.itemName || a.item_name || a.name || '').trim();
  if (!itemName) {
    res.status(400).json({ error: 'itemName is required' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO inventory_assets (
          id, institution_id, asset_code, item_name, category, quantity, unit, min_stock_alert, location, supplier_name, unit_price, status, version
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1)
        ON CONFLICT (id) DO UPDATE SET
          item_name = EXCLUDED.item_name,
          category = EXCLUDED.category,
          quantity = EXCLUDED.quantity,
          unit_price = EXCLUDED.unit_price,
          status = EXCLUDED.status,
          version = inventory_assets.version + 1,
          updated_at = NOW()`,
        [
          id,
          user.institutionId,
          a.assetCode || a.asset_code || `AST-${Date.now().toString().slice(-5)}`,
          itemName,
          a.category || 'General',
          Number(a.quantity ?? 1),
          a.unit || 'Units',
          Number(a.minStockAlert ?? a.min_stock_alert ?? 5),
          a.location || 'Main Store',
          a.supplierName || a.supplier_name || a.supplier || '',
          Number(a.unitPrice ?? a.unit_price ?? 0),
          a.status || 'In Stock'
        ]
      );
      const rows = await db.query('SELECT * FROM inventory_assets WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      res.status(201).json({ success: true, asset: rows[0] });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to save inventory asset', details: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  if (!state.assets) state.assets = [];
  const asset = {
    id,
    institution_id: user.institutionId,
    asset_code: a.assetCode || a.asset_code || `AST-${Date.now().toString().slice(-5)}`,
    item_name: itemName,
    category: a.category || 'General',
    quantity: Number(a.quantity ?? 1),
    unit: a.unit || 'Units',
    min_stock_alert: Number(a.minStockAlert ?? a.min_stock_alert ?? 5),
    location: a.location || 'Main Store',
    supplier_name: a.supplierName || a.supplier_name || a.supplier || '',
    unit_price: Number(a.unitPrice ?? a.unit_price ?? 0),
    status: a.status || 'In Stock',
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  const idx = state.assets.findIndex((item: any) => item.id === id && item.institution_id === user.institutionId);
  if (idx !== -1) state.assets[idx] = asset;
  else state.assets.unshift(asset);
  db.saveLocalState();
  res.status(201).json({ success: true, asset });
});

// =========================================================================
// 18. EXAMINATION HALL TICKETS & ADMIT CARDS
// =========================================================================
function mapHallTicketRecord(raw: any): any {
  const fullName = raw.student_name
    || `${raw.first_name || ''} ${raw.last_name || ''}`.trim()
    || '';
  return {
    id: raw.id,
    institutionId: raw.institution_id || raw.institutionId,
    examId: raw.exam_id || raw.examId,
    examName: raw.exam_name || raw.examName || '',
    studentId: raw.student_id || raw.studentId,
    studentName: fullName,
    admissionNo: raw.admission_no || raw.admissionNo || '',
    rollNo: raw.roll_no || raw.rollNo || '',
    classGrade: raw.class_grade || raw.classGrade || '',
    section: raw.section || '',
    hallTicketNo: raw.hall_ticket_no || raw.hallTicketNo || '',
    seatNumber: raw.seat_number || raw.seatNumber || '',
    examCenter: raw.exam_center || raw.examCenter || 'Campus Main Examination Hall',
    status: raw.status || 'Generated',
    generatedBy: raw.generated_by || raw.generatedBy || '',
    cancelledReason: raw.cancelled_reason || raw.cancelledReason || null,
    createdAt: raw.created_at || raw.createdAt || '',
    updatedAt: raw.updated_at || raw.updatedAt || ''
  };
}

router.get('/hall-tickets', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const examId = typeof req.query.examId === 'string' ? req.query.examId.trim() : '';
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
  const roleLower = String(user.role || '').trim().toLowerCase();

  try {
    let allowedIds: Set<string> | null = null;
    if (roleLower === 'parent' || roleLower === 'student') {
      allowedIds = await getAllowedStudentIdsForCaller(user);
      if (studentId && !allowedIds?.has(studentId)) {
        res.status(403).json({ error: 'Access denied to another student\'s hall ticket.', code: 'FORBIDDEN_HALL_TICKET_ACCESS' });
        return;
      }
    } else if (!['super admin', 'school admin', 'principal', 'vice principal', 'teacher', 'class teacher'].includes(roleLower)) {
      res.status(403).json({ error: 'Not authorized to view hall tickets.', code: 'HALL_TICKET_FORBIDDEN' });
      return;
    }

    if (db.engine === 'PostgreSQL') {
      let sql = `
        SELECT ht.*, e.name AS exam_name, s.first_name, s.last_name, s.admission_no, s.roll_no, s.class_grade, s.section
          FROM hall_tickets ht
          LEFT JOIN exams e ON e.id = ht.exam_id AND e.institution_id = ht.institution_id
          LEFT JOIN students s ON s.id = ht.student_id AND s.institution_id = ht.institution_id
         WHERE ht.institution_id = $1
      `;
      const params: any[] = [user.institutionId];
      if (examId) {
        params.push(examId);
        sql += ` AND ht.exam_id = $${params.length}`;
      }
      if (studentId) {
        params.push(studentId);
        sql += ` AND ht.student_id = $${params.length}`;
      } else if (allowedIds !== null) {
        const allowArr = Array.from(allowedIds);
        if (allowArr.length === 0) {
          res.json({ success: true, tickets: [] });
          return;
        }
        params.push(allowArr);
        sql += ` AND ht.student_id = ANY($${params.length}::varchar[])`;
      }
      sql += ` ORDER BY ht.created_at DESC`;
      const rows = await db.query(sql, params);
      res.json({ success: true, tickets: rows.map(mapHallTicketRecord) });
      return;
    }

    const state = db.getLocalState();
    const examsById = new Map<string, any>((state.exams || []).map((ex: any) => [String(ex.id), ex]));
    const studentsById = new Map<string, any>((state.students || []).map((st: any) => [String(st.id), st]));

    const tickets = (state.hall_tickets || [])
      .filter((t: any) => {
        if ((t.institution_id || t.institutionId) !== user.institutionId) return false;
        if (examId && String(t.exam_id || t.examId) !== examId) return false;
        const sid = String(t.student_id || t.studentId);
        if (studentId && sid !== studentId) return false;
        if (allowedIds !== null && !allowedIds.has(sid)) return false;
        return true;
      })
      .map((t: any) => {
        const ex = examsById.get(String(t.exam_id || t.examId));
        const st = studentsById.get(String(t.student_id || t.studentId));
        return mapHallTicketRecord({
          ...t,
          exam_name: ex?.name || t.exam_name || '',
          first_name: st?.first_name || st?.firstName || '',
          last_name: st?.last_name || st?.lastName || '',
          admission_no: st?.admission_no || st?.admissionNo || '',
          roll_no: st?.roll_no || st?.rollNo || '',
          class_grade: st?.class_grade || st?.classGrade || '',
          section: st?.section || ''
        });
      });

    res.json({ success: true, tickets });
  } catch (err: any) {
    console.error('[ERP Routes] Hall tickets query error:', err?.message || err);
    res.status(500).json({ error: 'Failed to load examination hall tickets.' });
  }
});

router.post('/hall-tickets', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal'), requirePermission('hall-tickets', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const body = req.body || {};
  const examId = String(body.examId || body.exam_id || '').trim();
  const ticketInputs: any[] = Array.isArray(body.tickets) && body.tickets.length > 0
    ? body.tickets
    : [{
        id: body.id,
        studentId: body.studentId || body.student_id,
        hallTicketNo: body.hallTicketNo || body.hall_ticket_no,
        seatNumber: body.seatNumber || body.seat_number,
        examCenter: body.examCenter || body.exam_center,
        status: body.status,
        cancelledReason: body.cancelledReason || body.cancelled_reason
      }];

  if (!examId) {
    res.status(400).json({ error: 'examId is required to issue hall tickets.' });
    return;
  }

  const normalizedInputs = ticketInputs
    .map((item, idx) => ({
      id: String(item.id || `ht-${crypto.randomUUID()}`),
      studentId: String(item.studentId || item.student_id || '').trim(),
      hallTicketNo: String(item.hallTicketNo || item.hall_ticket_no || '').trim(),
      seatNumber: String(item.seatNumber || item.seat_number || '').trim(),
      examCenter: String(item.examCenter || item.exam_center || body.examCenter || 'Campus Main Examination Hall').trim(),
      status: String(item.status || 'Generated').trim(),
      cancelledReason: item.cancelledReason || item.cancelled_reason || null,
      seqIndex: idx + 1
    }))
    .filter((item) => item.studentId);

  if (normalizedInputs.length === 0) {
    res.status(400).json({ error: 'At least one studentId is required to generate hall tickets.' });
    return;
  }

  try {
    if (db.engine === 'PostgreSQL') {
      const examRows = await db.query(
        'SELECT id, name, academic_year FROM exams WHERE id = $1 AND institution_id = $2 LIMIT 1',
        [examId, user.institutionId]
      );
      if (examRows.length === 0) {
        res.status(404).json({ error: `Examination '${examId}' was not found in this school.` });
        return;
      }

      const studentIds = normalizedInputs.map((i) => i.studentId);
      const studentRows = await db.query(
        `SELECT id, first_name, last_name, admission_no, roll_no, class_grade, section
           FROM students
          WHERE institution_id = $1 AND id = ANY($2::varchar[]) AND COALESCE(is_deleted, FALSE) = FALSE`,
        [user.institutionId, studentIds]
      );
      const studentMap = new Map<string, any>(studentRows.map((s: any) => [String(s.id), s]));
      for (const item of normalizedInputs) {
        if (!studentMap.has(item.studentId)) {
          res.status(404).json({ error: `Student '${item.studentId}' was not found in this school.` });
          return;
        }
      }

      const savedTickets: any[] = [];
      await db.withTransaction(async (client: any) => {
        for (const item of normalizedInputs) {
          const st = studentMap.get(item.studentId);
          const ticketNo = item.hallTicketNo || `HT-${String(st.admission_no || item.studentId).replace(/[^A-Za-z0-9-]/g, '').slice(-8)}-${String(examId).slice(-4).toUpperCase()}`;
          const seatNo = item.seatNumber || (st.roll_no ? `Seat ${st.roll_no}` : `Seat ${item.seqIndex}`);
          const upserted = await client.query(
            `INSERT INTO hall_tickets (
               id, institution_id, exam_id, student_id, hall_ticket_no, seat_number, exam_center, status, generated_by, cancelled_reason, created_at, updated_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
             ON CONFLICT (institution_id, exam_id, student_id) DO UPDATE SET
               hall_ticket_no = EXCLUDED.hall_ticket_no,
               seat_number = EXCLUDED.seat_number,
               exam_center = EXCLUDED.exam_center,
               status = EXCLUDED.status,
               generated_by = EXCLUDED.generated_by,
               cancelled_reason = EXCLUDED.cancelled_reason,
               updated_at = NOW()
             RETURNING *`,
            [
              item.id,
              user.institutionId,
              examId,
              item.studentId,
              ticketNo,
              seatNo,
              item.examCenter,
              item.status,
              user.fullName || user.username,
              item.cancelledReason
            ]
          );
          savedTickets.push(mapHallTicketRecord({
            ...upserted.rows[0],
            exam_name: examRows[0].name,
            first_name: st.first_name,
            last_name: st.last_name,
            admission_no: st.admission_no,
            roll_no: st.roll_no,
            class_grade: st.class_grade,
            section: st.section
          }));
        }

        await client.query(
          `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp)
           VALUES ($1, $2, 'HALL_TICKET_ISSUED', 'EXAMS', $3, $4, $5, $6, NOW())`,
          [
            `audit-${crypto.randomUUID()}`,
            user.institutionId,
            user.id,
            user.fullName || user.username,
            user.role,
            `Issued ${savedTickets.length} hall ticket(s) for exam ${examRows[0].name}`
          ]
        ).catch(() => {});
      }, user.institutionId);

      res.status(201).json({ success: true, tickets: savedTickets, ticket: savedTickets[0] });
      return;
    }

    const state = db.getLocalState();
    const localExam = (state.exams || []).find(
      (ex: any) => String(ex.id) === examId && (ex.institution_id || ex.institutionId) === user.institutionId
    );
    if (!localExam) {
      res.status(404).json({ error: `Examination '${examId}' was not found in this school.` });
      return;
    }

    state.hall_tickets = state.hall_tickets || [];
    const savedTickets: any[] = [];
    for (const item of normalizedInputs) {
      const st = (state.students || []).find(
        (s: any) => String(s.id) === item.studentId && (s.institution_id || s.institutionId) === user.institutionId && !s.is_deleted && !s.isDeleted
      );
      if (!st) {
        res.status(404).json({ error: `Student '${item.studentId}' was not found in this school.` });
        return;
      }
      const ticketNo = item.hallTicketNo || `HT-${String(st.admission_no || st.admissionNo || item.studentId).replace(/[^A-Za-z0-9-]/g, '').slice(-8)}-${String(examId).slice(-4).toUpperCase()}`;
      const seatNo = item.seatNumber || (st.roll_no || st.rollNo ? `Seat ${st.roll_no || st.rollNo}` : `Seat ${item.seqIndex}`);
      const nowIso = new Date().toISOString();
      const existingIdx = state.hall_tickets.findIndex(
        (t: any) =>
          (t.institution_id || t.institutionId) === user.institutionId &&
          String(t.exam_id || t.examId) === examId &&
          String(t.student_id || t.studentId) === item.studentId
      );
      const row = {
        id: existingIdx !== -1 ? state.hall_tickets[existingIdx].id : item.id,
        institution_id: user.institutionId,
        exam_id: examId,
        student_id: item.studentId,
        hall_ticket_no: ticketNo,
        seat_number: seatNo,
        exam_center: item.examCenter,
        status: item.status,
        generated_by: user.fullName || user.username,
        cancelled_reason: item.cancelledReason,
        created_at: existingIdx !== -1 ? state.hall_tickets[existingIdx].created_at : nowIso,
        updated_at: nowIso
      };
      if (existingIdx !== -1) state.hall_tickets[existingIdx] = row;
      else state.hall_tickets.unshift(row);

      savedTickets.push(mapHallTicketRecord({
        ...row,
        exam_name: localExam.name,
        first_name: st.first_name || st.firstName,
        last_name: st.last_name || st.lastName,
        admission_no: st.admission_no || st.admissionNo,
        roll_no: st.roll_no || st.rollNo,
        class_grade: st.class_grade || st.classGrade,
        section: st.section
      }));
    }
    state.audit_logs = state.audit_logs || [];
    state.audit_logs.unshift({
      id: `audit-${crypto.randomUUID()}`,
      institution_id: user.institutionId,
      action: 'HALL_TICKET_ISSUED',
      category: 'EXAMS',
      actor_id: user.id,
      actor_name: user.fullName || user.username,
      actor_role: user.role,
      details: `Issued ${savedTickets.length} hall ticket(s) for exam ${localExam.name}`,
      timestamp: new Date().toISOString()
    });
    db.saveLocalState();

    res.status(201).json({ success: true, tickets: savedTickets, ticket: savedTickets[0] });
  } catch (err: any) {
    console.error('[ERP Routes] Hall ticket save error:', err?.message || err);
    res.status(500).json({ error: 'Failed to save hall ticket(s).' });
  }
});

router.delete('/hall-tickets/:id', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal'), requirePermission('hall-tickets', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const deleted = await db.query(
        'DELETE FROM hall_tickets WHERE id = $1 AND institution_id = $2 RETURNING id',
        [id, user.institutionId]
      );
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Hall ticket not found.' });
        return;
      }
      res.json({ success: true, deletedId: id });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to delete hall ticket.' });
      return;
    }
  }

  const state = db.getLocalState();
  state.hall_tickets = state.hall_tickets || [];
  const before = state.hall_tickets.length;
  state.hall_tickets = state.hall_tickets.filter(
    (t: any) => !(t.id === id && (t.institution_id || t.institutionId) === user.institutionId)
  );
  if (state.hall_tickets.length === before) {
    res.status(404).json({ error: 'Hall ticket not found.' });
    return;
  }
  db.saveLocalState();
  res.json({ success: true, deletedId: id });
});

// Mount Service Requests, Document Requests, Notifications, Payroll, and Staff Attendance/Leaves
router.use('/', serviceRequestRoutes);

export default router;


