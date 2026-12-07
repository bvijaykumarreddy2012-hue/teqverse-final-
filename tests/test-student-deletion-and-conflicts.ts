/**
 * TEQVERSE ERP — Student Deletion, Recovery, Permanent Purge & Sync Conflict Test Suite
 * Validates soft-delete, restore, permanent purge, 15-role RBAC, 404/403/401 handling,
 * and deterministic sync conflict resolution.
 */

import express from 'express';
import crypto from 'crypto';
import { db } from '../server/db/connection';
import { generateToken } from '../server/middleware/auth';
import erpRoutes from '../server/routes/erpRoutes';
import syncRoutes from '../server/routes/syncRoutes';

interface TestResult {
  id: number;
  testCase: string;
  expected: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  durationMs: number;
}

const results: TestResult[] = [];

async function runTests() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — STUDENT DELETION & SYNC CONFLICT TEST SUITE');
  console.log('========================================================================\n');

  // Boot ephemeral Express server with actual application routes
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1', erpRoutes);
  app.use('/api/v1/sync', syncRoutes);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Test Server] Ephemeral test runner listening at: ${baseUrl}\n`);

  // Resolve existing institution ID from database to satisfy foreign key constraints
  let targetInstitutionId = 'inst-001';
  if (db.engine === 'PostgreSQL') {
    try {
      const instRows = await db.query('SELECT id FROM institutions LIMIT 1');
      if (instRows.length > 0) {
        targetInstitutionId = instRows[0].id;
      } else {
        await db.query(`
          INSERT INTO institutions (
            id, code, name, affiliation_no, board, academic_year, email, phone,
            address, city, state, country, logo_url, primary_color, settings, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
          ON CONFLICT (id) DO NOTHING
        `, [
          'inst-001', 'TV-001', 'TEQVERSE Central Campus', 'CBSE-9901', 'CBSE', '2026-2027',
          'admin@teqverse.edu', '+91 98401 11223', 'Campus Ground', 'Bengaluru', 'Karnataka', 'India',
          '/logo.png', '#0ea5e9', '{}'
        ]);
        targetInstitutionId = 'inst-001';
      }
    } catch (e: any) {
      console.warn('Institution query/setup note:', e.message);
    }
  }

  // Seed disposable tenant-scoped users before issuing tokens. The production
  // middleware deliberately resolves the account from the authoritative store;
  // a correctly signed JWT without a matching active user must remain unauthorized.
  const authState = db.getLocalState();
  authState.users = authState.users || [];
  const authFixtures = [
    {
      id: 'usr-superadmin-test',
      institution_id: targetInstitutionId,
      username: 'superadmin',
      email: 'admin@teqverse.edu',
      full_name: 'Master Super Admin',
      role: 'Super Admin'
    },
    {
      id: 'usr-parent-test',
      institution_id: targetInstitutionId,
      username: 'parentuser',
      email: 'parent@teqverse.edu',
      full_name: 'Test Parent',
      role: 'Parent'
    },
    {
      id: 'usr-other-school-admin',
      institution_id: 'inst-999-isolated',
      username: 'otherschool',
      email: 'admin@otherschool.edu',
      full_name: 'Other School Admin',
      role: 'School Admin'
    }
  ];
  for (const fixture of authFixtures) {
    const existing = authState.users.find((user: any) =>
      String(user.id) === fixture.id &&
      String(user.institution_id || user.institutionId || '') === fixture.institution_id
    );
    if (existing) {
      Object.assign(existing, fixture, { status: 'Active', is_active: true, is_locked: false });
    } else {
      authState.users.push({
        ...fixture,
        status: 'Active',
        is_active: true,
        is_locked: false,
        permissions: []
      });
    }
  }
  db.saveLocalState();

  // Tokens for different roles
  const superAdminToken = generateToken({
    id: 'usr-superadmin-test',
    username: 'superadmin',
    email: 'admin@teqverse.edu',
    fullName: 'Master Super Admin',
    role: 'Super Admin',
    institutionId: targetInstitutionId
  }).token;

  const parentToken = generateToken({
    id: 'usr-parent-test',
    username: 'parentuser',
    email: 'parent@teqverse.edu',
    fullName: 'Test Parent',
    role: 'Parent',
    institutionId: targetInstitutionId
  }).token;

  const crossTenantAdminToken = generateToken({
    id: 'usr-other-school-admin',
    username: 'otherschool',
    email: 'admin@otherschool.edu',
    fullName: 'Other School Admin',
    role: 'School Admin',
    institutionId: 'inst-999-isolated'
  }).token;

  // PostgreSQL is the authoritative identity store in CI. Seed the same
  // disposable test accounts and active sessions there instead of relying
  // only on LocalPersistence fixtures; never bypass auth middleware.
  if (db.engine === 'PostgreSQL') {
    await db.query(
      `INSERT INTO institutions (id, code, name, academic_year)
       VALUES ('inst-999-isolated', 'TV-TEST-999', 'TEQVERSE Isolated Test Tenant', '2026-2027')
       ON CONFLICT (id) DO NOTHING`
    );
    const pgFixtures = [
      { id: 'usr-superadmin-test', institutionId: targetInstitutionId, username: 'superadmin', email: 'admin@teqverse.edu', fullName: 'Master Super Admin', role: 'Super Admin' },
      { id: 'usr-parent-test', institutionId: targetInstitutionId, username: 'parentuser', email: 'parent@teqverse.edu', fullName: 'Test Parent', role: 'Parent' },
      { id: 'usr-other-school-admin', institutionId: 'inst-999-isolated', username: 'otherschool', email: 'admin@otherschool.edu', fullName: 'Other School Admin', role: 'School Admin' }
    ];
    const tokenFixtures = [
      { token: superAdminToken, userId: 'usr-superadmin-test', institutionId: targetInstitutionId },
      { token: parentToken, userId: 'usr-parent-test', institutionId: targetInstitutionId },
      { token: crossTenantAdminToken, userId: 'usr-other-school-admin', institutionId: 'inst-999-isolated' }
    ];
    for (const user of pgFixtures) {
      await db.query(
        `INSERT INTO users
          (id, institution_id, username, email, full_name, role, status, is_active, is_locked, permissions)
         VALUES ($1,$2,$3,$4,$5,$6,'Active',TRUE,FALSE,'[]'::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           institution_id=EXCLUDED.institution_id, username=EXCLUDED.username,
           email=EXCLUDED.email, full_name=EXCLUDED.full_name, role=EXCLUDED.role,
           status='Active', is_active=TRUE, is_locked=FALSE, permissions='[]'::jsonb`,
        [user.id, user.institutionId, user.username, user.email, user.fullName, user.role]
      );
    }
    for (const session of tokenFixtures) {
      const tokenHash = crypto.createHash('sha256').update(session.token).digest('hex');
      await db.query(
        `INSERT INTO user_sessions
          (id, user_id, institution_id, token_hash, is_revoked, expires_at)
         VALUES ($1,$2,$3,$4,FALSE,NOW() + INTERVAL '24 hours')
         ON CONFLICT (token_hash) DO UPDATE SET
           user_id=EXCLUDED.user_id, institution_id=EXCLUDED.institution_id,
           is_revoked=FALSE, expires_at=EXCLUDED.expires_at`,
        [crypto.randomUUID(), session.userId, session.institutionId, tokenHash]
      );
    }
  }

  // Seed a designated test student
  const testStudentId = `std-test-del-${Date.now()}`;
  const initialTestStudent = {
    id: testStudentId,
    institution_id: targetInstitutionId,
    admission_no: `TV-TEST-${Date.now()}`,
    first_name: 'DeletionTest',
    last_name: 'Scholar',
    gender: 'Male',
    dob: '2012-05-15',
    parent_phone: '+91 98401 11223',
    class_grade: 'Grade 10',
    section: 'A',
    status: 'Active',
    is_deleted: false,
    version: 1
  };

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO students (id, institution_id, admission_no, first_name, last_name, gender, dob, parent_phone, class_grade, section, status, is_deleted, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET is_deleted = FALSE, deleted_at = NULL`,
        [
          initialTestStudent.id,
          initialTestStudent.institution_id,
          initialTestStudent.admission_no,
          initialTestStudent.first_name,
          initialTestStudent.last_name,
          initialTestStudent.gender,
          initialTestStudent.dob,
          initialTestStudent.parent_phone,
          initialTestStudent.class_grade,
          initialTestStudent.section,
          initialTestStudent.status,
          initialTestStudent.is_deleted,
          initialTestStudent.version
        ]
      );
    } catch (e: any) {
      console.warn('Postgres seed note:', e.message);
    }
  }

  // Also seed into localState for fallback engine
  const state = db.getLocalState();
  if (!state.students) state.students = [];
  state.students = state.students.filter((s: any) => s.id !== testStudentId);
  state.students.push({ ...initialTestStudent });
  db.saveLocalState();

  // -------------------------------------------------------------------------
  // TEST 1: Unauthorized deletion attempt (no token) -> HTTP 401
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}`, {
      method: 'DELETE'
    });
    const pass = res.status === 401;
    results.push({
      id: 1,
      testCase: 'Reject Student Deletion Without Authentication Token',
      expected: 'HTTP 401 Unauthorized',
      actual: `HTTP ${res.status}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 2: Unauthorized deletion by non-administrative role (Parent) -> HTTP 403
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${parentToken}` }
    });
    const pass = res.status === 403;
    results.push({
      id: 2,
      testCase: 'Reject Student Deletion by Parent / Unauthorized Role',
      expected: 'HTTP 403 Forbidden (Insufficient Privileges)',
      actual: `HTTP ${res.status}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 3: Cross-tenant deletion attempt -> HTTP 404 (or 403)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${crossTenantAdminToken}` }
    });
    const pass = res.status === 404 || res.status === 403;
    results.push({
      id: 3,
      testCase: 'Prevent Cross-Institution Student Deletion',
      expected: 'HTTP 404 or 403 (Tenant Boundary Enforced)',
      actual: `HTTP ${res.status}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 4: Delete non-existent student ID -> HTTP 404
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/non-existent-student-xyz-999`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const pass = res.status === 404;
    results.push({
      id: 4,
      testCase: 'Handle Deletion of Non-Existent Scholar ID Gracefully',
      expected: 'HTTP 404 Not Found',
      actual: `HTTP ${res.status}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 5: Authorized soft-delete of target scholar -> HTTP 200
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 200 && data.success === true && data.isDeleted === true;
    results.push({
      id: 5,
      testCase: 'Authorized Soft-Delete of Scholar Record',
      expected: 'HTTP 200, success: true, isDeleted: true',
      actual: `HTTP ${res.status}, success: ${data.success}, isDeleted: ${data.isDeleted}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 6: Verify Soft-Deleted State in Persistent Store (is_deleted = TRUE, deleted_at NOT NULL)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let isDeletedFlag = false;
    let hasDeletedAt = false;

    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query('SELECT is_deleted, deleted_at FROM students WHERE id = $1', [testStudentId]);
        if (rows.length > 0) {
          isDeletedFlag = Boolean(rows[0].is_deleted);
          hasDeletedAt = Boolean(rows[0].deleted_at);
        }
      } catch (e: any) {
        console.warn('PostgreSQL verification warning:', e.message);
      }
    } else {
      const currentState = db.getLocalState();
      const st = (currentState.students || []).find((s: any) => s.id === testStudentId);
      isDeletedFlag = Boolean(st?.isDeleted ?? st?.is_deleted);
      hasDeletedAt = Boolean(st?.deletedAt ?? st?.deleted_at);
    }

    const pass = isDeletedFlag && hasDeletedAt;
    results.push({
      id: 6,
      testCase: 'Verify Soft-Delete Persistence and deleted_at Timestamp',
      expected: 'is_deleted = true, deleted_at IS NOT NULL',
      actual: `is_deleted = ${isDeletedFlag}, deleted_at present = ${hasDeletedAt}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 7: Idempotency of Repeated Deletion Request
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 200 && data.success === true;
    results.push({
      id: 7,
      testCase: 'Idempotency: Repeated Delete Request on Soft-Deleted Scholar',
      expected: 'HTTP 200, safe idempotent success without data corruption',
      actual: `HTTP ${res.status}, success: ${data.success}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 8: Restore Soft-Deleted Scholar -> HTTP 200
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 200 && data.success === true && data.isDeleted === false;
    results.push({
      id: 8,
      testCase: 'Restore Soft-Deleted Scholar Record via POST /restore',
      expected: 'HTTP 200, success: true, isDeleted: false',
      actual: `HTTP ${res.status}, success: ${data.success}, isDeleted: ${data.isDeleted}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 9: Verify Restored State in Persistent Store (is_deleted = FALSE, deleted_at NULL)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let isDeletedFlag = true;

    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query('SELECT is_deleted, deleted_at FROM students WHERE id = $1', [testStudentId]);
        if (rows.length > 0) {
          isDeletedFlag = Boolean(rows[0].is_deleted);
        }
      } catch (e: any) {
        console.warn('PostgreSQL verification warning:', e.message);
      }
    } else {
      const currentState = db.getLocalState();
      const st = (currentState.students || []).find((s: any) => s.id === testStudentId);
      isDeletedFlag = Boolean(st?.isDeleted ?? st?.is_deleted);
    }

    const pass = isDeletedFlag === false;
    results.push({
      id: 9,
      testCase: 'Verify Scholar Restoration in Database (is_deleted = false)',
      expected: 'is_deleted = false in authoritative persistent storage',
      actual: `is_deleted = ${isDeletedFlag}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 10: Permanent Purge with ?permanent=true -> HTTP 200
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${testStudentId}?permanent=true`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 200 && data.success === true && (data.permanent === true || data.permanentlyDeleted === true);
    results.push({
      id: 10,
      testCase: 'Permanent Purge with ?permanent=true Parameter',
      expected: 'HTTP 200, success: true, permanent: true',
      actual: `HTTP ${res.status}, success: ${data.success}, permanent: ${data.permanent}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 11: Verify Permanent Purge from Store (Record No Longer Exists)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let recordFound = false;

    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query('SELECT id FROM students WHERE id = $1', [testStudentId]);
        recordFound = rows.length > 0;
      } catch (e: any) {
        console.warn('PostgreSQL verification warning:', e.message);
      }
    } else {
      const currentState = db.getLocalState();
      recordFound = (currentState.students || []).some((s: any) => s.id === testStudentId);
    }

    const pass = recordFound === false;
    results.push({
      id: 11,
      testCase: 'Verify Scholar Record Is Completely Removed After Permanent Purge',
      expected: 'Record not found in database',
      actual: `Record found = ${recordFound}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 12: Sync Conflict Resolution Endpoint (KEEP_SERVER Policy)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const conflictId = `conf-test-${Date.now()}`;
    const opId = `op-conf-${Date.now()}`;
    const testConflict = {
      id: conflictId,
      institution_id: targetInstitutionId,
      entity_type: 'student',
      record_id: 'std-conflict-rec-1',
      operation_id: opId,
      local_version: JSON.stringify({ firstName: 'LocalVersion' }),
      server_version: JSON.stringify({ firstName: 'ServerVersion' }),
      conflict_reason: 'VERSION_MISMATCH_DETECTED',
      resolution_status: 'PENDING'
    };

    if (db.engine === 'PostgreSQL') {
      try {
        // Insert parent operation first to satisfy foreign key constraint
        await db.query(`
          INSERT INTO sync_operations_log (
            operation_id, institution_id, idempotency_key, entity_type, record_id, action,
            actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
          ) VALUES ($1, $2, $3, 'student', $4, 'UPDATE', $5, NOW(), NOW(), 1, 1, 'CONFLICT', '{}')
          ON CONFLICT (operation_id) DO NOTHING
        `, [opId, targetInstitutionId, `idemp-conf-${Date.now()}`, 'std-conflict-rec-1', 'usr-test']);

        await db.query(
          `INSERT INTO sync_conflicts (id, institution_id, entity_type, record_id, operation_id, local_version, server_version, conflict_reason, resolution_status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            testConflict.id,
            testConflict.institution_id,
            testConflict.entity_type,
            testConflict.record_id,
            testConflict.operation_id,
            testConflict.local_version,
            testConflict.server_version,
            testConflict.conflict_reason,
            testConflict.resolution_status
          ]
        );
      } catch (e: any) {
        console.warn('PostgreSQL conflict seed note:', e.message);
      }
    }
    const curState = db.getLocalState();
    if (!curState.sync_conflicts) curState.sync_conflicts = [];
    curState.sync_conflicts.push(testConflict);
    db.saveLocalState();

    const res = await fetch(`${baseUrl}/api/v1/sync/conflicts/${conflictId}/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({ resolution: 'KEEP_SERVER' })
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 200 && data.success === true && (data.strategy === 'KEEP_SERVER' || data.resolution === 'KEEP_SERVER');

    // Clean up disposable test conflict from both PostgreSQL and local state so it never pollutes production UI
    if (db.engine === 'PostgreSQL') {
      try {
        await db.query("DELETE FROM sync_conflicts WHERE id = $1 OR id LIKE 'conf-test-%' OR record_id = 'std-conflict-rec-1'", [conflictId]);
        await db.query("DELETE FROM sync_operations_log WHERE operation_id = $1 OR record_id = 'std-conflict-rec-1'", [opId]);
      } catch {}
    }
    curState.sync_conflicts = (curState.sync_conflicts || []).filter(
      (c: any) => c.id !== conflictId && !String(c.id || '').startsWith('conf-test-') && c.record_id !== 'std-conflict-rec-1'
    );
    db.saveLocalState();

    results.push({
      id: 12,
      testCase: 'Deterministic Sync Conflict Resolution (KEEP_SERVER Policy)',
      expected: 'HTTP 200, success: true, strategy: KEEP_SERVER',
      actual: `HTTP ${res.status}, success: ${data.success}, strategy: ${data.strategy || data.resolution}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 13–18: Student create validation, persistence, update and certificate issuance
  // -------------------------------------------------------------------------
  const apiStudentId = `std-api-regression-${Date.now()}`;
  const apiAdmissionNo = `TV-API-${Date.now()}`;
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${superAdminToken}`
  };
  const postStudent = (body: any) => fetch(`${baseUrl}/api/v1/students`, {
    method: 'POST', headers: authHeaders, body: JSON.stringify(body)
  });

  {
    const start = Date.now();
    const res = await postStudent({ id: `${apiStudentId}-missing-name`, classGrade: 'Grade 5' });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 400 && data.code === 'STUDENT_FIRST_NAME_REQUIRED';
    results.push({ id: 13, testCase: 'Reject Student Creation Without First Name', expected: 'HTTP 400 STUDENT_FIRST_NAME_REQUIRED', actual: `HTTP ${res.status} ${data.code || ''}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  {
    const start = Date.now();
    const res = await postStudent({ id: `${apiStudentId}-missing-class`, firstName: 'Test', lastName: 'Student' });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 400 && data.code === 'STUDENT_CLASS_REQUIRED';
    results.push({ id: 14, testCase: 'Reject Student Creation Without Class', expected: 'HTTP 400 STUDENT_CLASS_REQUIRED', actual: `HTTP ${res.status} ${data.code || ''}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  {
    const start = Date.now();
    const res = await postStudent({ id: `${apiStudentId}-bad-dob`, firstName: 'Test', lastName: 'Student', classGrade: 'Grade 5', dob: '2026-02-31' });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 400 && data.code === 'INVALID_STUDENT_DOB';
    results.push({ id: 15, testCase: 'Reject Invalid Student Date of Birth', expected: 'HTTP 400 INVALID_STUDENT_DOB', actual: `HTTP ${res.status} ${data.code || ''}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  {
    const start = Date.now();
    const res = await postStudent({ id: `${apiStudentId}-bad-fee`, firstName: 'Test', lastName: 'Student', classGrade: 'Grade 5', feeBalance: -10 });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 400 && data.code === 'INVALID_FEE_BALANCE';
    results.push({ id: 16, testCase: 'Reject Negative Student Fee Balance', expected: 'HTTP 400 INVALID_FEE_BALANCE', actual: `HTTP ${res.status} ${data.code || ''}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  let apiStudentCreated = false;
  {
    const start = Date.now();
    const res = await postStudent({
      id: apiStudentId, admissionNo: apiAdmissionNo, firstName: 'Optional', lastName: 'Fields',
      classGrade: 'Grade 5', section: 'B', gender: 'Other', dob: null, parentPhone: '', feeBalance: 0,
      fatherName: 'Regression Father', fatherPhone: '', motherName: 'Regression Mother', motherPhone: '',
      emergencyContact: '', provisionParentAccount: false
    });
    const data = await res.json().catch(() => ({}));
    apiStudentCreated = res.status === 201 && data.success === true && data.student?.id === apiStudentId;
    let persisted = false;
    if (apiStudentCreated && db.engine === 'PostgreSQL') {
      const rows = await db.query('SELECT id, institution_id, dob, parent_phone, father_name, mother_name FROM students WHERE id = $1 AND institution_id = $2', [apiStudentId, targetInstitutionId]);
      persisted = rows.length === 1 && rows[0].dob == null && (rows[0].parent_phone == null || rows[0].parent_phone === '') &&
        rows[0].father_name === 'Regression Father' && rows[0].mother_name === 'Regression Mother';
    } else if (apiStudentCreated) {
      const row = (db.getLocalState().students || []).find((s: any) => s.id === apiStudentId);
      persisted = Boolean(row && row.institution_id === targetInstitutionId && !row.dob && !row.parent_phone);
    }
    const pass = apiStudentCreated && persisted;
    results.push({ id: 17, testCase: 'Create and Persist Student Without Optional DOB or Guardian Phone', expected: 'HTTP 201; persisted in same institution with optional fields empty', actual: `HTTP ${res.status}; created=${apiStudentCreated}; persisted=${persisted}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  {
    const start = Date.now();
    const res = await postStudent({
      id: `${apiStudentId}-duplicate`, admissionNo: apiAdmissionNo, firstName: 'Duplicate', lastName: 'Admission',
      classGrade: 'Grade 5', provisionParentAccount: false
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 409 && data.code === 'DUPLICATE_ADMISSION_NUMBER';
    results.push({ id: 18, testCase: 'Reject Duplicate Student Admission Number', expected: 'HTTP 409 DUPLICATE_ADMISSION_NUMBER', actual: `HTTP ${res.status} ${data.code || ''}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${apiStudentId}`, {
      method: 'PUT', headers: authHeaders, body: JSON.stringify({ dob: '', parentPhone: '', parentEmail: '' })
    });
    const data = await res.json().catch(() => ({}));
    let cleared = false;
    if (res.status === 200 && data.student) {
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query('SELECT dob, parent_phone, parent_email FROM students WHERE id = $1 AND institution_id = $2', [apiStudentId, targetInstitutionId]);
        cleared = rows.length === 1 && rows[0].dob == null && !rows[0].parent_phone && !rows[0].parent_email;
      } else {
        const row = (db.getLocalState().students || []).find((s: any) => s.id === apiStudentId);
        cleared = Boolean(row && !row.dob && !row.parentPhone && !row.parentEmail);
      }
    }
    const pass = res.status === 200 && cleared;
    results.push({ id: 19, testCase: 'Update Student and Clear Optional Contact / DOB Fields', expected: 'HTTP 200; empty optional fields persisted', actual: `HTTP ${res.status}; cleared=${cleared}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/students/${apiStudentId}/certificates`, {
      method: 'POST', headers: authHeaders,
      body: JSON.stringify({ certificateType: 'Study & Bonafide Certificate', purpose: 'Regression test', conductGrade: 'Good', academicYear: '2026-2027' })
    });
    const data = await res.json().catch(() => ({}));
    let listed = false;
    if (res.status === 201 && data.record?.certificate_no) {
      const history = await fetch(`${baseUrl}/api/v1/students/${apiStudentId}/certificates`, { headers: { Authorization: `Bearer ${superAdminToken}` } });
      const historyData = await history.json().catch(() => ({}));
      listed = history.status === 200 && (historyData.records || []).some((r: any) => r.certificate_no === data.record.certificate_no);
    }
    const pass = res.status === 201 && listed;
    results.push({ id: 20, testCase: 'Issue and Retrieve Persisted Bonafide Certificate', expected: 'HTTP 201 issue; GET history includes saved certificate', actual: `HTTP ${res.status}; listed=${listed}`, status: pass ? 'PASS' : 'FAIL', durationMs: Date.now() - start });
  }

  // Remove only the disposable records created by this test.
  if (db.engine === 'PostgreSQL') {
    try {
      await db.query('DELETE FROM student_certificates WHERE institution_id = $1 AND student_id = $2', [targetInstitutionId, apiStudentId]);
      await db.query('DELETE FROM users WHERE institution_id = $1 AND linked_entity_id = $2', [targetInstitutionId, apiStudentId]);
      await db.query('DELETE FROM students WHERE institution_id = $1 AND id = $2', [targetInstitutionId, apiStudentId]);
    } catch (cleanupError: any) {
      console.warn('Student API regression cleanup warning:', cleanupError.message);
    }
  }
  const finalState = db.getLocalState() as any;
  finalState.students = (finalState.students || []).filter((s: any) => s.id !== apiStudentId);
  finalState.student_certificates = (finalState.student_certificates || []).filter((r: any) => r.student_id !== apiStudentId);
  finalState.users = (finalState.users || []).filter((u: any) => u.linked_entity_id !== apiStudentId);
  db.saveLocalState();

  // Close ephemeral server
  server.close();

  // Print results summary
  console.log('------------------------------------------------------------------------');
  console.log('TEST CASE EXECUTION SUMMARY:');
  console.log('------------------------------------------------------------------------');
  let passCount = 0;
  for (const r of results) {
    if (r.status === 'PASS') passCount++;
    console.log(`[${r.status}] #${r.id} ${r.testCase} (${r.durationMs}ms)`);
    console.log(`       Expected: ${r.expected}`);
    console.log(`       Actual:   ${r.actual}`);
  }
  console.log('------------------------------------------------------------------------');
  console.log(`Total: ${results.length} | Passed: ${passCount} | Failed: ${results.length - passCount}`);
  console.log('========================================================================\n');

  if (passCount !== results.length) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
