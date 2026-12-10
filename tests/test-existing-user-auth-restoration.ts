/**
 * Regression test suite for TEQVERSE existing-user authentication restoration:
 * - Username / email / email-as-username normalization & trimming
 * - Legacy PBKDF2-SHA512 and modern scrypt password hash verification
 * - Cookie & Bearer session persistence across simulated browser refresh (/api/auth/me)
 * - Session revocation on logout + re-login with original credentials
 * - Tenant isolation across two schools (no cross-school data leakage)
 * - Consistent active/deactivated/missing-institution status enforcement
 * - Database errors returning 503 DATABASE_UNAVAILABLE (never 401 Invalid credentials)
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';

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

function makeLegacyPbkdf2Hash(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { salt, hash };
}

function extractCookiePair(setCookie: string | string[] | undefined): string {
  const raw = Array.isArray(setCookie) ? setCookie.find(c => c.startsWith('teqverse_auth_token=')) : setCookie;
  assert.ok(raw, 'Expected teqverse_auth_token Set-Cookie header');
  return raw.split(';')[0];
}

async function run(): Promise<void> {
  const [{ default: app }, { db }, { hashPassword, verifyPassword }] = await Promise.all([
    import('../server/serverApp'),
    import('../server/db/connection'),
    import('../server/middleware/auth')
  ]);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const state = db.getLocalState();
  const originalSnapshot = JSON.stringify(state);

  const instA = 'inst-auth-test-alpha';
  const instB = 'inst-auth-test-beta';

  const legacyCreds = makeLegacyPbkdf2Hash('LegacySchool@2026!');
  const scryptCreds = hashPassword('ModernTeacher@2026!');
  const emailAsUsernameCreds = hashPassword('EmailUser@2026!');
  const schoolBCreds = hashPassword('BetaPrincipal@2026!');
  const inactiveCreds = hashPassword('InactiveUser@2026!');
  const deactivatedAdminCreds = hashPassword('DeactAdmin@2026!');
  const orphanCreds = hashPassword('OrphanUser@2026!');

  try {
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
        id: 'usr-alpha-legacy',
        institution_id: instA,
        username: ' alpha.principal ',
        email: ' Principal@AlphaSchool.edu ',
        password_salt: legacyCreds.salt,
        password_hash: legacyCreds.hash,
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
        password_salt: scryptCreds.salt,
        password_hash: scryptCreds.hash,
        full_name: 'Smt. Anitha Devi',
        role: 'Teacher',
        designation: 'Science Faculty',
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

    console.log('\nRunning Existing-User Auth Restoration Regression Suite...');

    await test('verifyPassword supports scrypt$, scrypt$salt$hash, pbkdf2$iter$hash, and legacy raw PBKDF2-SHA512', async () => {
      const s = hashPassword('Pass@1234!');
      assert.equal(verifyPassword('Pass@1234!', s.salt, s.hash), true);
      assert.equal(verifyPassword('Pass@1234!', ` ${s.salt} `, ` ${s.hash} `), true);
      assert.equal(verifyPassword('Wrong@1234!', s.salt, s.hash), false);

      const embeddedHash = `scrypt$${s.salt}$${s.hash.slice(7)}`;
      assert.equal(verifyPassword('Pass@1234!', '', embeddedHash), true);
      assert.equal(verifyPassword('Wrong@1234!', '', embeddedHash), false);

      const leg = makeLegacyPbkdf2Hash('Legacy@1234!');
      assert.equal(verifyPassword('Legacy@1234!', leg.salt, leg.hash), true);
      assert.equal(verifyPassword('Legacy@1234!', leg.salt, `pbkdf2$100000$${leg.hash}`), true);
      assert.equal(verifyPassword('Wrong@1234!', leg.salt, leg.hash), false);
    });

    let alphaToken = '';
    let alphaCookie = '';

    await test('Existing user with legacy PBKDF2 hash logs in via case-insensitive email without changing stored hash or salt', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: '  PRINCIPAL@ALPHASCHOOL.EDU  ',
          password: 'LegacySchool@2026!'
        })
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.success, true);
      assert.equal(body.user.id, 'usr-alpha-legacy');
      assert.equal(body.user.role, 'Principal');
      assert.equal(body.user.institutionId, instA);
      assert.equal(body.user.institutionName, 'Alpha Model High School');
      assert.equal(body.user.institutionCode, 'ALPHA-01');
      assert.equal(body.user.academicYear, '2026-2027');

      alphaToken = body.token;
      alphaCookie = extractCookiePair(res.headers.get('set-cookie') || undefined);

      // Login must never rewrite an existing user's credential material.
      const updatedUser = state.users.find((u: any) => u.id === 'usr-alpha-legacy');
      assert.equal(updatedUser.password_hash, legacyCreds.hash, 'Existing password hash must remain byte-for-byte unchanged');
      assert.equal(updatedUser.password_salt, legacyCreds.salt, 'Existing password salt must remain byte-for-byte unchanged');
    });

    await test('Same existing user logs in by username with original password after hash upgrade', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'alpha.principal',
          password: 'LegacySchool@2026!'
        })
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.user.id, 'usr-alpha-legacy');
      assert.equal(body.user.institutionId, instA);
    });

    await test('Existing user whose email is stored in username column (email=null) authenticates cleanly', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'REGISTRAR@ALPHASCHOOL.EDU',
          password: 'EmailUser@2026!'
        })
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.user.id, 'usr-alpha-email-username');
      assert.equal(body.user.role, 'Accountant');
      assert.equal(body.user.institutionId, instA);
    });

    await test('Simulated browser refresh restores full session & institution metadata via HttpOnly cookie alone', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        method: 'GET',
        headers: { Cookie: alphaCookie }
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(body)}`);
      assert.equal(body.authenticated, true);
      assert.equal(body.user.id, 'usr-alpha-legacy');
      assert.equal(body.user.role, 'Principal');
      assert.equal(body.user.designation, 'School Principal');
      assert.equal(body.user.institutionId, instA);
      assert.equal(body.user.institutionName, 'Alpha Model High School');
      assert.equal(body.user.institutionCode, 'ALPHA-01');
      assert.equal(body.user.academicYear, '2026-2027');
      assert.equal(body.institution?.id, instA);
    });

    await test('Multi-school isolation: School A sees only School A students and cannot spoof X-Institution-Id', async () => {
      const studentsRes = await fetch(`${baseUrl}/api/v1/students`, {
        headers: { Authorization: `Bearer ${alphaToken}` }
      });
      const studentsBody = await studentsRes.json();
      assert.equal(studentsRes.status, 200);
      const ids = (studentsBody.students || []).map((s: any) => s.id);
      assert.ok(ids.includes('stu-alpha-1'), 'School A must see its own student');
      assert.ok(!ids.includes('stu-beta-1'), 'School A must NOT see School B student');

      const spoofRes = await fetch(`${baseUrl}/api/v1/students`, {
        headers: {
          Authorization: `Bearer ${alphaToken}`,
          'X-Institution-Id': instB
        }
      });
      const spoofBody = await spoofRes.json();
      assert.equal(spoofRes.status, 403);
      assert.equal(spoofBody.code, 'TENANT_VIOLATION');
    });

    await test('Logout revokes cookie session, clears cookie, blocks refresh, and allows clean re-login', async () => {
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: alphaCookie }
      });
      assert.equal(logoutRes.status, 200);
      const clearedCookie = logoutRes.headers.get('set-cookie') || '';
      assert.ok(clearedCookie.includes('Max-Age=0'), `Expected Max-Age=0 in cleared cookie: ${clearedCookie}`);

      const afterLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: alphaCookie }
      });
      const afterLogoutBody = await afterLogoutMe.json();
      assert.equal(afterLogoutMe.status, 401);
      assert.equal(afterLogoutBody.code, 'SESSION_REVOKED');

      // Re-login cleanly with original password
      const reloginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'alpha.principal',
          password: 'LegacySchool@2026!'
        })
      });
      assert.equal(reloginRes.status, 200);
    });

    await test('Inactive non-admin and deactivated School Admin receive 403 ACCOUNT_DEACTIVATED at login', async () => {
      const r1 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'alpha.inactive',
          password: 'InactiveUser@2026!'
        })
      });
      const b1 = await r1.json();
      assert.equal(r1.status, 403);
      assert.equal(b1.code, 'ACCOUNT_DEACTIVATED');

      const r2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'alpha.oldadmin',
          password: 'DeactAdmin@2026!'
        })
      });
      const b2 = await r2.json();
      assert.equal(r2.status, 403);
      assert.equal(b2.code, 'ACCOUNT_DEACTIVATED');
    });

    await test('User linked to missing institution returns 403 INSTITUTION_NOT_FOUND instead of 401 Invalid credentials', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'orphan.user',
          password: 'OrphanUser@2026!'
        })
      });
      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.code, 'INSTITUTION_NOT_FOUND');
    });

    await test('PostgreSQL query error returns 503 DATABASE_UNAVAILABLE (never 401 Invalid credentials)', async () => {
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'alpha.teacher',
            password: 'ModernTeacher@2026!'
          })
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
  } finally {
    // Restore original local state cleanly without leaving test accounts behind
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
