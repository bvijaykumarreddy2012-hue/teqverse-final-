/**
 * Comprehensive Regression Suite for TEQVERSE Existing-User Authentication Restoration.
 * Covers all 24 required verification scenarios:
 *  1. Existing valid Scrypt (scrypt$<128-hex>) password login
 *  2. Existing valid Legacy PBKDF2-SHA512 (<128-hex>, 100,000 iterations) password login
 *  3. Unconfirmed/malformed hash formats strictly rejected by verifyPassword
 *  4. Incorrect password rejection (401 INVALID_CREDENTIALS)
 *  5. Unknown username/email rejection (401 INVALID_CREDENTIALS)
 *  6. Email login (jovoo.in@gmail.com -> Super Admin)
 *  7. Username login (developer -> Super Admin)
 *  8. Email/username case & whitespace normalization + email stored in username column
 *  9. Locked account rejection (403 ACCOUNT_LOCKED) & 5-failure lockout
 * 10. Missing password hash rejection (401 INVALID_CREDENTIALS, never throws or bypasses)
 * 11. Missing password salt rejection (401 INVALID_CREDENTIALS, never throws or bypasses)
 * 12. Database unavailable handling (503 DATABASE_UNAVAILABLE, never 401 INVALID_CREDENTIALS)
 * 13. Institution relationship handling (school-scoped orphan -> 403 INSTITUTION_NOT_FOUND; institution-less Developer allowed with platform context)
 * 14. Session creation (token, expiresAt, HttpOnly cookie, user_sessions persistence, long User-Agent clamping)
 * 15. Session restoration after refresh (GET /api/auth/me via HttpOnly cookie alone and via Bearer token)
 * 16. Logout revocation & expired session rejection (401 SESSION_REVOKED) + clean re-login
 * 17. Role-based dashboard routing contract (Platform Owner, Developer, Super Admin/School Admin/Principal, Teacher, Accountant, Staff, Parent, Student)
 * 18. RBAC enforcement across all roles + inactive/deactivated rejection + zero plaintext password storage in localStorage
 * 19. Cross-tenant isolation & X-Institution-Id spoofing rejection (403 TENANT_VIOLATION)
 * 20. Byte-for-byte preservation of existing password_hash and password_salt after login (Scrypt & PBKDF2-SHA512)
 * 21. Pending workflow states, deactivated School Admin (status='Active', is_active=false), and null-timestamp lockout cooldown
 * 22. Unsupported/malformed credential format rejection at login without 500 or hash/salt mutation
 * 23. Duplicate active identity (409 AMBIGUOUS_IDENTITY) vs soft-deleted shadow resolution + multi-child parent linkage
 * 24. Read-only account diagnostic auditor (all 10 categories, auto vs manual lock split, zero secret leakage)
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

process.env.IS_TEST = 'true';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-auth-restoration-000000000000000000000000';
process.env.DOCUMENT_SIGNING_SECRET = process.env.DOCUMENT_SIGNING_SECRET || 'test-doc-signing-secret-for-auth-restoration-0000000000000000';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err?.message || err}`);
    failed += 1;
  }
}

function makeConfirmedLegacyPbkdf2Sha512Hash(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { salt, hash };
}

let testIpCounter = 1;
function nextTestIp(): string {
  testIpCounter += 1;
  return `10.20.${Math.floor(testIpCounter / 250)}.${(testIpCounter % 250) + 1}`;
}

function extractCookiePair(setCookie: string | string[] | undefined): string {
  const raw = Array.isArray(setCookie) ? setCookie.find(c => c.startsWith('teqverse_auth_token=')) : setCookie;
  assert.ok(raw, 'Expected teqverse_auth_token Set-Cookie header');
  assert.ok(/HttpOnly/i.test(raw), `Expected HttpOnly flag in cookie: ${raw}`);
  assert.ok(/SameSite=Lax/i.test(raw), `Expected SameSite=Lax flag in cookie: ${raw}`);
  return raw.split(';')[0];
}

async function run(): Promise<void> {
  const [{ default: app }, { db }, { hashPassword, verifyPassword }, { buildAccountAuditReport }] = await Promise.all([
    import('../server/serverApp'),
    import('../server/db/connection'),
    import('../server/middleware/auth'),
    import('../scripts/audit-existing-users-auth')
  ]);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const state = db.getLocalState();
  const originalSnapshot = JSON.stringify(state);
  const origOwnerUserId = process.env.TEQVERSE_PLATFORM_OWNER_USER_ID;
  const origOwnerInstId = process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID;

  const instA = 'inst-auth-test-alpha';
  const instB = 'inst-auth-test-beta';

  const superAdminScrypt = hashPassword('SuperAdminOrig@2026!');
  const principalPbkdf2 = makeConfirmedLegacyPbkdf2Sha512Hash('LegacySchool@2026!');
  const teacherScrypt = hashPassword('ModernTeacher@2026!');
  const staffScrypt = hashPassword('StaffMember@2026!');
  const emailAsUsernameCreds = hashPassword('EmailUser@2026!');
  const schoolBCreds = hashPassword('BetaPrincipal@2026!');
  const parentPbkdf2 = makeConfirmedLegacyPbkdf2Sha512Hash('ParentOrig@2026!');
  const studentScrypt = hashPassword('StudentOrig@2026!');
  const platformOwnerCreds = hashPassword('PlatformOwner@2026!');
  const nullInstDevCreds = hashPassword('PlatformDev@2026!');
  const lockedCreds = hashPassword('LockedUser@2026!');
  const lockoutTargetCreds = hashPassword('LockoutTarget@2026!');
  const inactiveCreds = hashPassword('InactiveUser@2026!');
  const deactivatedAdminCreds = hashPassword('DeactAdmin@2026!');
  const orphanCreds = hashPassword('OrphanUser@2026!');
  const pendingActivationCreds = hashPassword('PendingAct@2026!');
  const pendingEmailCreds = hashPassword('PendingEmail@2026!');
  const pendingDevApprovalCreds = hashPassword('PendingDev@2026!');
  const activeFalseSchoolAdminCreds = hashPassword('InactiveSchoolAdmin@2026!');
  const nullTsLockedCreds = hashPassword('NullTsLocked@2026!');
  const dupActiveOneCreds = hashPassword('DupOne@2026!');
  const dupActiveTwoCreds = hashPassword('DupTwo@2026!');
  const recreatedLiveCreds = hashPassword('RecreatedLive@2026!');
  const recreatedDeletedCreds = hashPassword('RecreatedDeleted@2026!');
  const multiChildParentCreds = hashPassword('MultiParent@2026!');

  try {
    process.env.TEQVERSE_PLATFORM_OWNER_USER_ID = 'usr-platform-owner-test';
    process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID = instA;

    state.institutions.push(
      {
        id: instA,
        code: 'ALPHA-01',
        name: 'Alpha Model High School',
        academic_year: '2026-2027'
      },
      {
        id: instB,
        code: 'BETA-02',
        name: 'Beta Public Academy',
        academic_year: '2026-2027'
      }
    );

    state.users.push(
      {
        id: 'usr-alpha-superadmin-dev',
        institution_id: instA,
        username: 'developer',
        email: 'jovoo.in@gmail.com',
        password_salt: superAdminScrypt.salt,
        password_hash: superAdminScrypt.hash,
        full_name: 'Super Admin Owner',
        role: 'Super Admin',
        designation: 'Platform Administrator',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-platform-owner-test',
        institution_id: instA,
        username: 'platform.owner',
        email: 'owner@teqverse.test',
        password_salt: platformOwnerCreds.salt,
        password_hash: platformOwnerCreds.hash,
        full_name: 'Platform Owner Test',
        role: 'Super Admin',
        designation: 'Platform Owner',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-platform-dev-null-inst',
        institution_id: null,
        username: 'platform.dev',
        email: 'dev@teqverse.test',
        password_salt: nullInstDevCreds.salt,
        password_hash: nullInstDevCreds.hash,
        full_name: 'Platform Systems Engineer',
        role: 'Developer',
        designation: 'Platform Developer',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-legacy',
        institution_id: instA,
        username: ' alpha.principal ',
        email: ' Principal@AlphaSchool.edu ',
        password_salt: principalPbkdf2.salt,
        password_hash: principalPbkdf2.hash,
        full_name: 'Dr. Kavitha Rao',
        role: 'Principal',
        designation: 'School Principal',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-teacher',
        institution_id: instA,
        username: 'alpha.teacher',
        email: 'teacher@alphaschool.edu',
        password_salt: teacherScrypt.salt,
        password_hash: teacherScrypt.hash,
        full_name: 'Smt. Anitha Devi',
        role: 'Teacher',
        designation: 'Science Faculty',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-staff',
        institution_id: instA,
        username: 'alpha.staff',
        email: 'staff@alphaschool.edu',
        password_salt: staffScrypt.salt,
        password_hash: staffScrypt.hash,
        full_name: 'Sri. Ramesh Kumar',
        role: 'Staff',
        designation: 'Campus Coordinator',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-email-username',
        institution_id: instA,
        username: 'registrar@alphaschool.edu',
        email: null,
        password_salt: emailAsUsernameCreds.salt,
        password_hash: emailAsUsernameCreds.hash,
        full_name: 'Sri. Prasad Kumar',
        role: 'Accountant',
        designation: 'Accounts Registrar',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-parent',
        institution_id: instA,
        username: 'alpha.parent',
        email: 'parent@alphaschool.edu',
        password_salt: parentPbkdf2.salt,
        password_hash: parentPbkdf2.hash,
        full_name: 'Sri. Ravi Kumar',
        role: 'Parent',
        linked_student_ids: ['stu-alpha-1'],
        student_id: 'stu-alpha-1',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-student',
        institution_id: instA,
        username: 'alpha.student',
        email: 'student@alphaschool.edu',
        password_salt: studentScrypt.salt,
        password_hash: studentScrypt.hash,
        full_name: 'Aarav Reddy',
        role: 'Student',
        linked_entity_id: 'stu-alpha-1',
        student_id: 'stu-alpha-1',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-beta-admin',
        institution_id: instB,
        username: 'beta.admin',
        email: 'admin@betaschool.edu',
        password_salt: schoolBCreds.salt,
        password_hash: schoolBCreds.hash,
        full_name: 'Mr. Vikram Singh',
        role: 'School Admin',
        designation: 'Campus Administrator',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-locked',
        institution_id: instA,
        username: 'alpha.locked',
        email: 'locked@alphaschool.edu',
        password_salt: lockedCreds.salt,
        password_hash: lockedCreds.hash,
        full_name: 'Locked Account',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: true,
        failed_attempts: 5
      },
      {
        id: 'usr-alpha-lockout-target',
        institution_id: instA,
        username: 'alpha.locktarget',
        email: 'locktarget@alphaschool.edu',
        password_salt: lockoutTargetCreds.salt,
        password_hash: lockoutTargetCreds.hash,
        full_name: 'Lockout Target',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-missing-hash',
        institution_id: instA,
        username: 'alpha.nohash',
        email: 'nohash@alphaschool.edu',
        password_salt: crypto.randomBytes(16).toString('hex'),
        password_hash: null,
        full_name: 'Missing Hash User',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-missing-salt',
        institution_id: instA,
        username: 'alpha.nosalt',
        email: 'nosalt@alphaschool.edu',
        password_salt: null,
        password_hash: superAdminScrypt.hash,
        full_name: 'Missing Salt User',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-inactive',
        institution_id: instA,
        username: 'alpha.inactive',
        email: 'inactive@alphaschool.edu',
        password_salt: inactiveCreds.salt,
        password_hash: inactiveCreds.hash,
        full_name: 'Former Teacher',
        role: 'Teacher',
        status: 'Active',
        is_active: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-deactivated-admin',
        institution_id: instA,
        username: 'alpha.oldadmin',
        email: 'oldadmin@alphaschool.edu',
        password_salt: deactivatedAdminCreds.salt,
        password_hash: deactivatedAdminCreds.hash,
        full_name: 'Former School Admin',
        role: 'School Admin',
        status: 'Deactivated',
        is_active: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-orphan-inst',
        institution_id: 'inst-does-not-exist',
        username: 'orphan.user',
        email: 'orphan@missing.edu',
        password_salt: orphanCreds.salt,
        password_hash: orphanCreds.hash,
        full_name: 'Orphaned Account',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-pending-activation',
        institution_id: instA,
        username: 'alpha.pending.act',
        email: 'pending.act@alphaschool.edu',
        password_salt: pendingActivationCreds.salt,
        password_hash: pendingActivationCreds.hash,
        full_name: 'Pending Activation Staff',
        role: 'Teacher',
        status: 'Pending Activation',
        is_active: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-pending-email',
        institution_id: instA,
        username: 'alpha.pending.email',
        email: 'pending.email@alphaschool.edu',
        password_salt: pendingEmailCreds.salt,
        password_hash: pendingEmailCreds.hash,
        full_name: 'Pending Email Admin',
        role: 'School Admin',
        status: 'Pending Email Verification',
        is_active: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-pending-dev',
        institution_id: instA,
        username: 'alpha.pending.dev',
        email: 'pending.dev@alphaschool.edu',
        password_salt: pendingDevApprovalCreds.salt,
        password_hash: pendingDevApprovalCreds.hash,
        full_name: 'Pending Developer Approval Admin',
        role: 'School Admin',
        status: 'Pending Developer Approval',
        is_active: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-active-false-school-admin',
        institution_id: instA,
        username: 'alpha.inactive.admin',
        email: 'inactive.admin@alphaschool.edu',
        password_salt: activeFalseSchoolAdminCreds.salt,
        password_hash: activeFalseSchoolAdminCreds.hash,
        full_name: 'Deactivated School Admin Flag',
        role: 'School Admin',
        status: 'Active',
        is_active: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-null-ts-locked',
        institution_id: instA,
        username: 'alpha.nullts.locked',
        email: 'nullts.locked@alphaschool.edu',
        password_salt: nullTsLockedCreds.salt,
        password_hash: nullTsLockedCreds.hash,
        full_name: 'Legacy Null Timestamp Locked User',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: true,
        failed_attempts: 5,
        updated_at: null,
        last_login_at: null,
        created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString()
      },
      {
        id: 'usr-alpha-unsupported-format',
        institution_id: instA,
        username: 'alpha.unsupported',
        email: 'unsupported@alphaschool.edu',
        password_salt: '0123456789abcdef0123456789abcdef',
        password_hash: '$2b$10$unsupportedLegacyBcryptShapeNotActiveInCodebase0000000',
        full_name: 'Unsupported Format User',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-dup-1',
        institution_id: instA,
        username: 'alpha.dup.one',
        email: 'shared@alphaschool.edu',
        password_salt: dupActiveOneCreds.salt,
        password_hash: dupActiveOneCreds.hash,
        full_name: 'Duplicate Active One',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-dup-2',
        institution_id: instA,
        username: 'alpha.dup.two',
        email: 'SHARED@ALPHASCHOOL.EDU',
        password_salt: dupActiveTwoCreds.salt,
        password_hash: dupActiveTwoCreds.hash,
        full_name: 'Duplicate Active Two',
        role: 'Staff',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-recreated-deleted',
        institution_id: instA,
        username: 'alpha.recreated.old',
        email: 'recreated@alphaschool.edu',
        password_salt: recreatedDeletedCreds.salt,
        password_hash: recreatedDeletedCreds.hash,
        full_name: 'Old Soft-Deleted Account',
        role: 'Teacher',
        status: 'Inactive',
        is_active: false,
        is_deleted: true,
        deleted_at: new Date(Date.now() - 86_400_000).toISOString(),
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-recreated-live',
        institution_id: instA,
        username: 'alpha.recreated.live',
        email: 'recreated@alphaschool.edu',
        password_salt: recreatedLiveCreds.salt,
        password_hash: recreatedLiveCreds.hash,
        full_name: 'Recreated Live Account',
        role: 'Teacher',
        status: 'Active',
        is_active: true,
        is_deleted: false,
        is_locked: false,
        failed_attempts: 0
      },
      {
        id: 'usr-alpha-multichild-parent',
        institution_id: instA,
        username: 'alpha.multichild.parent',
        email: 'multichild@alphaschool.edu',
        password_salt: multiChildParentCreds.salt,
        password_hash: multiChildParentCreds.hash,
        full_name: 'Smt. Lakshmi Devi',
        role: 'Parent',
        linked_student_ids: ['stu-alpha-1', 'stu-alpha-2'],
        student_id: 'stu-alpha-1',
        status: 'Active',
        is_active: true,
        is_locked: false,
        failed_attempts: 0
      }
    );

    state.students.push(
      {
        id: 'stu-alpha-1',
        institution_id: instA,
        admission_no: 'ALP-001',
        first_name: 'Aarav',
        last_name: 'Reddy',
        class_grade: '10',
        section: 'A',
        status: 'Active',
        is_deleted: false
      },
      {
        id: 'stu-alpha-2',
        institution_id: instA,
        admission_no: 'ALP-002',
        first_name: 'Ananya',
        last_name: 'Reddy',
        class_grade: '7',
        section: 'B',
        status: 'Active',
        is_deleted: false
      },
      {
        id: 'stu-beta-1',
        institution_id: instB,
        admission_no: 'BET-001',
        first_name: 'Meera',
        last_name: 'Nair',
        class_grade: '9',
        section: 'B',
        status: 'Active',
        is_deleted: false
      }
    );
    db.saveLocalState();

    console.log('\nRunning TEQVERSE Existing-User Auth Restoration & Security Suite (24 Scenarios)...');

    // 1. Existing valid Scrypt password login
    await test('01. Existing valid Scrypt (scrypt$<128-hex>) password login succeeds', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.teacher', password: 'ModernTeacher@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.success, true);
      assert.equal(body.user.id, 'usr-alpha-teacher');
      assert.equal(body.user.role, 'Teacher');
      assert.equal(body.user.institutionId, instA);
    });

    // 2. Existing valid Legacy PBKDF2-SHA512 password login
    let principalToken = '';
    let principalCookie = '';
    await test('02. Existing valid Legacy PBKDF2-SHA512 (<128-hex>, 100k iterations) password login succeeds', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.principal', password: 'LegacySchool@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.user.id, 'usr-alpha-legacy');
      assert.equal(body.user.role, 'Principal');
      assert.equal(body.user.institutionName, 'Alpha Model High School');
      assert.equal(body.user.institutionCode, 'ALPHA-01');
      assert.equal(body.user.academicYear, '2026-2027');
      principalToken = body.token;
      principalCookie = extractCookiePair(res.headers.get('set-cookie') || undefined);
    });

    // 3. Confirmed formats strictly enforced; unconfirmed/malformed formats rejected
    await test('03. verifyPassword accepts ONLY confirmed Scrypt & PBKDF2-SHA512 formats and rejects unconfirmed/malformed formats', async () => {
      const s = hashPassword('Confirmed@2026!');
      assert.equal(verifyPassword('Confirmed@2026!', s.salt, s.hash), true);
      assert.equal(verifyPassword('Confirmed@2026!', ` ${s.salt} `, ` ${s.hash} `), true);
      assert.equal(verifyPassword('Wrong@2026!', s.salt, s.hash), false);

      const leg = makeConfirmedLegacyPbkdf2Sha512Hash('ConfirmedLegacy@2026!');
      assert.equal(verifyPassword('ConfirmedLegacy@2026!', leg.salt, leg.hash), true);
      assert.equal(verifyPassword('ConfirmedLegacy@2026!', ` ${leg.salt} `, ` ${leg.hash} `), true);
      assert.equal(verifyPassword('Wrong@2026!', leg.salt, leg.hash), false);

      // Unconfirmed formats MUST be rejected (never guessed)
      const unprefixedScrypt = crypto.scryptSync('RawScrypt@2026!', s.salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }).toString('hex');
      const pbkdf2Sha256 = crypto.pbkdf2Sync('Sha256@2026!', s.salt, 10000, 32, 'sha256').toString('hex');
      assert.equal(verifyPassword('RawScrypt@2026!', s.salt, unprefixedScrypt), false);
      assert.equal(verifyPassword('Sha256@2026!', s.salt, pbkdf2Sha256), false);
      assert.equal(verifyPassword('Confirmed@2026!', s.salt, `scrypt$${s.salt}$${s.hash.slice(7)}`), false);
      assert.equal(verifyPassword('Confirmed@2026!', s.salt, `pbkdf2$${leg.hash}`), false);
      assert.equal(verifyPassword('PlainPass', s.salt, 'PlainPass'), false);
      assert.equal(verifyPassword('', s.salt, s.hash), false);
    });

    // 4. Incorrect password rejection
    await test('04. Incorrect password is rejected with 401 INVALID_CREDENTIALS and generic error message', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.teacher', password: 'DefinitelyWrongPassword!' })
      });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.code, 'INVALID_CREDENTIALS');
      assert.equal(body.error, 'Invalid username, email, or password');
    });

    // 5. Unknown username rejection
    await test('05. Unknown username/email is rejected with 401 INVALID_CREDENTIALS without account enumeration', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'nonexistent.account@nowhere.invalid', password: 'AnyPassword@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.code, 'INVALID_CREDENTIALS');
      assert.equal(body.error, 'Invalid username, email, or password');
    });

    // 6. Email login (jovoo.in@gmail.com -> Super Admin)
    await test('06. Verified account logs in by email (jovoo.in@gmail.com) as Super Admin', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'jovoo.in@gmail.com', password: 'SuperAdminOrig@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.user.id, 'usr-alpha-superadmin-dev');
      assert.equal(body.user.username, 'developer');
      assert.equal(body.user.role, 'Super Admin');
      assert.equal(body.user.institutionId, instA);
    });

    // 7. Username login (developer -> Super Admin)
    await test('07. Verified account logs in by username (developer) as Super Admin', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'developer', password: 'SuperAdminOrig@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.user.id, 'usr-alpha-superadmin-dev');
      assert.equal(body.user.role, 'Super Admin');
    });

    // 8. Email case + whitespace normalization and email stored in username column
    await test('08. Email/username case + whitespace normalization and email-in-username-column authenticate cleanly', async () => {
      const r1 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: '  JOVOO.IN@GMAIL.COM  ', password: 'SuperAdminOrig@2026!' })
      });
      assert.equal(r1.status, 200);

      const r2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: '  PRINCIPAL@ALPHASCHOOL.EDU  ', password: 'LegacySchool@2026!' })
      });
      const b2 = await r2.json();
      assert.equal(r2.status, 200);
      assert.equal(b2.user.id, 'usr-alpha-legacy');

      const r3 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: '  REGISTRAR@ALPHASCHOOL.EDU  ', password: 'EmailUser@2026!' })
      });
      const b3 = await r3.json();
      assert.equal(r3.status, 200);
      assert.equal(b3.user.id, 'usr-alpha-email-username');
      assert.equal(b3.user.role, 'Accountant');
    });

    // 9. Locked account behavior & temporary lockout cooldown
    await test('09. Locked account returns 403 ACCOUNT_LOCKED, 5 failures trigger cooldown, cooldown expires after 15m, and manual admin lock remains locked', async () => {
      // Fresh failed-attempt lockout returns 403 with retryAfterMinutes
      const lockedAccount = state.users.find((u: any) => u.id === 'usr-alpha-locked');
      lockedAccount.updated_at = new Date().toISOString();
      const lockedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.locked', password: 'LockedUser@2026!' })
      });
      const lockedBody = await lockedRes.json();
      assert.equal(lockedRes.status, 403);
      assert.equal(lockedBody.code, 'ACCOUNT_LOCKED');
      assert.ok(typeof lockedBody.retryAfterMinutes === 'number' && lockedBody.retryAfterMinutes >= 1);

      // 5 consecutive wrong passwords lock an account
      for (let attempt = 1; attempt <= 5; attempt++) {
        const failRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
          body: JSON.stringify({ identifier: 'alpha.locktarget', password: `WrongAttempt#${attempt}` })
        });
        assert.equal(failRes.status, 401);
      }
      const afterLockRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.locktarget', password: 'LockoutTarget@2026!' })
      });
      const afterLockBody = await afterLockRes.json();
      assert.equal(afterLockRes.status, 403);
      assert.equal(afterLockBody.code, 'ACCOUNT_LOCKED');

      // After 15-minute cooldown expires, valid password logs in cleanly and clears is_locked/failed_attempts
      const targetRecord = state.users.find((u: any) => u.id === 'usr-alpha-lockout-target');
      assert.ok(targetRecord, 'Expected usr-alpha-lockout-target fixture');
      targetRecord.updated_at = new Date(Date.now() - 16 * 60 * 1000).toISOString();
      const afterCooldownRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.locktarget', password: 'LockoutTarget@2026!' })
      });
      assert.equal(afterCooldownRes.status, 200);
      assert.equal(targetRecord.is_locked, false);
      assert.equal(targetRecord.failed_attempts, 0);

      // Manual admin lock (is_locked=true, failed_attempts=0) does NOT auto-expire after 15+ minutes
      lockedAccount.failed_attempts = 0;
      lockedAccount.is_locked = true;
      lockedAccount.updated_at = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const adminLockedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.locked', password: 'LockedUser@2026!' })
      });
      assert.equal(adminLockedRes.status, 403);
      assert.equal((await adminLockedRes.json()).code, 'ACCOUNT_LOCKED');
    });

    // 10. Missing password hash behavior
    await test('10. Account with missing password_hash is safely rejected with 401 INVALID_CREDENTIALS', async () => {
      assert.equal(verifyPassword('AnyPass@2026!', 'abcdef0123456789', '' as any), false);
      assert.equal(verifyPassword('AnyPass@2026!', 'abcdef0123456789', null as any), false);
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.nohash', password: 'AnyPass@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.code, 'INVALID_CREDENTIALS');
    });

    // 11. Missing password salt behavior
    await test('11. Account with missing password_salt is safely rejected with 401 INVALID_CREDENTIALS', async () => {
      assert.equal(verifyPassword('SuperAdminOrig@2026!', '' as any, superAdminScrypt.hash), false);
      assert.equal(verifyPassword('SuperAdminOrig@2026!', null as any, superAdminScrypt.hash), false);
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.nosalt', password: 'SuperAdminOrig@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.code, 'INVALID_CREDENTIALS');
    });

    // 12. Database unavailable behavior
    await test('12. PostgreSQL connection/query error returns 503 DATABASE_UNAVAILABLE (never 401 INVALID_CREDENTIALS)', async () => {
      const origEngine = db.engine;
      const origQuery = db.query.bind(db);
      const origAllowFallback = process.env.ALLOW_LOCAL_FALLBACK;
      try {
        delete process.env.ALLOW_LOCAL_FALLBACK;
        (db as any).engine = 'PostgreSQL';
        (db as any).query = async () => {
          throw new Error('simulated connection timeout to Neon PostgreSQL');
        };

        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
          body: JSON.stringify({ identifier: 'jovoo.in@gmail.com', password: 'SuperAdminOrig@2026!' })
        });
        const body = await res.json();
        assert.equal(res.status, 503, `Expected 503, got ${res.status}: ${JSON.stringify(body)}`);
        assert.equal(body.code, 'DATABASE_UNAVAILABLE');
      } finally {
        (db as any).engine = origEngine;
        (db as any).query = origQuery;
        if (origAllowFallback !== undefined) {
          process.env.ALLOW_LOCAL_FALLBACK = origAllowFallback;
        }
      }
    });

    // 13. Institution relationship handling
    let nullInstDevToken = '';
    await test('13. Missing institution fails closed (403 INSTITUTION_NOT_FOUND) for school roles, while institution-less Developer authenticates in platform context without mutating DB row', async () => {
      const orphanRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'orphan.user', password: 'OrphanUser@2026!' })
      });
      const orphanBody = await orphanRes.json();
      assert.equal(orphanRes.status, 403);
      assert.equal(orphanBody.code, 'INSTITUTION_NOT_FOUND');

      const devRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'dev@teqverse.test', password: 'PlatformDev@2026!' })
      });
      const devBody = await devRes.json();
      assert.equal(devRes.status, 200, `Expected 200 for platform Developer, got ${devRes.status}: ${JSON.stringify(devBody)}`);
      assert.equal(devBody.user.role, 'Developer');
      assert.equal(devBody.user.institutionId, 'teqverse-platform');
      assert.equal(devBody.user.institutionCode, 'TEQVERSE-PLATFORM');
      nullInstDevToken = devBody.token;

      // Ensure stored user record's institution_id was NOT mutated
      const storedDev = state.users.find((u: any) => u.id === 'usr-platform-dev-null-inst');
      assert.equal(storedDev.institution_id, null);

      // Verify /api/auth/me works for institution-less Developer
      const devMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${nullInstDevToken}` }
      });
      const devMeBody = await devMeRes.json();
      assert.equal(devMeRes.status, 200, `Expected 200 from /api/auth/me for Developer, got ${devMeRes.status}: ${JSON.stringify(devMeBody)}`);
      assert.equal(devMeBody.authenticated, true);
      assert.equal(devMeBody.user.role, 'Developer');
      assert.equal(devMeBody.user.institutionCode, 'TEQVERSE-PLATFORM');
    });

    // 14. Session creation & User-Agent clamping
    await test('14. Session creation returns token, expiresAt, HttpOnly cookie, persists in user_sessions, and clamps long User-Agent', async () => {
      const longUserAgent = `Mozilla/5.0 (${'A'.repeat(320)}) Chrome/131.0`;
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': longUserAgent,
          'X-Forwarded-For': nextTestIp()
        },
        body: JSON.stringify({ identifier: 'jovoo.in@gmail.com', password: 'SuperAdminOrig@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.ok(typeof body.token === 'string' && body.token.split('.').length === 3);
      assert.ok(typeof body.expiresAt === 'string' && new Date(body.expiresAt).getTime() > Date.now());
      extractCookiePair(res.headers.get('set-cookie') || undefined);

      const tokenHash = crypto.createHash('sha256').update(body.token).digest('hex');
      const persistedSession = state.user_sessions.find((s: any) => s.token_hash === tokenHash);
      assert.ok(persistedSession, 'Expected active session row in user_sessions');
      assert.equal(persistedSession.is_revoked, false);
      assert.ok(persistedSession.device_info.length <= 250, `Expected device_info <= 250 chars, got ${persistedSession.device_info.length}`);
    });

    // 15. Session restoration after page refresh (cookie & Bearer)
    await test('15. Session restoration via GET /api/auth/me succeeds with HttpOnly cookie alone and with Bearer token', async () => {
      const cookieRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'GET',
        headers: { Cookie: principalCookie }
      });
      const cookieBody = await cookieRes.json();
      assert.equal(cookieRes.status, 200);
      assert.equal(cookieBody.authenticated, true);
      assert.equal(cookieBody.user.id, 'usr-alpha-legacy');
      assert.equal(cookieBody.user.role, 'Principal');
      assert.equal(cookieBody.user.designation, 'School Principal');
      assert.equal(cookieBody.user.institutionId, instA);
      assert.equal(cookieBody.user.institutionName, 'Alpha Model High School');
      assert.equal(cookieBody.user.institutionCode, 'ALPHA-01');
      assert.equal(cookieBody.user.academicYear, '2026-2027');
      assert.equal(cookieBody.institution?.id, instA);

      const bearerRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${principalToken}` }
      });
      const bearerBody = await bearerRes.json();
      assert.equal(bearerRes.status, 200);
      assert.equal(bearerBody.authenticated, true);
      assert.equal(bearerBody.user.id, 'usr-alpha-legacy');
    });

    // 16. Logout revocation & expired session enforcement
    await test('16. Logout revokes session and clears cookie; expired session is rejected with 401 SESSION_REVOKED; clean re-login succeeds', async () => {
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: principalCookie }
      });
      assert.equal(logoutRes.status, 200);
      const clearedCookie = logoutRes.headers.get('set-cookie') || '';
      assert.ok(clearedCookie.includes('Max-Age=0'), `Expected Max-Age=0 in cleared cookie: ${clearedCookie}`);

      const afterLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: principalCookie }
      });
      const afterLogoutBody = await afterLogoutMe.json();
      assert.equal(afterLogoutMe.status, 401);
      assert.equal(afterLogoutBody.code, 'SESSION_REVOKED');

      // Re-login cleanly, then force expires_at into the past to verify server-side expiration enforcement
      const reloginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.principal', password: 'LegacySchool@2026!' })
      });
      const reloginBody = await reloginRes.json();
      assert.equal(reloginRes.status, 200);

      const reloginHash = crypto.createHash('sha256').update(reloginBody.token).digest('hex');
      const sessionRecord = state.user_sessions.find((s: any) => s.token_hash === reloginHash);
      assert.ok(sessionRecord, 'Expected relogin session record');
      sessionRecord.expires_at = new Date(Date.now() - 60_000).toISOString();

      const expiredMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${reloginBody.token}` }
      });
      const expiredMeBody = await expiredMeRes.json();
      assert.equal(expiredMeRes.status, 401);
      assert.equal(expiredMeBody.code, 'SESSION_REVOKED');

      // Restore fresh principalToken for subsequent tenant tests
      const freshLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.principal', password: 'LegacySchool@2026!' })
      });
      const freshLoginBody = await freshLoginRes.json();
      assert.equal(freshLoginRes.status, 200);
      principalToken = freshLoginBody.token;
    });

    // 17. Role-based dashboard routing contract
    await test('17. Role-based dashboard routing maps every role (Platform Owner, Developer, Admin/Principal, Teacher, Accountant, Staff, Parent, Student) correctly', async () => {
      const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
      const routerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/views/dashboards/DashboardRouter.tsx'), 'utf-8');

      assert.ok(appSrc.includes('PlatformOwnerDashboardView'), 'App.tsx must route Platform Owner to PlatformOwnerDashboardView');
      assert.ok(appSrc.includes('DeveloperDashboardView'), 'App.tsx must route Developer to DeveloperDashboardView');
      assert.ok(routerSrc.includes("currentRole === 'Parent' || currentRole === 'Student'") && routerSrc.includes('StudentParentDashboardView'), 'DashboardRouter must route Parent & Student to StudentParentDashboardView');
      assert.ok(routerSrc.includes("currentRole === 'Teacher'") && routerSrc.includes('TeacherDashboardView'), 'DashboardRouter must route Teacher to TeacherDashboardView');
      assert.ok(routerSrc.includes("currentRole === 'Accountant'") && routerSrc.includes('AccountantDashboardView'), 'DashboardRouter must route Accountant to AccountantDashboardView');
      assert.ok(routerSrc.includes("currentRole === 'Staff'") && routerSrc.includes('StaffDashboardView'), 'DashboardRouter must route Staff to StaffDashboardView');
      assert.ok(routerSrc.includes('return <DashboardView'), 'DashboardRouter must route Super Admin / School Admin / Principal to DashboardView');
    });

    // 18. RBAC enforcement across all roles + inactive/deactivated checks + no plaintext password storage
    let parentToken = '';
    let studentToken = '';
    await test('18. RBAC enforces role boundaries across all roles, blocks deactivated accounts, and stores zero plaintext passwords in localStorage', async () => {
      const roleCases = [
        { identifier: 'owner@teqverse.test', password: 'PlatformOwner@2026!', expectedRole: 'Platform Owner', expectedInst: instA },
        { identifier: 'admin@betaschool.edu', password: 'BetaPrincipal@2026!', expectedRole: 'School Admin', expectedInst: instB },
        { identifier: 'alpha.teacher', password: 'ModernTeacher@2026!', expectedRole: 'Teacher', expectedInst: instA },
        { identifier: 'alpha.staff', password: 'StaffMember@2026!', expectedRole: 'Staff', expectedInst: instA },
        { identifier: 'registrar@alphaschool.edu', password: 'EmailUser@2026!', expectedRole: 'Accountant', expectedInst: instA },
        { identifier: 'parent@alphaschool.edu', password: 'ParentOrig@2026!', expectedRole: 'Parent', expectedInst: instA },
        { identifier: 'alpha.student', password: 'StudentOrig@2026!', expectedRole: 'Student', expectedInst: instA }
      ];

      for (const tc of roleCases) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
          body: JSON.stringify({ identifier: tc.identifier, password: tc.password })
        });
        const body = await res.json();
        assert.equal(res.status, 200, `Role login failed for ${tc.expectedRole}: ${JSON.stringify(body)}`);
        assert.equal(body.user.role, tc.expectedRole);
        assert.equal(body.user.institutionId, tc.expectedInst);

        if (tc.expectedRole === 'Parent') parentToken = body.token;
        if (tc.expectedRole === 'Student') studentToken = body.token;

        // Non-admin roles must be denied admin diagnostics endpoint
        if (['Teacher', 'Staff', 'Accountant', 'Parent', 'Student'].includes(tc.expectedRole)) {
          const diagRes = await fetch(`${baseUrl}/api/v1/diagnostics`, {
            headers: { Authorization: `Bearer ${body.token}` }
          });
          assert.equal(diagRes.status, 403, `Expected 403 on diagnostics for ${tc.expectedRole}`);
        }
      }

      // Platform Developer must not read school operational student roster
      const devStudentsRes = await fetch(`${baseUrl}/api/v1/students`, {
        headers: { Authorization: `Bearer ${nullInstDevToken}` }
      });
      assert.equal(devStudentsRes.status, 403, `Expected 403 for Developer accessing school students, got ${devStudentsRes.status}`);

      // Inactive non-admin and deactivated School Admin must receive 403 ACCOUNT_DEACTIVATED
      const inactiveRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.inactive', password: 'InactiveUser@2026!' })
      });
      assert.equal(inactiveRes.status, 403);
      assert.equal((await inactiveRes.json()).code, 'ACCOUNT_DEACTIVATED');

      const deactAdminRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.oldadmin', password: 'DeactAdmin@2026!' })
      });
      assert.equal(deactAdminRes.status, 403);
      assert.equal((await deactAdminRes.json()).code, 'ACCOUNT_DEACTIVATED');

      // Static security check: neither LoginPage.tsx nor syncEngine.ts stores plaintext passwords in localStorage
      const loginSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/LoginPage.tsx'), 'utf-8');
      const syncSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/syncEngine.ts'), 'utf-8');
      assert.ok(!loginSrc.includes("localStorage.setItem('teqverse_active_auth_creds'"), 'LoginPage.tsx must never store plaintext credentials in localStorage');
      assert.ok(!syncSrc.includes("localStorage.getItem('teqverse_active_auth_creds'"), 'syncEngine.ts must never read/replay plaintext credentials from localStorage');
    });

    // 19. Cross-tenant access rejection
    await test('19. Cross-tenant isolation blocks School B records and rejects X-Institution-Id spoofing with 403 TENANT_VIOLATION', async () => {
      const studentsRes = await fetch(`${baseUrl}/api/v1/students`, {
        headers: { Authorization: `Bearer ${principalToken}` }
      });
      const studentsBody = await studentsRes.json();
      assert.equal(studentsRes.status, 200);
      const ids = (studentsBody.students || []).map((s: any) => s.id);
      assert.ok(ids.includes('stu-alpha-1'), 'School A must see its own student');
      assert.ok(!ids.includes('stu-beta-1'), 'School A must NOT see School B student');

      for (const token of [principalToken, parentToken, studentToken]) {
        const spoofRes = await fetch(`${baseUrl}/api/v1/students`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Institution-Id': instB
          }
        });
        const spoofBody = await spoofRes.json();
        assert.equal(spoofRes.status, 403);
        assert.equal(spoofBody.code, 'TENANT_VIOLATION');
      }
    });

    // 20. Critical immutability test: password_hash & password_salt byte-for-byte unchanged
    await test('20. Existing password_hash and password_salt remain byte-for-byte identical after login (Scrypt & Legacy PBKDF2-SHA512)', async () => {
      const scryptBefore = state.users.find((u: any) => u.id === 'usr-alpha-superadmin-dev');
      const pbkdf2Before = state.users.find((u: any) => u.id === 'usr-alpha-legacy');
      const scryptHashBefore = Buffer.from(scryptBefore.password_hash, 'utf-8');
      const scryptSaltBefore = Buffer.from(scryptBefore.password_salt, 'utf-8');
      const pbkdf2HashBefore = Buffer.from(pbkdf2Before.password_hash, 'utf-8');
      const pbkdf2SaltBefore = Buffer.from(pbkdf2Before.password_salt, 'utf-8');

      const rScrypt = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'jovoo.in@gmail.com', password: 'SuperAdminOrig@2026!' })
      });
      assert.equal(rScrypt.status, 200);

      const rPbkdf2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.principal', password: 'LegacySchool@2026!' })
      });
      assert.equal(rPbkdf2.status, 200);

      const scryptAfter = state.users.find((u: any) => u.id === 'usr-alpha-superadmin-dev');
      const pbkdf2After = state.users.find((u: any) => u.id === 'usr-alpha-legacy');
      assert.equal(Buffer.compare(Buffer.from(scryptAfter.password_hash, 'utf-8'), scryptHashBefore), 0, 'Scrypt password_hash must remain byte-for-byte identical');
      assert.equal(Buffer.compare(Buffer.from(scryptAfter.password_salt, 'utf-8'), scryptSaltBefore), 0, 'Scrypt password_salt must remain byte-for-byte identical');
      assert.equal(Buffer.compare(Buffer.from(pbkdf2After.password_hash, 'utf-8'), pbkdf2HashBefore), 0, 'Legacy PBKDF2 password_hash must remain byte-for-byte identical');
      assert.equal(Buffer.compare(Buffer.from(pbkdf2After.password_salt, 'utf-8'), pbkdf2SaltBefore), 0, 'Legacy PBKDF2 password_salt must remain byte-for-byte identical');
    });

    // 21. Pending workflow states, deactivated School Admin (status='Active', is_active=false), and null-timestamp lockout cooldown
    await test('21. Pending workflow states return exact status codes, deactivated School Admin returns ACCOUNT_DEACTIVATED, and null-timestamp lockout expires safely', async () => {
      const pendingActRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.pending.act', password: 'PendingAct@2026!' })
      });
      assert.equal(pendingActRes.status, 403);
      assert.equal((await pendingActRes.json()).code, 'ACCOUNT_PENDING_ACTIVATION');

      const pendingEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.pending.email', password: 'PendingEmail@2026!' })
      });
      assert.equal(pendingEmailRes.status, 403);
      assert.equal((await pendingEmailRes.json()).code, 'EMAIL_VERIFICATION_REQUIRED');

      const pendingDevRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.pending.dev', password: 'PendingDev@2026!' })
      });
      assert.equal(pendingDevRes.status, 403);
      assert.equal((await pendingDevRes.json()).code, 'DEVELOPER_APPROVAL_REQUIRED');

      // School Admin with status='Active' and is_active=false must return ACCOUNT_DEACTIVATED (NOT EMAIL_VERIFICATION_REQUIRED)
      const inactiveAdminRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.inactive.admin', password: 'InactiveSchoolAdmin@2026!' })
      });
      const inactiveAdminBody = await inactiveAdminRes.json();
      assert.equal(inactiveAdminRes.status, 403);
      assert.equal(inactiveAdminBody.code, 'ACCOUNT_DEACTIVATED');

      // Legacy auto-locked account with updated_at=null & last_login_at=null falls back to created_at for cooldown expiry
      const nullTsRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.nullts.locked', password: 'NullTsLocked@2026!' })
      });
      const nullTsBody = await nullTsRes.json();
      assert.equal(nullTsRes.status, 200, `Expected 200 after null-timestamp cooldown expiry, got ${nullTsRes.status}: ${JSON.stringify(nullTsBody)}`);
      assert.equal(nullTsBody.user.id, 'usr-alpha-null-ts-locked');
    });

    // 22. Unsupported / malformed credential format at login
    await test('22. Unsupported/malformed credential format returns 401 INVALID_CREDENTIALS without 500 and preserves stored hash & salt byte-for-byte', async () => {
      const before = state.users.find((u: any) => u.id === 'usr-alpha-unsupported-format');
      const hashBefore = Buffer.from(before.password_hash, 'utf-8');
      const saltBefore = Buffer.from(before.password_salt, 'utf-8');

      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.unsupported', password: 'AnyPassword@2026!' })
      });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.code, 'INVALID_CREDENTIALS');

      const after = state.users.find((u: any) => u.id === 'usr-alpha-unsupported-format');
      assert.equal(Buffer.compare(Buffer.from(after.password_hash, 'utf-8'), hashBefore), 0, 'Unsupported password_hash must remain untouched');
      assert.equal(Buffer.compare(Buffer.from(after.password_salt, 'utf-8'), saltBefore), 0, 'Unsupported password_salt must remain untouched');
    });

    // 23. Duplicate identity (active conflict vs soft-deleted shadow) & multi-child parent linkage
    await test('23. Duplicate active email fails closed with 409 AMBIGUOUS_IDENTITY, unique username authenticates exact user, soft-deleted shadow never blocks live user, and multi-child parent preserves all linked students', async () => {
      // Ambiguous shared email between two active accounts -> 409 AMBIGUOUS_IDENTITY
      const ambRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'shared@alphaschool.edu', password: 'DupOne@2026!' })
      });
      const ambBody = await ambRes.json();
      assert.equal(ambRes.status, 409, `Expected 409 AMBIGUOUS_IDENTITY, got ${ambRes.status}: ${JSON.stringify(ambBody)}`);
      assert.equal(ambBody.code, 'AMBIGUOUS_IDENTITY');

      // Unique usernames resolve each account deterministically
      const dupOneRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.dup.one', password: 'DupOne@2026!' })
      });
      assert.equal(dupOneRes.status, 200);
      assert.equal((await dupOneRes.json()).user.id, 'usr-alpha-dup-1');

      const dupTwoRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'alpha.dup.two', password: 'DupTwo@2026!' })
      });
      assert.equal(dupTwoRes.status, 200);
      assert.equal((await dupTwoRes.json()).user.id, 'usr-alpha-dup-2');

      // Soft-deleted historical duplicate sharing email does NOT shadow the live active account
      const liveRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'recreated@alphaschool.edu', password: 'RecreatedLive@2026!' })
      });
      const liveBody = await liveRes.json();
      assert.equal(liveRes.status, 200, `Expected 200 when only one non-deleted match exists, got ${liveRes.status}: ${JSON.stringify(liveBody)}`);
      assert.equal(liveBody.user.id, 'usr-alpha-recreated-live');

      // Multi-child parent login returns all linked student IDs
      const multiParentRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': nextTestIp() },
        body: JSON.stringify({ identifier: 'multichild@alphaschool.edu', password: 'MultiParent@2026!' })
      });
      const multiParentBody = await multiParentRes.json();
      assert.equal(multiParentRes.status, 200);
      assert.equal(multiParentBody.user.id, 'usr-alpha-multichild-parent');
      assert.equal(multiParentBody.user.role, 'Parent');
      assert.deepEqual(multiParentBody.user.linkedStudentIds, ['stu-alpha-1', 'stu-alpha-2']);
    });

    // 24. Read-only account diagnostic auditor (all 10 categories + zero secret leakage)
    await test('24. Read-only account diagnostic auditor classifies all 10 categories accurately and leaks zero raw hashes or salts', async () => {
      const secretScrypt = hashPassword('AuditScrypt@2026!');
      const secretPbkdf2 = makeConfirmedLegacyPbkdf2Sha512Hash('AuditLegacy@2026!');
      const secretUnsupportedHash = '$2b$12$AuditSecretUnsupportedHashSentinelValue123456789012';
      const secretUnsupportedSalt = 'deadbeefcafebabe9988776655443322';

      const report = buildAccountAuditReport([
        // Cat 1 + Cat 10: Clean Scrypt active account
        {
          id: 'audit-clean-scrypt',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'clean.scrypt',
          email: 'clean.scrypt@alpha.edu',
          role: 'Teacher',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        // Cat 2 + Cat 10: Clean Legacy PBKDF2-SHA512 active account
        {
          id: 'audit-clean-pbkdf2',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'clean.pbkdf2',
          email: 'clean.pbkdf2@alpha.edu',
          role: 'Principal',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretPbkdf2.hash,
          password_salt: secretPbkdf2.salt
        },
        // Cat 3: Unsupported hash format
        {
          id: 'audit-unsupported',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.unsupported',
          email: 'unsupported@alpha.edu',
          role: 'Staff',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretUnsupportedHash,
          password_salt: secretUnsupportedSalt
        },
        // Cat 4 (auto-locked): failed_attempts >= 5
        {
          id: 'audit-auto-locked',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.autolock',
          email: 'autolock@alpha.edu',
          role: 'Teacher',
          status: 'Active',
          is_active: true,
          is_locked: true,
          failed_attempts: 5,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        // Cat 4 (manual lock): is_locked=true, failed_attempts=0
        {
          id: 'audit-manual-locked',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.manuallock',
          email: 'manuallock@alpha.edu',
          role: 'Accountant',
          status: 'Active',
          is_active: true,
          is_locked: true,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        // Cat 5: Inactive/deactivated
        {
          id: 'audit-inactive',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.inactive',
          email: 'inactive@alpha.edu',
          role: 'School Admin',
          status: 'Active',
          is_active: false,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        // Cat 6: Pending activation
        {
          id: 'audit-pending',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.pending',
          email: 'pending@alpha.edu',
          role: 'School Admin',
          status: 'Pending Email Verification',
          is_active: false,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        // Cat 7: Missing password credentials
        {
          id: 'audit-missing-creds',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.nocreds',
          email: 'nocreds@alpha.edu',
          role: 'Teacher',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: null,
          password_salt: null
        },
        // Cat 8: Duplicate identity pair (2 live accounts sharing email)
        {
          id: 'audit-dup-a',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.dup.a',
          email: 'dup@alpha.edu',
          role: 'Teacher',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        {
          id: 'audit-dup-b',
          institution_id: instA,
          resolved_institution_id: instA,
          username: 'audit.dup.b',
          email: 'DUP@alpha.edu',
          role: 'Staff',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        },
        // Cat 9: Institution relationship missing for school-scoped user
        {
          id: 'audit-orphan',
          institution_id: 'inst-missing',
          resolved_institution_id: null,
          username: 'audit.orphan',
          email: 'orphan@alpha.edu',
          role: 'Teacher',
          status: 'Active',
          is_active: true,
          is_locked: false,
          failed_attempts: 0,
          password_hash: secretScrypt.hash,
          password_salt: secretScrypt.salt
        }
      ]);

      assert.equal(report.readOnlyVerified, true);
      assert.equal(report.totalAccountsExamined, 11);
      assert.equal(report.autoLockedByFailedAttempts, 1);
      assert.equal(report.manuallyLockedAccounts, 1);
      assert.equal(report.categoryCounts['1_supported_password_format'], 8);
      assert.equal(report.categoryCounts['2_legacy_hash_format'], 1);
      assert.equal(report.categoryCounts['3_malformed_or_unsupported_credentials'], 1);
      assert.equal(report.categoryCounts['4_locked_account'], 2);
      assert.equal(report.categoryCounts['5_inactive_account'], 1);
      assert.equal(report.categoryCounts['6_pending_activation'], 1);
      assert.equal(report.categoryCounts['7_missing_password_credentials'], 1);
      assert.equal(report.categoryCounts['8_duplicate_identity_conflict'], 2);
      assert.equal(report.categoryCounts['9_institution_relationship_issue'], 1);
      assert.equal(report.categoryCounts['10_no_identifiable_issue'], 2);
      assert.equal(report.duplicateGroups.emails.length, 1);
      assert.deepEqual(report.duplicateGroups.emails[0].userIds, ['audit-dup-a', 'audit-dup-b']);

      // Critical security assertion: zero raw password_hash or password_salt values anywhere in serialized report
      const serialized = JSON.stringify(report);
      for (const secret of [
        secretScrypt.hash,
        secretScrypt.salt,
        secretPbkdf2.hash,
        secretPbkdf2.salt,
        secretUnsupportedHash,
        secretUnsupportedSalt
      ]) {
        assert.ok(!serialized.includes(secret), 'Audit report must NEVER expose raw password hashes or salts');
      }
    });
  } finally {
    if (origOwnerUserId === undefined) delete process.env.TEQVERSE_PLATFORM_OWNER_USER_ID;
    else process.env.TEQVERSE_PLATFORM_OWNER_USER_ID = origOwnerUserId;
    if (origOwnerInstId === undefined) delete process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID;
    else process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID = origOwnerInstId;

    const restored = JSON.parse(originalSnapshot);
    Object.keys(state).forEach((k) => delete state[k]);
    Object.assign(state, restored);
    db.saveLocalState();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\nExisting-User Auth Restoration Suite: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
