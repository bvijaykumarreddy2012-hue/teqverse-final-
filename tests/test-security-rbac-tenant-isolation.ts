/**
 * TEQVERSE School Management ERP — Real Server-Side Security, 15-Role RBAC,
 * Multi-Tenant Isolation & Cross-Platform Sync Verification Suite
 *
 * Exercises the actual Express routers (authRoutes, identityRoutes, erpRoutes,
 * syncRoutes, downloadRoutes), JWT middleware, client SyncEngine, and release artifacts
 * via live HTTP requests against an ephemeral server instance.
 * All disposable test records are cleaned up and local state is restored upon completion.
 */
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../src/services/permissionService';
import { UserRole } from '../src/types';
import { db } from '../server/db/connection';
import { generateToken } from '../server/middleware/auth';
import authRoutes from '../server/routes/authRoutes';
import identityRoutes from '../server/routes/identityRoutes';
import erpRoutes from '../server/routes/erpRoutes';
import syncRoutes from '../server/routes/syncRoutes';
import downloadRoutes from '../server/routes/downloadRoutes';
import { apiClient } from '../src/services/apiClient';
import { syncEngine } from '../src/services/syncEngine';

console.log('=========================================================================');
console.log('TEQVERSE ERP — REAL HTTP SECURITY, 15-ROLE RBAC & SYNC VERIFICATION SUITE');
console.log('=========================================================================\n');

let totalTests = 0;
let passedTests = 0;

async function runTest(name: string, fn: () => Promise<void> | void): Promise<void> {
  totalTests++;
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passedTests++;
  } catch (err: any) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    throw err;
  }
}

const ALL_15_ROLES: UserRole[] = [
  'Super Admin',
  'School Admin',
  'Principal',
  'Vice Principal',
  'Class Teacher',
  'Teacher',
  'Accountant',
  'Cashier',
  'HR/Staff Admin',
  'Librarian',
  'Transport Manager',
  'Hostel Warden',
  'Receptionist',
  'Student',
  'Parent'
] as UserRole[];

async function main() {
  // Platform-level identities must never inherit school ERP permissions.
  await runTest('Platform Owner and Developer are isolated from school-module RBAC', () => {
    for (const role of ['Platform Owner', 'Developer']) {
      assert.deepStrictEqual(DEFAULT_ROLE_PERMISSIONS[role], {}, `${role} must not receive a school-module default permission matrix`);
      for (const moduleKey of ['dashboard', 'students', 'fees', 'attendance', 'roles', 'audit-history']) {
        assert.strictEqual(hasPermission(role, moduleKey, 'view'), false, `${role} must be denied ${moduleKey}.view`);
        assert.strictEqual(hasPermission(role, moduleKey, 'edit'), false, `${role} must be denied ${moduleKey}.edit`);
      }
    }
  });

  // Snapshot local state before running disposable tests so we never pollute workspace or production DB
  const statePath = path.join(process.cwd(), 'data', 'local-central-db.json');
  const originalStateRaw = fs.existsSync(statePath) ? fs.readFileSync(statePath, 'utf-8') : null;
  const originalEngine = db.engine;
  db.engine = 'LocalPersistence';
  const originalMemorySnapshot = JSON.parse(JSON.stringify(db.getLocalState()));

  // Boot an ephemeral Express server mounting the real application routers
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/v1/identity', identityRoutes);
  app.use('/api/v1', erpRoutes);
  app.use('/api/v1/sync', syncRoutes);
  app.use('/api/downloads', downloadRoutes);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // Helper to issue signed JWT tokens for disposable test users in INST-ALPHA or INST-BETA
  function makeToken(role: string, institutionId = 'INST-ALPHA', userId?: string, username?: string): string {
    const uname = username || `${role.toLowerCase().replace(/\s+/g, '_')}_${institutionId.toLowerCase()}`;
    const id = userId || `disp-${role.toLowerCase().replace(/\s+/g, '-')}-${institutionId.toLowerCase()}`;
    const testState = db.getLocalState();
    testState.users = testState.users || [];
    if (!testState.users.some((entry: any) => String(entry.id) === id && String(entry.institution_id || entry.institutionId) === institutionId)) {
      testState.users.push({
        id,
        institution_id: institutionId,
        username: uname,
        email: `${uname}@teqverse.in`,
        full_name: `Disposable ${role} (${institutionId})`,
        role,
        status: 'Active',
        is_active: true,
        permissions: []
      });
    }
    return generateToken({
      id,
      institutionId,
      username: uname,
      email: `${uname}@teqverse.in`,
      role,
      fullName: `Disposable ${role} (${institutionId})`
    }).token;
  }

  async function apiReq(
    method: string,
    endpoint: string,
    token?: string | null,
    body?: any
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data };
  }

  try {
    // ---------------------------------------------------------------------------
    // SUITE 1: Fail-Closed Permission Matrix Across All 15 Roles
    // ---------------------------------------------------------------------------
    console.log('--- Suite 1: Fail-Closed 15-Role Permission Matrix ---');

    await runTest('1.1 Unknown role fails closed (returns false)', () => {
      assert.strictEqual(hasPermission('NonExistentRole' as UserRole, 'students', 'read'), false);
    });

    await runTest('1.2 Legacy Admin alias and unknown modules fail closed', () => {
      assert.strictEqual(hasPermission('Admin' as UserRole, 'students', 'view'), false);
      assert.strictEqual(hasPermission('Teacher', 'non_existent_module', 'view'), false);
      assert.strictEqual(hasPermission('Accountant', 'non_existent_module', 'create'), false);
    });

    await runTest('1.3 All 15 canonical ERP roles are defined in DEFAULT_ROLE_PERMISSIONS', () => {
      for (const role of ALL_15_ROLES) {
        assert.ok(
          DEFAULT_ROLE_PERMISSIONS[role],
          `Role '${role}' must exist in DEFAULT_ROLE_PERMISSIONS`
        );
      }
    });

    await runTest('1.4 School Admin is limited to school-level modules and custom grants are explicit', () => {
      assert.strictEqual(hasPermission('School Admin', 'students', 'create'), true);
      assert.strictEqual(hasPermission('School Admin', 'subscription-license', 'create'), false);
      assert.strictEqual(hasPermission('School Admin', 'subscription-license', 'view'), true);
      const customStore = {
        roles: [{ name: 'Limited Custom', permissions: [{ module: 'students', view: true }] }]
      } as any;
      assert.strictEqual(hasPermission(customStore, 'Limited Custom', 'students', 'view'), true);
      assert.strictEqual(hasPermission(customStore, 'Limited Custom', 'students', 'create'), false);
      assert.strictEqual(hasPermission(customStore, 'Limited Custom', 'fees', 'view'), false);
    });

    await runTest('1.5 Parent & Student roles are limited to the dedicated self-service portal', () => {
      for (const role of ['Student', 'Parent'] as UserRole[]) {
        assert.strictEqual(hasPermission(role, 'dashboard', 'view'), true);
        assert.strictEqual(hasPermission(role, 'parent-portal', 'view'), true);
        for (const moduleKey of ['students', 'attendance', 'timetable', 'exams', 'fees', 'fee-history', 'id-cards', 'classes', 'accounts', 'staff', 'payroll', 'settings']) {
          assert.strictEqual(hasPermission(role, moduleKey, 'view'), false, `${role} must use the scoped portal instead of the generic ${moduleKey} module`);
        }
        assert.strictEqual(hasPermission(role, 'parent-portal', 'create'), true);
        assert.strictEqual(hasPermission(role, 'parent-portal', 'delete'), false);
      }
    });

    await runTest('1.6 Teacher & Class Teacher roles can mark attendance and enter exam marks but cannot collect fees or manage payroll', () => {
      for (const role of ['Teacher', 'Class Teacher'] as UserRole[]) {
        assert.strictEqual(hasPermission(role, 'attendance', 'create'), true);
        assert.strictEqual(hasPermission(role, 'exams', 'update'), true);
        assert.strictEqual(hasPermission(role, 'fees', 'create'), false);
        assert.strictEqual(hasPermission(role, 'accounts', 'read'), false);
        assert.strictEqual(hasPermission(role, 'payroll', 'read'), false);
      }
    });

    await runTest('1.7 Accountant & Cashier roles can collect fees but cannot modify classes, exams, or system settings', () => {
      assert.strictEqual(hasPermission('Accountant', 'fees', 'create'), true);
      assert.strictEqual(hasPermission('Cashier', 'fees', 'create'), true);
      assert.strictEqual(hasPermission('Accountant', 'classes', 'create'), false);
      assert.strictEqual(hasPermission('Cashier', 'classes', 'create'), false);
      assert.strictEqual(hasPermission('Accountant', 'settings', 'update'), false);
      assert.strictEqual(hasPermission('Cashier', 'payroll', 'create'), false);
    });

    await runTest('1.8 Custom role permissions are explicit allow-lists and do not leak access across permission sets', () => {
      const store = {
        roles: [{
          name: 'Custom Admissions',
          institution_id: 'INST-ALPHA',
          permissions: [{ module: 'admissions', view: true, create: true }]
        }]
      } as any;
      assert.strictEqual(hasPermission(store, 'Custom Admissions', 'admissions', 'view'), true);
      assert.strictEqual(hasPermission(store, 'Custom Admissions', 'admissions', 'create'), true);
      assert.strictEqual(hasPermission(store, 'Custom Admissions', 'fees', 'view'), false);
    });

    // ---------------------------------------------------------------------------
    // SUITE 2: Real HTTP Server-Side RBAC & Privilege Escalation Prevention
    // ---------------------------------------------------------------------------
    console.log('\n--- Suite 2: Real HTTP Server-Side RBAC & Privilege Escalation ---');

    // Seed disposable users in local state for identity route tests
    const state = db.getLocalState();
    state.users.push(
      {
        id: 'disp-super-alpha',
        institution_id: 'INST-ALPHA',
        username: 'disp_super_alpha',
        full_name: 'Super Admin Alpha',
        role: 'Super Admin',
        account_status: 'ACTIVE',
        is_active: true
      },
      {
        id: 'disp-schooladmin-alpha',
        institution_id: 'INST-ALPHA',
        username: 'disp_schooladmin_alpha',
        full_name: 'School Admin Alpha',
        role: 'School Admin',
        account_status: 'ACTIVE',
        is_active: true
      },
      {
        id: 'disp-principal-alpha',
        institution_id: 'INST-ALPHA',
        username: 'disp_principal_alpha',
        full_name: 'Principal Alpha',
        role: 'Principal',
        account_status: 'ACTIVE',
        is_active: true
      },
      {
        id: 'disp-teacher-alpha',
        institution_id: 'INST-ALPHA',
        username: 'disp_teacher_alpha',
        full_name: 'Teacher Alpha',
        role: 'Teacher',
        account_status: 'ACTIVE',
        is_active: true
      }
    );

    await runTest('2.1 School Admin cannot assign Super Admin role via PUT /api/v1/identity/users/:id/role (HTTP 403)', async () => {
      const token = makeToken('School Admin', 'INST-ALPHA', 'disp-schooladmin-alpha', 'disp_schooladmin_alpha');
      const res = await apiReq('PUT', '/api/v1/identity/users/disp-teacher-alpha/role', token, {
        role: 'Super Admin'
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.code, 'FORBIDDEN_ROLE_ESCALATION');
    });

    await runTest('2.2 Actor cannot modify their own role via PUT /api/v1/identity/users/:id/role (HTTP 403)', async () => {
      const token = makeToken('School Admin', 'INST-ALPHA', 'disp-schooladmin-alpha', 'disp_schooladmin_alpha');
      const res = await apiReq('PUT', '/api/v1/identity/users/disp-schooladmin-alpha/role', token, {
        role: 'Principal'
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.code, 'FORBIDDEN_SELF_ELEVATION');
    });

    await runTest('2.3 Principal cannot modify a School Admin or Super Admin account via PUT /api/v1/identity/users/:id/role (HTTP 403)', async () => {
      const token = makeToken('Principal', 'INST-ALPHA', 'disp-principal-alpha', 'disp_principal_alpha');
      const res = await apiReq('PUT', '/api/v1/identity/users/disp-schooladmin-alpha/role', token, {
        role: 'Teacher'
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.code, 'FORBIDDEN_TARGET_ROLE');
    });

    await runTest('2.4 An explicitly assigned empty school role denies access instead of inheriting built-in permissions', async () => {
      const state = db.getLocalState();
      const originalRoles = state.roles;
      state.roles = [
        ...(Array.isArray(originalRoles) ? originalRoles : []),
        {
          id: 'disp-empty-teacher-role-alpha',
          institution_id: 'INST-ALPHA',
          name: 'Teacher',
          permissions: [],
          is_active: true
        }
      ];

      try {
        const teacherToken = makeToken('Teacher', 'INST-ALPHA');
        const denied = await apiReq('POST', '/api/v1/attendance/mark', teacherToken, {
          records: [{ studentId: 'stu-any', status: 'PRESENT' }]
        });
        assert.strictEqual(denied.status, 403);
        assert.strictEqual(denied.data.code, 'FORBIDDEN_ACTION');
      } finally {
        state.roles = originalRoles;
      }
    });

    await runTest('2.5 Principal cannot bypass granular delete or school-branding edit permissions', async () => {
      // Make the Principal role an explicit empty allow-list for this tenant.
      // Without this fixture the built-in Principal defaults include students.edit,
      // so restore correctly passes RBAC and then returns 404 for the absent test row.
      const state = db.getLocalState();
      const originalRoles = state.roles;
      state.roles = [
        ...(Array.isArray(originalRoles) ? originalRoles : []).filter((role: any) =>
          !(String(role.name || '').trim().toLowerCase() === 'principal' &&
            String(role.institution_id || role.institutionId || '') === 'INST-ALPHA')
        ),
        {
          id: 'disp-principal-empty-permissions-alpha',
          institution_id: 'INST-ALPHA',
          name: 'Principal',
          permissions: [],
          is_active: true
        }
      ];

      try {
        const principalToken = makeToken('Principal', 'INST-ALPHA', 'disp-principal-alpha', 'disp_principal_alpha');
        const deniedRequests = [
          ['DELETE', '/api/v1/students/disp-student-delete'],
          ['POST', '/api/v1/students/disp-student-restore/restore'],
          ['DELETE', '/api/v1/staff/disp-staff-delete'],
          ['DELETE', '/api/v1/classes/disp-class-delete'],
          ['DELETE', '/api/v1/exams/disp-exam-delete'],
          ['DELETE', '/api/v1/exam-marks/disp-exam-mark-delete'],
          ['PUT', '/api/v1/institution']
        ] as const;
        for (const [method, endpoint] of deniedRequests) {
          const response = await apiReq(method, endpoint, principalToken, method === 'PUT' ? { name: 'Must Not Update' } : undefined);
          assert.strictEqual(response.status, 403, `Principal must be denied ${method} ${endpoint} without the matching granular permission`);
          assert.strictEqual(response.data.code, 'FORBIDDEN_ACTION');
        }
      } finally {
        state.roles = originalRoles;
      }
    });

    await runTest('2.6 Principal cannot bypass granular delete permissions through offline sync', async () => {
      const originalRoles = [...state.roles];
      state.roles = state.roles.filter((role: any) => !(role.name === 'Principal' && role.institution_id === 'INST-ALPHA'));
      state.roles.push({
        id: 'disp-principal-empty-sync-permissions',
        institution_id: 'INST-ALPHA',
        name: 'Principal',
        permissions: [],
        is_active: true
      });

      try {
        const principalToken = makeToken('Principal', 'INST-ALPHA', 'disp-principal-alpha', 'disp_principal_alpha');
        const entityTypes = ['student', 'staff', 'class', 'exam', 'exam_mark'] as const;
        const operations = entityTypes.map((entityType) => ({
          operationId: `disp-sync-delete-${entityType}-${Date.now()}`,
          idempotencyKey: `disp-sync-delete-key-${entityType}-${Date.now()}`,
          entityType,
          action: 'DELETE' as const,
          recordId: `disp-sync-delete-record-${entityType}`,
          clientTimestamp: new Date().toISOString(),
          payload: {}
        }));

        const response = await apiReq('POST', '/api/v1/sync/push', principalToken, { operations });
        assert.strictEqual(response.status, 200, 'Sync should return a batch result when individual operations are denied');
        assert.ok(response.data.results, 'Sync response must include the batch results object');
        assert.strictEqual(response.data.results.rejected.length, entityTypes.length, 'Every protected delete must be rejected');
        assert.strictEqual(response.data.results.committed.length, 0, 'No protected delete may be committed');
        for (const rejected of response.data.results.rejected) {
          assert.strictEqual(rejected.code, 'FORBIDDEN_ACTION');
          assert.strictEqual(rejected.action, 'delete');
        }
      } finally {
        state.roles = originalRoles;
      }
    });

    await runTest('2.7 Every offline sync write is checked against the tenant role permission matrix', async () => {
      const cases = [
        { role: 'Teacher', entityType: 'fee_payment', action: 'CREATE', payload: { studentId: 'disp-student' } },
        { role: 'Accountant', entityType: 'exam', action: 'CREATE', payload: {} },
        { role: 'Cashier', entityType: 'staff', action: 'CREATE', payload: {} },
        { role: 'Librarian', entityType: 'student', action: 'UPDATE', payload: {} },
        { role: 'Student', entityType: 'student', action: 'UPDATE', payload: {} },
        { role: 'Parent', entityType: 'fee_payment', action: 'CREATE', payload: { studentId: 'disp-student' } },
        { role: 'Parent', entityType: 'support_ticket', action: 'CREATE', payload: { studentId: 'not-linked-to-parent' } }
      ];
      for (const item of cases) {
        const token = makeToken(item.role, 'INST-ALPHA');
        const suffix = crypto.randomUUID();
        const response = await apiReq('POST', '/api/v1/sync/push', token, {
          operations: [{
            operationId: `disp-rbac-${suffix}`,
            idempotencyKey: `disp-rbac-key-${suffix}`,
            entityType: item.entityType,
            action: item.action,
            recordId: `disp-rbac-record-${suffix}`,
            clientTimestamp: new Date().toISOString(),
            payload: item.payload
          }]
        });
        assert.strictEqual(response.status, 200, `${item.role} sync batch should return a per-operation decision`);
        assert.strictEqual(response.data.results.committed.length, 0, `${item.role} must not commit ${item.entityType}:${item.action}`);
        assert.strictEqual(response.data.results.rejected.length, 1, `${item.role} write must be rejected`);
        assert.ok(
          ['FORBIDDEN_ACTION', 'PORTAL_WRITE_RESTRICTED', 'PORTAL_STUDENT_LINK_REQUIRED'].includes(response.data.results.rejected[0].code),
          `Unexpected rejection code for ${item.role}: ${response.data.results.rejected[0].code}`
        );
      }
    });

    await runTest('2.8 Unauthorized roles are blocked server-side across protected ERP endpoints (HTTP 403)', async () => {
      // Teacher cannot collect fees
      const teacherToken = makeToken('Teacher', 'INST-ALPHA');
      const feeRes = await apiReq('POST', '/api/v1/fees/collect', teacherToken, {
        studentId: 'stu-any',
        amountPaid: 1000
      });
      assert.strictEqual(feeRes.status, 403);

      // Cashier has the explicit fees:create permission and must be allowed by the HTTP role guard.
      const cashierToken = makeToken('Cashier', 'INST-ALPHA');
      const cashierFeeRes = await apiReq('POST', '/api/v1/fees/collect', cashierToken, {
        amountPaid: 100,
        receiptNo: `REC-CASHIER-${Date.now()}`
      });
      assert.strictEqual(cashierFeeRes.status, 201, 'Cashier must be allowed to collect fees when fees:create is granted');

      // Accountant cannot mark attendance or create exams
      const accountantToken = makeToken('Accountant', 'INST-ALPHA');
      const attRes = await apiReq('POST', '/api/v1/attendance/mark', accountantToken, {
        records: [{ studentId: 'stu-any', status: 'PRESENT' }]
      });
      assert.strictEqual(attRes.status, 403);

      const examRes = await apiReq('POST', '/api/v1/exams', accountantToken, {
        name: 'Unauthorized Exam'
      });
      assert.strictEqual(examRes.status, 403);

      // Student, Parent, Librarian, Transport Manager, Hostel Warden cannot create students or staff
      for (const role of ['Student', 'Parent', 'Librarian', 'Transport Manager', 'Hostel Warden']) {
        const tok = makeToken(role, 'INST-ALPHA');
        const stuRes = await apiReq('POST', '/api/v1/students', tok, {
          firstName: 'Blocked',
          lastName: 'User'
        });
        assert.strictEqual(stuRes.status, 403, `Role ${role} must be denied POST /api/v1/students`);

        const staffRes = await apiReq('POST', '/api/v1/staff', tok, {
          name: 'Blocked Staff'
        });
        assert.strictEqual(staffRes.status, 403, `Role ${role} must be denied POST /api/v1/staff`);
      }
    });

    // ---------------------------------------------------------------------------
    // SUITE 3: Multi-Institution Tenant Isolation, Integrity & Idempotency
    // ---------------------------------------------------------------------------
    console.log('\n--- Suite 3: Multi-Institution Tenant Isolation & Data Integrity ---');

    const alphaAdminToken = makeToken('School Admin', 'INST-ALPHA', 'disp-schooladmin-alpha', 'disp_schooladmin_alpha');
    const betaAdminToken = makeToken('School Admin', 'INST-BETA', 'disp-schooladmin-beta', 'disp_schooladmin_beta');
    const alphaStudentId = `stu-alpha-${Date.now()}`;
    const betaStudentId = `stu-beta-${Date.now()}`;

    await runTest('3.1 Create disposable students in INST-ALPHA and INST-BETA and verify strict tenant isolation on GET /api/v1/students', async () => {
      const createAlpha = await apiReq('POST', '/api/v1/students', alphaAdminToken, {
        id: alphaStudentId,
        admissionNo: `ALPHA-${Date.now()}`,
        firstName: 'Aarav',
        lastName: 'Alpha',
        classGrade: '10',
        section: 'A',
        feeBalance: 25000
      });
      assert.strictEqual(createAlpha.status, 201);

      const createBeta = await apiReq('POST', '/api/v1/students', betaAdminToken, {
        id: betaStudentId,
        admissionNo: `BETA-${Date.now()}`,
        firstName: 'Bhavya',
        lastName: 'Beta',
        classGrade: '10',
        section: 'B',
        feeBalance: 30000
      });
      assert.strictEqual(createBeta.status, 201);

      const listAlpha = await apiReq('GET', '/api/v1/students', alphaAdminToken);
      assert.strictEqual(listAlpha.status, 200);
      assert.ok(listAlpha.data.students.some((s: any) => s.id === alphaStudentId));
      assert.ok(!listAlpha.data.students.some((s: any) => s.id === betaStudentId), 'INST-ALPHA must never see INST-BETA students');

      const listBeta = await apiReq('GET', '/api/v1/students', betaAdminToken);
      assert.strictEqual(listBeta.status, 200);
      assert.ok(listBeta.data.students.some((s: any) => s.id === betaStudentId));
      assert.ok(!listBeta.data.students.some((s: any) => s.id === alphaStudentId), 'INST-BETA must never see INST-ALPHA students');
    });

    await runTest('3.2 Cross-institution ID collision on POST /api/v1/students is rejected with HTTP 403 TENANT_VIOLATION', async () => {
      const collisionRes = await apiReq('POST', '/api/v1/students', betaAdminToken, {
        id: alphaStudentId,
        admissionNo: `BETA-COLLISION-${Date.now()}`,
        firstName: 'Hijacked',
        lastName: 'Student',
        classGrade: '10',
        section: 'B',
        feeBalance: 0
      });
      assert.strictEqual(collisionRes.status, 403);
      assert.strictEqual(collisionRes.data.code, 'TENANT_VIOLATION');

      // Verify original INST-ALPHA student was not modified
      const listAlpha = await apiReq('GET', '/api/v1/students', alphaAdminToken);
      const original = listAlpha.data.students.find((s: any) => s.id === alphaStudentId);
      assert.strictEqual(original.firstName, 'Aarav');
    });

    await runTest('3.3 Cross-institution attendance marking and fee collection are rejected with HTTP 403', async () => {
      const attCross = await apiReq('POST', '/api/v1/attendance/mark', betaAdminToken, {
        records: [{ studentId: alphaStudentId, status: 'ABSENT', date: '2026-10-24' }]
      });
      assert.strictEqual(attCross.status, 403);
      assert.strictEqual(attCross.data.code, 'TENANT_VIOLATION');

      const feeCross = await apiReq('POST', '/api/v1/fees/collect', betaAdminToken, {
        studentId: alphaStudentId,
        amountPaid: 5000,
        receiptNo: 'REC-CROSS-001'
      });
      assert.strictEqual(feeCross.status, 403);
      assert.strictEqual(feeCross.data.code, 'TENANT_VIOLATION');
    });

    await runTest('3.4 Duplicate fee payment submission with same receiptNo is idempotent and deducts fee_balance only once', async () => {
      const receiptNo = `REC-ALPHA-${Date.now()}`;
      const pay1 = await apiReq('POST', '/api/v1/fees/collect', alphaAdminToken, {
        studentId: alphaStudentId,
        studentName: 'Aarav Alpha',
        amountPaid: 5000,
        paymentMode: 'UPI',
        receiptNo
      });
      assert.strictEqual(pay1.status, 201);
      assert.ok(!pay1.data.idempotentReplay);

      // Submit exact same receipt a second time
      const pay2 = await apiReq('POST', '/api/v1/fees/collect', alphaAdminToken, {
        studentId: alphaStudentId,
        studentName: 'Aarav Alpha',
        amountPaid: 5000,
        paymentMode: 'UPI',
        receiptNo
      });
      assert.strictEqual(pay2.status, 200);
      assert.strictEqual(pay2.data.idempotentReplay, true);

      // Verify student fee_balance was deducted once (25000 - 5000 = 20000, not 15000)
      const listAlpha = await apiReq('GET', '/api/v1/students', alphaAdminToken);
      const student = listAlpha.data.students.find((s: any) => s.id === alphaStudentId);
      assert.strictEqual(Number(student.feeBalance), 20000);
    });

    await runTest('3.5 Invalid foreign key / cross-tenant exam marks entry is rejected with HTTP 403', async () => {
      const alphaExamId = `exam-alpha-${Date.now()}`;
      const createExam = await apiReq('POST', '/api/v1/exams', alphaAdminToken, {
        id: alphaExamId,
        name: 'Alpha Midterm 2026',
        academicYear: '2025-2026'
      });
      assert.strictEqual(createExam.status, 201);

      // Try to enter marks for Beta's student in Alpha's exam
      const crossMark = await apiReq('POST', '/api/v1/exam-marks', alphaAdminToken, {
        examId: alphaExamId,
        studentId: betaStudentId,
        subjectId: 'Mathematics',
        marksObtained: 95
      });
      assert.strictEqual(crossMark.status, 403);
      assert.strictEqual(crossMark.data.code, 'TENANT_OR_INTEGRITY_VIOLATION');
    });

    // ---------------------------------------------------------------------------
    // SUITE 4: Authenticated Cross-Platform Sync (Web, Android, Windows)
    // ---------------------------------------------------------------------------
    console.log('\n--- Suite 4: Authenticated Cross-Platform Sync & Conflict Quarantine ---');

    const syncStudentId = `stu-sync-web-${Date.now()}`;
    const syncReceiptNo = `REC-WIN-${Date.now()}`;

    await runTest('4.1 Sync downloads contain only modules granted to each institutional role', async () => {
      const cashierToken = makeToken('Cashier', 'INST-ALPHA');
      const cashierPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', cashierToken);
      assert.strictEqual(cashierPull.status, 200);
      assert.deepStrictEqual(cashierPull.data.delta.staff, [], 'Cashier must not download staff records');
      assert.deepStrictEqual(cashierPull.data.delta.payrollRecords, [], 'Cashier must not download payroll records');
      assert.deepStrictEqual(cashierPull.data.delta.permissionSettings, [], 'Cashier must not download role/permission configuration');

      const accountantToken = makeToken('Accountant', 'INST-ALPHA');
      const accountantPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', accountantToken);
      assert.strictEqual(accountantPull.status, 200);
      assert.deepStrictEqual(accountantPull.data.delta.staff, [], 'Accountant must not download staff directory records');
      assert.deepStrictEqual(accountantPull.data.delta.classes, [], 'Accountant must not download class configuration');
      assert.deepStrictEqual(accountantPull.data.delta.exams, [], 'Accountant must not download exam configuration');

      const staffToken = makeToken('Staff', 'INST-ALPHA');
      const staffPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', staffToken);
      assert.strictEqual(staffPull.status, 200);
      assert.deepStrictEqual(staffPull.data.delta.attendance, [], 'Staff self-service must not download student attendance records');
      const ownStaffUserId = 'disp-staff-inst-alpha';
      for (const payroll of staffPull.data.delta.payrollRecords) {
        const ownerId = payroll.staff_id || payroll.staffId || payroll.employee_id || payroll.employeeId || payroll.user_id || payroll.userId;
        assert.strictEqual(String(ownerId), ownStaffUserId, 'Staff may only download their own payroll record');
      }
      for (const ticket of staffPull.data.delta.supportTickets) {
        const ownerId = ticket.requester_id || ticket.requesterId || ticket.created_by || ticket.createdBy || ticket.created_by_id || ticket.user_id || ticket.userId || ticket.staff_id || ticket.staffId;
        assert.strictEqual(String(ownerId), ownStaffUserId, 'Staff may only download their own support tickets');
      }
    });

    await runTest('4.2 Create student on Web via POST /api/v1/sync/push and verify it appears on Windows and Android delta pulls', async () => {
      const pushRes = await apiReq('POST', '/api/v1/sync/push', alphaAdminToken, {
        operations: [
          {
            operationId: `op-web-create-${Date.now()}`,
            idempotencyKey: `idemp-web-create-${syncStudentId}`,
            entityType: 'student',
            action: 'CREATE',
            recordId: syncStudentId,
            expectedVersion: 1,
            clientTimestamp: new Date().toISOString(),
            payload: {
              id: syncStudentId,
              admissionNo: 'WEB-SYNC-101',
              firstName: 'Vikram',
              lastName: 'WebCreated',
              classGrade: '9',
              section: 'A',
              feeBalance: 18000
            }
          }
        ]
      });
      assert.strictEqual(pushRes.status, 200);
      assert.strictEqual(pushRes.data.results.committed.length, 1);
      assert.strictEqual(pushRes.data.results.committed[0].version, 1);

      // Windows client pulls delta
      const winPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', alphaAdminToken);
      assert.strictEqual(winPull.status, 200);
      const winStudent = winPull.data.delta.students.find((s: any) => s.id === syncStudentId);
      assert.ok(winStudent, 'Student created on Web must appear on Windows delta pull');
      assert.strictEqual(winStudent.firstName, 'Vikram');

      // Android client pulls delta
      const androidPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', alphaAdminToken);
      assert.strictEqual(androidPull.status, 200);
      const androidStudent = androidPull.data.delta.students.find((s: any) => s.id === syncStudentId);
      assert.ok(androidStudent, 'Student created on Web must appear on Android delta pull');

      // INST-BETA client must NOT receive INST-ALPHA student in delta pull
      const betaPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', betaAdminToken);
      assert.ok(!betaPull.data.delta.students.some((s: any) => s.id === syncStudentId));
    });

    await runTest('4.2 Update student on Android via POST /api/v1/sync/push and verify change reaches Web and Windows at version 2', async () => {
      const updateRes = await apiReq('POST', '/api/v1/sync/push', alphaAdminToken, {
        operations: [
          {
            operationId: `op-android-update-${Date.now()}`,
            idempotencyKey: `idemp-android-update-${syncStudentId}`,
            entityType: 'student',
            action: 'UPDATE',
            recordId: syncStudentId,
            expectedVersion: 1,
            clientTimestamp: new Date().toISOString(),
            payload: {
              id: syncStudentId,
              firstName: 'Vikram',
              lastName: 'AndroidUpdated',
              classGrade: '9',
              section: 'B',
              feeBalance: 18000
            }
          }
        ]
      });
      assert.strictEqual(updateRes.status, 200);
      assert.strictEqual(updateRes.data.results.committed[0].version, 2);

      const webPull = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', alphaAdminToken);
      const updatedStudent = webPull.data.delta.students.find((s: any) => s.id === syncStudentId);
      assert.strictEqual(updatedStudent.lastName, 'AndroidUpdated');
      assert.strictEqual(updatedStudent.section, 'B');
      assert.strictEqual(updatedStudent.version, 2);
    });

    await runTest('4.3 Create fee payment on Windows via POST /api/v1/sync/push and verify idempotent propagation without duplicate deduction', async () => {
      const paymentRecordId = `pay-win-${Date.now()}`;
      const opPayload = {
        operationId: `op-win-fee-${Date.now()}`,
        idempotencyKey: `idemp-win-fee-${paymentRecordId}`,
        entityType: 'fee_payment',
        action: 'CREATE',
        recordId: paymentRecordId,
        expectedVersion: 1,
        clientTimestamp: new Date().toISOString(),
        payload: {
          studentId: syncStudentId,
          studentName: 'Vikram AndroidUpdated',
          admissionNo: 'WEB-SYNC-101',
          classGrade: '9',
          amountPaid: 3000,
          paymentMode: 'Cash',
          receiptNo: syncReceiptNo
        }
      };

      const push1 = await apiReq('POST', '/api/v1/sync/push', alphaAdminToken, { operations: [opPayload] });
      assert.strictEqual(push1.status, 200);
      assert.strictEqual(push1.data.results.committed[0].status, 'COMMITTED');

      // Replay with same idempotencyKey AND replay with different idempotencyKey but same receiptNo
      const push2 = await apiReq('POST', '/api/v1/sync/push', alphaAdminToken, { operations: [opPayload] });
      assert.strictEqual(push2.data.results.duplicatesSkipped.length, 1);

      const push3 = await apiReq('POST', '/api/v1/sync/push', alphaAdminToken, {
        operations: [
          {
            ...opPayload,
            operationId: `op-win-fee-retry-${Date.now()}`,
            idempotencyKey: `idemp-win-fee-retry-${Date.now()}`
          }
        ]
      });
      assert.strictEqual(push3.data.results.duplicatesSkipped.length, 1);

      // Verify fee_balance deducted once: 18000 - 3000 = 15000
      const pullRes = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', alphaAdminToken);
      const studentAfterFee = pullRes.data.delta.students.find((s: any) => s.id === syncStudentId);
      assert.strictEqual(Number(studentAfterFee.feeBalance), 15000);
    });

    await runTest('4.4 Stale version update is quarantined in sync_conflicts and resolved via POST /api/v1/sync/conflicts/:id/resolve', async () => {
      // Server student is at version 2; send update expecting version 1
      const staleOpId = `op-stale-${Date.now()}`;
      const conflictPush = await apiReq('POST', '/api/v1/sync/push', alphaAdminToken, {
        operations: [
          {
            operationId: staleOpId,
            idempotencyKey: `idemp-stale-${Date.now()}`,
            entityType: 'student',
            action: 'UPDATE',
            recordId: syncStudentId,
            expectedVersion: 1,
            clientTimestamp: new Date().toISOString(),
            payload: {
              id: syncStudentId,
              firstName: 'Vikram',
              lastName: 'ConflictResolvedName',
              classGrade: '9',
              section: 'C'
            }
          }
        ]
      });
      assert.strictEqual(conflictPush.status, 200);
      assert.strictEqual(conflictPush.data.results.conflicts.length, 1);
      const conflictId = conflictPush.data.results.conflicts[0].conflictId;

      // Cross-tenant admin (INST-BETA) cannot resolve INST-ALPHA's conflict (HTTP 404)
      const betaResolve = await apiReq(
        'POST',
        `/api/v1/sync/conflicts/${conflictId}/resolve`,
        betaAdminToken,
        { resolution: 'APPLY_LOCAL' }
      );
      assert.strictEqual(betaResolve.status, 404);

      // INST-ALPHA admin resolves with APPLY_LOCAL
      const alphaResolve = await apiReq(
        'POST',
        `/api/v1/sync/conflicts/${conflictId}/resolve`,
        alphaAdminToken,
        { resolution: 'APPLY_LOCAL' }
      );
      assert.strictEqual(alphaResolve.status, 200);
      assert.strictEqual(alphaResolve.data.success, true);

      // Verify local version was applied to student
      const pullAfterResolve = await apiReq('GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', alphaAdminToken);
      const resolvedStudent = pullAfterResolve.data.delta.students.find((s: any) => s.id === syncStudentId);
      assert.strictEqual(resolvedStudent.lastName, 'ConflictResolvedName');
      assert.strictEqual(resolvedStudent.section, 'C');
    });

    await runTest('4.5 Expired token and unauthenticated sync attempts are rejected with HTTP 401', async () => {
      const unauthPull = await apiReq('GET', '/api/v1/sync/pull');
      assert.strictEqual(unauthPull.status, 401);
      assert.strictEqual(unauthPull.data.code, 'AUTH_REQUIRED');

      const secret = process.env.JWT_SECRET || 'TEQVERSE_ENTERPRISE_ERP_OFFLINE_SECRET_KEY_2026';
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const body = Buffer.from(
        JSON.stringify({
          id: 'disp-expired',
          institutionId: 'INST-ALPHA',
          username: 'expired_user',
          email: 'expired@teqverse.in',
          role: 'School Admin',
          fullName: 'Expired Admin',
          sessionId: 'sess-expired',
          exp: Math.floor(Date.now() / 1000) - 60
        })
      ).toString('base64url');
      const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
      const expiredToken = `${header}.${body}.${sig}`;

      const expiredPush = await apiReq('POST', '/api/v1/sync/push', expiredToken, {
        operations: []
      });
      assert.strictEqual(expiredPush.status, 401);
      assert.strictEqual(expiredPush.data.code, 'INVALID_TOKEN');
    });

    await runTest('4.6 Client SyncEngine never reports success: true when push operations are rejected or quarantined', async () => {
      // Point apiClient to our test server and set a Teacher token (who cannot push fee_payment)
      const teacherToken = makeToken('Teacher', 'INST-ALPHA');
      apiClient.setToken(teacherToken);

      // Monkey-patch apiClient.checkCloudHealth and base URL for this test
      const origCheckHealth = apiClient.checkCloudHealth.bind(apiClient);
      const origPost = apiClient.post.bind(apiClient);
      const origGet = apiClient.get.bind(apiClient);

      apiClient.checkCloudHealth = async () => ({
        isOnline: true,
        isLocalStandalone: false,
        latencyMs: 5,
        engine: 'PostgreSQL',
        version: '1.0.1'
      });
      apiClient.post = async (endpoint: string, body: any) => {
        const res = await apiReq('POST', endpoint, apiClient.getToken(), body);
        return {
          status: res.status,
          data: res.status < 400 ? res.data : undefined,
          error: res.status >= 400 ? res.data?.error || 'HTTP Error' : undefined
        };
      };
      apiClient.get = async (endpoint: string) => {
        const res = await apiReq('GET', endpoint, apiClient.getToken());
        return {
          status: res.status,
          data: res.status < 400 ? res.data : undefined,
          error: res.status >= 400 ? res.data?.error || 'HTTP Error' : undefined
        };
      };

      try {
        syncEngine.clearOutbox();
        syncEngine.clearConflicts();

        // Enqueue an unauthorized fee_payment as Teacher
        syncEngine.enqueueOperation('fee_payment', 'CREATE', `pay-unauth-${Date.now()}`, {
          studentId: alphaStudentId,
          amountPaid: 1000
        });

        const syncRes = await syncEngine.triggerSync(false);
        assert.strictEqual(
          syncRes.success,
          false,
          'SyncEngine.triggerSync must return success: false when an operation is rejected'
        );
        assert.strictEqual(syncRes.rejected, 1);
        assert.strictEqual(syncEngine.getStatus().failedCount, 1);
      } finally {
        syncEngine.clearOutbox();
        syncEngine.clearConflicts();
        apiClient.checkCloudHealth = origCheckHealth;
        apiClient.post = origPost;
        apiClient.get = origGet;
      }
    });

    // ---------------------------------------------------------------------------
    // SUITE 5: Diagnostics Credential Protection & Release Artifact Integrity
    // ---------------------------------------------------------------------------
    console.log('\n--- Suite 5: Diagnostics Protection & Release Artifact Checksum Parity ---');

    await runTest('5.1 GET /api/v1/diagnostics denies non-admin roles (HTTP 403) and never leaks DATABASE_URL or safeDbFingerprint', async () => {
      const teacherToken = makeToken('Teacher', 'INST-ALPHA');
      const deniedRes = await apiReq('GET', '/api/v1/diagnostics', teacherToken);
      assert.strictEqual(deniedRes.status, 403);

      const adminRes = await apiReq('GET', '/api/v1/diagnostics', alphaAdminToken);
      assert.strictEqual(adminRes.status, 200);
      const rawJson = JSON.stringify(adminRes.data);
      assert.strictEqual('safeDbFingerprint' in adminRes.data, false, 'safeDbFingerprint must not be present');
      assert.strictEqual(rawJson.includes('postgres://'), false, 'Connection string must never be exposed');
      assert.strictEqual(rawJson.includes('postgresql://'), false, 'Connection string must never be exposed');
    });

    await runTest('5.2 Release manifest, downloads health.json, and physical artifacts in public/downloads/ have matching SHA-256 and byte sizes', () => {
      const release = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'version.json'), 'utf-8')
      );
      const manifest = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'public', 'release-manifest.json'), 'utf-8')
      );
      const dlHealth = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'public', 'downloads', 'health.json'), 'utf-8')
      );

      // The release version is maintained centrally in version.json. Keep this
      // integrity test version-agnostic so a legitimate release bump does not
      // leave stale 1.0.1 assertions behind.
      assert.strictEqual(String(manifest.versionName).split('+')[0], release.versionName, 'Release manifest base version must match canonical version.json');
      assert.ok(Number.isInteger(manifest.versionCode) && manifest.versionCode >= release.versionCode, 'Signed release versionCode must be a valid value at or above the canonical minimum');
      assert.strictEqual(dlHealth.version, manifest.versionName, 'Downloads health version must exactly match the signed release manifest');
      assert.strictEqual(dlHealth.versionCode, manifest.versionCode, 'Downloads health versionCode must exactly match the signed release manifest');
      assert.strictEqual(manifest.appId, release.appId);
      assert.strictEqual(dlHealth.androidApk?.appId, release.appId);

      // Database foundation PRs intentionally do not package Android or
      // verify physical release binaries. Still validate canonical release
      // metadata above; artifact-byte verification remains mandatory in the
      // normal CI/release workflows.
      if (process.env.TEQVERSE_DATABASE_ONLY_CI === 'true') {
        return;
      }

      // Android packaging is intentionally disabled in this CI workflow.
      // Release metadata above remains checked; skip only physical APK byte checks.
      if (process.env.TEQVERSE_SKIP_ANDROID_ARTIFACT_GATE === 'true') {
        return;
      }

      // Pull-request CI deliberately builds an unsigned debug APK; it does not
      // download or publish the separately signed release package (or the
      // Windows installers). Gate #12 already inspects the debug APK contents
      // against dist/. Keep the published-artifact checksum checks below
      // mandatory for local/release validation, where those artifacts exist.
      if (process.env.CI === 'true') {
        const debugApkPath = path.join(
          process.cwd(),
          'android',
          'app',
          'build',
          'outputs',
          'apk',
          'debug',
          'app-debug.apk'
        );
        assert.ok(
          fs.existsSync(debugApkPath),
          'CI must build android/app/build/outputs/apk/debug/app-debug.apk before integrity tests'
        );
        const debugApkBytes = fs.readFileSync(debugApkPath);
        assert.ok(debugApkBytes.length > 4, 'CI debug APK must not be empty');
        assert.strictEqual(debugApkBytes[0], 0x50, 'CI debug APK must be a ZIP archive (PK)');
        assert.strictEqual(debugApkBytes[1], 0x4b, 'CI debug APK must be a ZIP archive (PK)');
        return;
      }

      const apkPath = path.join(process.cwd(), 'public', 'downloads', 'teqverse-school-erp-release.apk');
      const exePath = path.join(process.cwd(), 'public', 'downloads', 'TEQVERSE_School_ERP_Setup.exe');
      const zipPath = path.join(process.cwd(), 'public', 'downloads', 'TEQVERSE_School_ERP_v1.0.1_Windows_x64.zip');

      const apkBytes = fs.readFileSync(apkPath);
      const exeBytes = fs.existsSync(exePath) ? fs.readFileSync(exePath) : Buffer.from([]);
      const zipBytes = fs.existsSync(zipPath) ? fs.readFileSync(zipPath) : Buffer.from([]);
      const apkHash = crypto.createHash('sha256').update(apkBytes).digest('hex');
      const exeHash = exeBytes.length > 0 ? crypto.createHash('sha256').update(exeBytes).digest('hex') : manifest.windowsSetupSha256;
      const zipHash = zipBytes.length > 0 ? crypto.createHash('sha256').update(zipBytes).digest('hex') : manifest.windowsZipSha256;

      assert.strictEqual(apkBytes.length, manifest.fileSizeBytes);
      if (exeBytes.length > 0) {
        assert.strictEqual(exeBytes.length, manifest.windowsSetupSizeBytes);
        assert.strictEqual(exeHash, manifest.windowsSetupSha256);
      }
      if (zipBytes.length > 0) {
        assert.strictEqual(zipBytes.length, manifest.windowsZipSizeBytes);
        assert.strictEqual(zipHash, manifest.windowsZipSha256);
      }
      assert.strictEqual(apkBytes.length, dlHealth.androidApk.sizeBytes);
      assert.strictEqual(apkHash, manifest.sha256Checksum);
      assert.strictEqual(apkHash, dlHealth.androidApk.sha256);
    });

    // ---------------------------------------------------------------------------
    // SUITE 5B: Teacher timetable access is limited to assigned class/sections
    // ---------------------------------------------------------------------------
    console.log('\n--- Suite 5B: Teacher Timetable Class Scope ---');
    await runTest('5B.1 Teacher can read timetable for an assigned class and section only', async () => {
      const state = db.getLocalState();
      state.classes ||= [];
      state.teacher_subject_assignments ||= [];
      const teacherId = 'disp-timetable-teacher-alpha';
      const assignedClassId = 'disp-timetable-assigned-alpha';
      const unassignedClassId = 'disp-timetable-unassigned-alpha';
      const betaClassId = 'disp-timetable-class-beta';
      state.classes.push(
        { id: assignedClassId, institution_id: 'INST-ALPHA', name: 'Grade 10', grade_level: 10, sections: ['A'] },
        { id: unassignedClassId, institution_id: 'INST-ALPHA', name: 'Grade 9', grade_level: 9, sections: ['A'] },
        { id: betaClassId, institution_id: 'INST-BETA', name: 'Grade 10', grade_level: 10, sections: ['A'] }
      );
      state.teacher_subject_assignments.push({
        id: 'disp-timetable-assignment-alpha', institution_id: 'INST-ALPHA',
        teacher_user_id: teacherId, class_id: assignedClassId, section: 'A',
        subject_name: 'Mathematics', is_active: true
      });
      const token = makeToken('Teacher', 'INST-ALPHA', teacherId);
      const assigned = await apiReq('GET', `/api/v1/academics/timetables/${assignedClassId}/A`, token);
      const unassigned = await apiReq('GET', `/api/v1/academics/timetables/${unassignedClassId}/A`, token);
      const otherSchool = await apiReq('GET', `/api/v1/academics/timetables/${betaClassId}/A`, token);
      assert.strictEqual(assigned.status, 200, 'Assigned teacher must read their class timetable');
      assert.strictEqual(unassigned.status, 403, 'Teacher must not read an unassigned class timetable in the same school');
      assert.strictEqual(otherSchool.status, 404, 'Teacher must not discover another institution class timetable');
    });

    await runTest('5B.2 Class Teacher can read the timetable for their own class assignment', async () => {
      const state = db.getLocalState();
      const teacherId = 'disp-class-teacher-timetable-alpha';
      const classId = 'disp-class-teacher-timetable-class-alpha';
      state.classes.push({
        id: classId, institution_id: 'INST-ALPHA', name: 'Grade 8', grade_level: 8,
        sections: ['B'], class_teacher_id: teacherId
      });
      const token = makeToken('Class Teacher', 'INST-ALPHA', teacherId);
      const response = await apiReq('GET', `/api/v1/academics/timetables/${classId}/B`, token);
      assert.strictEqual(response.status, 200, 'Class Teacher must read the timetable for the class they lead');
    });

    // ---------------------------------------------------------------------------
    // SUITE 6: Authoritative PostgreSQL Rolled-Back Transaction Verification
    // ---------------------------------------------------------------------------
    if (originalEngine === 'PostgreSQL') {
      console.log('\n--- Suite 6: PostgreSQL Authoritative Database Integrity (Rolled-Back Transaction) ---');
      db.engine = 'PostgreSQL';

      await runTest('6.1 PostgreSQL transactional CRUD, cross-tenant upsert guard, and foreign key integrity (100% rolled back)', async () => {
        let rolledBackCleanly = false;
        const dispInstA = `INST-PG-A-${Date.now()}`;
        const dispInstB = `INST-PG-B-${Date.now()}`;
        const dispStuId = `stu-pg-${Date.now()}`;

        try {
          await db.withTransaction(async (client: any) => {
            // Create two disposable institutions inside transaction
            await client.query(
              `INSERT INTO institutions (id, code, name) VALUES ($1, $2, $3), ($4, $5, $6)`,
              [dispInstA, dispInstA, 'Disposable Alpha PG', dispInstB, dispInstB, 'Disposable Beta PG']
            );

            // Create student in dispInstA
            await client.query(
              `INSERT INTO students (
                id, institution_id, admission_no, roll_no, first_name, last_name,
                class_grade, section, gender, dob, parent_phone, fee_balance, version
              ) VALUES ($1, $2, 'PG-001', '1', 'Rohan', 'PGAlpha', '10', 'A', 'Male', '2012-01-01', '9999999999', 15000, 1)`,
              [dispStuId, dispInstA]
            );

            // Attempt cross-tenant upsert from dispInstB with WHERE students.institution_id = EXCLUDED.institution_id
            const upsertRes = await client.query(
              `INSERT INTO students (
                id, institution_id, admission_no, roll_no, first_name, last_name,
                class_grade, section, gender, dob, parent_phone, fee_balance, version
              ) VALUES ($1, $2, 'PG-HIJACK', '1', 'Hijacker', 'PGBeta', '10', 'B', 'Male', '2012-01-01', '0000000000', 0, 2)
              ON CONFLICT (id) DO UPDATE SET
                first_name = EXCLUDED.first_name,
                institution_id = EXCLUDED.institution_id
              WHERE students.institution_id = EXCLUDED.institution_id`,
              [dispStuId, dispInstB]
            );
            assert.strictEqual(upsertRes.rowCount, 0, 'Cross-tenant PostgreSQL upsert must affect 0 rows');

            // Verify student still belongs to dispInstA with original name
            const checkRows = await client.query(
              `SELECT first_name, institution_id FROM students WHERE id = $1`,
              [dispStuId]
            );
            assert.strictEqual(checkRows.rows[0].first_name, 'Rohan');
            assert.strictEqual(checkRows.rows[0].institution_id, dispInstA);

            // Intentionally throw sentinel error to force ROLLBACK so zero test records persist in PostgreSQL
            throw new Error('INTENTIONAL_TEST_ROLLBACK');
          });
        } catch (err: any) {
          if (err.message === 'INTENTIONAL_TEST_ROLLBACK') {
            rolledBackCleanly = true;
          } else {
            throw err;
          }
        }

        assert.strictEqual(rolledBackCleanly, true, 'Transaction must roll back cleanly');

        // Confirm disposable student does not exist in PostgreSQL after rollback
        const afterRows = await db.query('SELECT id FROM students WHERE id = $1', [dispStuId]);
        assert.strictEqual(afterRows.length, 0, 'Rolled-back student must not persist in PostgreSQL');
      });
    }
  } finally {
    // Close test server, restore original state, and close PostgreSQL pool so disposable test records never persist
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.engine = 'LocalPersistence';
    const currentState = db.getLocalState();
    for (const k of Object.keys(currentState)) {
      delete (currentState as any)[k];
    }
    Object.assign(currentState, originalMemorySnapshot);
    if (originalStateRaw !== null) {
      fs.writeFileSync(statePath, originalStateRaw, 'utf-8');
    }
    await db.close();
  }

  console.log('\n=========================================================================');
  console.log(`ALL ${passedTests}/${totalTests} REAL HTTP SECURITY, RBAC & SYNC TESTS PASSED`);
  console.log('=========================================================================\n');
  process.exit(0);
}

main().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
