import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { performance } from 'node:perf_hooks';

// Force deterministic isolated local test environment (never touches production PostgreSQL)
process.env.IS_TEST = 'true';
process.env.NODE_ENV = 'test';
delete process.env.DATABASE_URL;
process.env.AADHAAR_HMAC_SECRET = 'teqverse-test-hmac-secret-global-identity-2026-xyz';
process.env.AADHAAR_ENCRYPTION_KEY = 'teqverse-test-aes256-encryption-key-global-identity-2026';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err: any) {
    failed += 1;
    console.error(`  [FAIL] ${name}: ${err?.message || err}`);
  }
}

async function startTestServer(app: any): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function reqJson(
  baseUrl: string,
  method: string,
  path: string,
  body?: any,
  token?: string,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: any; headers: Headers; elapsedMs: number }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders || {})
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const elapsedMs = performance.now() - t0;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, headers: res.headers, elapsedMs };
}

function seedIsolatedFixture(db: any, hashPassword: any) {
  const state = db.getLocalState();
  state.institutions = [
    { id: 'inst-alpha', code: 'ALPHA', name: 'Alpha Public School', status: 'Active' },
    { id: 'inst-beta', code: 'BETA', name: 'Beta International School', status: 'Active' }
  ];
  state.students = [];
  state.staff = [];
  state.guardian_profiles = [];
  state.student_guardians = [];
  state.global_identity_registry = [];
  state.identity_duplicate_reviews = [];
  state.identity_access_audit_logs = [];
  state.identity_counters = {};
  state.user_sessions = [];
  state.user_audit_events = [];
  state.notifications = [];

  const adminPass = hashPassword('AdminPass@2026');
  const teacherPass = hashPassword('TeacherPass@2026');
  const legacySalt = crypto.randomBytes(16).toString('hex');
  const legacyPbkdf2Hash = crypto.pbkdf2Sync('LegacyPass@2026', legacySalt, 100000, 64, 'sha512').toString('hex');
  const scryptExisting = hashPassword('ScryptPass@2026');

  state.users = [
    {
      id: 'usr-admin-alpha',
      institution_id: 'inst-alpha',
      username: 'admin.alpha',
      email: 'admin@alpha.edu',
      phone: '9800000001',
      password_hash: adminPass.hash,
      password_salt: adminPass.salt,
      full_name: 'Alpha School Admin',
      role: 'School Admin',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: 'usr-admin-beta',
      institution_id: 'inst-beta',
      username: 'admin.beta',
      email: 'admin@beta.edu',
      phone: '9800000002',
      password_hash: adminPass.hash,
      password_salt: adminPass.salt,
      full_name: 'Beta School Admin',
      role: 'School Admin',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: 'usr-teacher-alpha',
      institution_id: 'inst-alpha',
      username: 'teacher.alpha',
      email: 'teacher@alpha.edu',
      phone: '9800000003',
      password_hash: teacherPass.hash,
      password_salt: teacherPass.salt,
      full_name: 'Alpha Teacher',
      role: 'Teacher',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: 'usr-legacy-pbkdf2',
      institution_id: 'inst-alpha',
      username: 'legacy.pbkdf2',
      email: 'legacy@alpha.edu',
      phone: '9800000004',
      password_hash: legacyPbkdf2Hash,
      password_salt: legacySalt,
      full_name: 'Legacy PBKDF2 User',
      role: 'Principal',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: 'usr-existing-scrypt',
      institution_id: 'inst-alpha',
      username: 'existing.scrypt',
      email: 'scrypt@alpha.edu',
      phone: '9800000005',
      password_hash: scryptExisting.hash,
      password_salt: scryptExisting.salt,
      full_name: 'Existing Scrypt User',
      role: 'Super Admin',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    }
  ];
  db.saveLocalState();
  return { legacyPbkdf2Hash, legacySalt, scryptHash: scryptExisting.hash, scryptSalt: scryptExisting.salt };
}

async function run() {
  const { default: app, __setStartupStateForTest } = await import('../server/serverApp');
  const { db } = await import('../server/db/connection');
  const { hashPassword, verifyPassword, verifyPasswordAsync } = await import('../server/middleware/auth');
  const { buildSchoolOnboardingAuditReport } = await import('../server/services/identityProvisioningService');

  console.log('\n=== TEQVERSE Global Identity, Flexible Login, Activation & Performance Test Suite ===\n');
  const creds = seedIsolatedFixture(db, hashPassword);
  const { server, baseUrl } = await startTestServer(app);

  try {
    // Obtain tokens for Alpha Admin, Beta Admin, Teacher
    const alphaLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'admin.alpha',
      password: 'AdminPass@2026'
    });
    assert.equal(alphaLogin.status, 200);
    const alphaToken = alphaLogin.data.token;

    const betaLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'admin.beta',
      password: 'AdminPass@2026'
    });
    assert.equal(betaLogin.status, 200);
    const betaToken = betaLogin.data.token;

    const teacherLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
      username: 'teacher.alpha',
      password: 'TeacherPass@2026'
    });
    assert.equal(teacherLogin.status, 200);
    const teacherToken = teacherLogin.data.token;

    // 1. Placeholder Aadhaar rejection & non-UIDAI status
    await test('1. Rejects placeholder Aadhaar numbers and never marks Aadhaar as UIDAI verified', async () => {
      for (const bad of ['000000000000', '111111111111', '123456789012', '987654321098']) {
        const res = await reqJson(baseUrl, 'POST', '/api/v1/students', {
          firstName: 'Fake',
          lastName: 'Test',
          classGrade: 'Grade 5',
          section: 'A',
          dob: '2015-04-12',
          aadhaarNo: bad,
          parentName: 'Test Parent',
          parentPhone: '9811111101'
        }, alphaToken);
        assert.equal(res.status, 400, `Expected 400 for placeholder ${bad}`);
        assert.equal(res.data.code, 'INVALID_AADHAAR_PLACEHOLDER');
      }

      const validRes = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Aarav',
        lastName: 'Reddy',
        classGrade: 'Grade 6',
        section: 'A',
        dob: '2014-05-10',
        aadhaarNo: '482910384721',
        parentName: 'Ramesh Reddy',
        parentPhone: '9811223344',
        parentEmail: 'ramesh.reddy@family.test',
        parentAadhaar: '673920184756'
      }, alphaToken);
      assert.equal(validRes.status, 201);
      assert.equal(validRes.data.student.aadhaarVerificationStatus, 'RECORDED_UNVERIFIED');
      assert.equal(validRes.data.student.aadhaarMasked, 'XXXX-XXXX-4721');
      assert.equal(JSON.stringify(validRes.data).includes('482910384721'), false, 'Raw Aadhaar must never appear in API response');

      // Verify AES-256-GCM encrypted storage inside global_identity_registry
      const state = db.getLocalState();
      const regEntry = (state.global_identity_registry || []).find((r: any) => r.entity_id === validRes.data.id);
      assert.ok(regEntry, 'Student Aadhaar must be recorded in global_identity_registry');
      assert.ok(String(regEntry.aadhaar_encrypted || '').startsWith('v1:'), 'Retained Aadhaar must be AES-256-GCM encrypted');
      assert.equal(String(regEntry.aadhaar_encrypted).includes('482910384721'), false);
    });

    // 2. Same Aadhaar submitted twice in one school -> blocked
    await test('2. Same Aadhaar submitted twice in one school is blocked (409)', async () => {
      const dup = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Aarav',
        lastName: 'Duplicate',
        classGrade: 'Grade 6',
        section: 'B',
        dob: '2014-05-11',
        aadhaarNo: '4829-1038-4721',
        parentName: 'Other Parent',
        parentPhone: '9811223399'
      }, alphaToken);
      assert.equal(dup.status, 409);
      assert.equal(dup.data.code, 'DUPLICATE_IDENTITY_DETECTED');
    });

    // 3. Same Aadhaar submitted in two different schools -> blocked with ZERO cross-school PII leak
    await test('3. Same Aadhaar submitted in a different school is blocked (409) with zero cross-school PII leak', async () => {
      const crossDup = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Different',
        lastName: 'Name',
        classGrade: 'Grade 6',
        section: 'A',
        dob: '2014-08-19',
        aadhaarNo: '482910384721',
        parentName: 'Beta Parent',
        parentPhone: '9822334455'
      }, betaToken);
      assert.equal(crossDup.status, 409);
      assert.equal(crossDup.data.code, 'DUPLICATE_IDENTITY_DETECTED');
      assert.ok(crossDup.data.crossInstitutionMatchCount >= 1);
      const serialized = JSON.stringify(crossDup.data);
      assert.equal(serialized.includes('Alpha Public School'), false, 'Must never leak other school name');
      assert.equal(serialized.includes('Aarav'), false, 'Must never leak other school student name');
      assert.equal(serialized.includes('482910384721'), false, 'Must never leak raw Aadhaar');
    });

    // 4. Parent's Aadhaar used as child's Aadhaar -> blocked
    await test('4. Parent Aadhaar used as child Aadhaar is strictly blocked (inline & cross-role registry)', async () => {
      // Inline same-form rejection
      const inline = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Child',
        lastName: 'SameAadhaar',
        classGrade: 'Grade 4',
        section: 'A',
        dob: '2016-01-15',
        aadhaarNo: '759384726150',
        parentName: 'Guardian One',
        parentPhone: '9833445566',
        parentAadhaar: '759384726150'
      }, alphaToken);
      assert.equal(inline.status, 400);
      assert.equal(inline.data.code, 'PARENT_CHILD_AADHAAR_CONFLICT');

      // Already-registered parent Aadhaar (673920184756) attempted as a student's Aadhaar
      const crossRole = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Child',
        lastName: 'UsingParentAadhaar',
        classGrade: 'Grade 4',
        section: 'A',
        dob: '2016-02-20',
        aadhaarNo: '673920184756',
        parentName: 'Ramesh Reddy',
        parentPhone: '9811223344'
      }, alphaToken);
      assert.equal(crossRole.status, 409);
      assert.equal(crossRole.data.matches[0].matchReason, 'CROSS_ROLE_AADHAAR_CONFLICT');
    });

    // 5 & 6. Same parent with two children in same school AND a child in a DIFFERENT school -> ONE parent account!
    let sharedParentUserId = '';
    let childAlpha1Id = '';
    let childAlpha2Id = '';
    let childBetaId = '';
    let unlinkedBetaStudentId = '';
    await test('5 & 6. One parent has ONE account across siblings in same school AND child in a second school (cross-school switcher + 403 isolation)', async () => {
      const stateBefore = db.getLocalState();
      const firstParent = (stateBefore.users || []).find(
        (u: any) => u.role === 'Parent' && u.email === 'ramesh.reddy@family.test'
      );
      assert.ok(firstParent, 'First child admission should have created parent account');
      sharedParentUserId = firstParent.id;
      childAlpha1Id = firstParent.linked_student_ids[0];

      // Second child in SAME school (Alpha) — shared family mobile 9811223344
      const siblingAlpha = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Ananya',
        lastName: 'Reddy',
        classGrade: 'Grade 3',
        section: 'B',
        dob: '2017-09-14',
        aadhaarNo: '519283746501',
        parentName: 'Ramesh Reddy',
        parentPhone: '9811223344',
        parentEmail: 'ramesh.reddy@family.test',
        parentAadhaar: '673920184756'
      }, alphaToken);
      assert.equal(siblingAlpha.status, 201);
      childAlpha2Id = siblingAlpha.data.id;
      assert.equal(siblingAlpha.data.parentAccount.userId, sharedParentUserId, 'Same-school sibling must reuse existing parent account');
      assert.equal(siblingAlpha.data.parentAccount.createdNew, false);

      // Third child in DIFFERENT school (Beta) — matched by parent Aadhaar HMAC (673920184756)
      const childBeta = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Karthik',
        lastName: 'Reddy',
        classGrade: 'Grade 8',
        section: 'A',
        dob: '2012-11-05',
        aadhaarNo: '839201746519',
        parentName: 'Ramesh Reddy',
        parentPhone: '9811223344',
        parentEmail: 'ramesh.reddy@family.test',
        parentAadhaar: '673920184756'
      }, betaToken);
      assert.equal(childBeta.status, 201);
      childBetaId = childBeta.data.id;
      assert.equal(childBeta.data.parentAccount.userId, sharedParentUserId, 'Cross-school child must reuse the EXACT same parent account');
      assert.equal(childBeta.data.parentAccount.createdNew, false);
      assert.equal(childBeta.data.parentAccount.crossSchoolLinked, true);

      // Verify only ONE parent account exists for Ramesh Reddy across the entire platform
      const allRameshParents = (db.getLocalState().users || []).filter(
        (u: any) => u.role === 'Parent' && u.email === 'ramesh.reddy@family.test'
      );
      assert.equal(allRameshParents.length, 1);
      assert.equal(allRameshParents[0].linked_student_ids.length, 3);

      // Create an unrelated student in Beta school to verify strict 403 isolation
      const unlinkedBeta = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Unrelated',
        lastName: 'Scholar',
        classGrade: 'Grade 8',
        section: 'B',
        dob: '2012-03-22',
        aadhaarNo: '918273645512',
        parentName: 'Other Family',
        parentPhone: '9877665544'
      }, betaToken);
      assert.equal(unlinkedBeta.status, 201);
      unlinkedBetaStudentId = unlinkedBeta.data.id;

      // Activate parent account (also tests custom username during activation!)
      const parentUserRecord = allRameshParents[0];
      const actRes = await reqJson(baseUrl, 'POST', '/api/auth/activate', {
        token: parentUserRecord.activation_token,
        newPassword: 'ParentStrong@2026',
        customUsername: 'ramesh.family'
      });
      assert.equal(actRes.status, 200);
      assert.equal(actRes.data.user.username, 'ramesh.family');
      const parentToken = actRes.data.token;

      // Child switcher endpoint returns all 3 authorized children across Alpha & Beta schools
      const childrenRes = await reqJson(baseUrl, 'GET', '/api/v1/identity/parent/children', undefined, parentToken);
      assert.equal(childrenRes.status, 200);
      assert.equal(childrenRes.data.total, 3);
      const schoolIds = new Set(childrenRes.data.children.map((c: any) => c.institutionId));
      assert.ok(schoolIds.has('inst-alpha') && schoolIds.has('inst-beta'), 'Parent switcher must show children from both schools');

      // Authorized access to Alpha child & Beta child succeeds (200)
      const viewAlphaChild = await reqJson(baseUrl, 'GET', `/api/v1/students/${childAlpha1Id}`, undefined, parentToken);
      assert.equal(viewAlphaChild.status, 200);
      const viewBetaChild = await reqJson(baseUrl, 'GET', `/api/v1/students/${childBetaId}`, undefined, parentToken);
      assert.equal(viewBetaChild.status, 200);

      // Unlinked student in Beta school is STRICTLY blocked (403)
      const viewUnlinked = await reqJson(baseUrl, 'GET', `/api/v1/students/${unlinkedBetaStudentId}`, undefined, parentToken);
      assert.equal(viewUnlinked.status, 403);
      assert.equal(viewUnlinked.data.code, 'FORBIDDEN_NOT_GUARDIAN');
    });

    // 7. Two guardians linked to one student
    await test('7. Two distinct guardians (Father + Mother) are linked cleanly to one student', async () => {
      const res = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Diya',
        lastName: 'Sharma',
        classGrade: 'Grade 5',
        section: 'A',
        dob: '2015-07-08',
        aadhaarNo: '394857612039',
        fatherName: 'Vikram Sharma',
        fatherPhone: '9844556677',
        fatherEmail: 'vikram@sharma.test',
        motherName: 'Meera Sharma',
        motherPhone: '9844556688',
        motherEmail: 'meera@sharma.test'
      }, alphaToken);
      assert.equal(res.status, 201);
      assert.equal(res.data.guardianAccounts.length, 2);
      assert.notEqual(res.data.guardianAccounts[0].userId, res.data.guardianAccounts[1].userId);
    });

    // 8, 9, 10, 11. Shared family mobile, flexible login (mobile/email/username), and fail-closed ambiguous mobile
    await test('8-11. Shared family mobile allowed; login works via mobile/email/username; ambiguous shared mobile fails closed (409)', async () => {
      // Activate child 1 (who shares mobile 9811223344 with parent Ramesh)
      const state = db.getLocalState();
      const childUser = (state.users || []).find((u: any) => u.linked_entity_id === childAlpha1Id && u.role === 'Student');
      assert.ok(childUser, 'Student account should be provisioned with shared family phone');
      assert.equal(childUser.phone, '9811223344');

      const childAct = await reqJson(baseUrl, 'POST', '/api/auth/activate', {
        token: childUser.activation_token,
        newPassword: 'StudentStrong@2026',
        customUsername: 'aarav.reddy01'
      });
      assert.equal(childAct.status, 200);

      // Login via unique mobile (admin.alpha -> 9800000001) -> 200
      const mobileLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: '+91 98000-00001',
        password: 'AdminPass@2026'
      });
      assert.equal(mobileLogin.status, 200);
      assert.equal(mobileLogin.data.user.username, 'admin.alpha');

      // Login via email -> 200
      const emailLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'ramesh.reddy@family.test',
        password: 'ParentStrong@2026'
      });
      assert.equal(emailLogin.status, 200);
      assert.equal(emailLogin.data.user.id, sharedParentUserId);

      // Login via custom username -> 200
      const usernameLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'aarav.reddy01',
        password: 'StudentStrong@2026'
      });
      assert.equal(usernameLogin.status, 200);
      assert.equal(usernameLogin.data.user.id, childUser.id);

      // Login via SHARED family mobile (matches BOTH parent ramesh.family AND student aarav.reddy01) -> MUST fail closed with 409!
      const ambigLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: '9811223344',
        password: 'ParentStrong@2026'
      });
      assert.equal(ambigLogin.status, 409);
      assert.equal(ambigLogin.data.code, 'AMBIGUOUS_MOBILE_IDENTITY');
      assert.equal(ambigLogin.data.requiresUniqueIdentifier, true);
    });

    // 12 & 13. Custom username validation (reject Aadhaar & duplicates) + post-login username change preserving user.id & links
    await test('12 & 13. Rejects Aadhaar/duplicate usernames; post-login PUT /api/auth/username preserves permanent user.id & parent links', async () => {
      const parentLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'ramesh.family',
        password: 'ParentStrong@2026'
      });
      assert.equal(parentLogin.status, 200);
      const pToken = parentLogin.data.token;

      // Aadhaar-shaped username rejected
      const aadhaarUname = await reqJson(baseUrl, 'PUT', '/api/auth/username', {
        newUsername: '482910384721'
      }, pToken);
      assert.equal(aadhaarUname.status, 400);
      assert.equal(aadhaarUname.data.code, 'AADHAAR_NOT_ALLOWED_AS_USERNAME');

      // Duplicate username rejected
      const dupUname = await reqJson(baseUrl, 'PUT', '/api/auth/username', {
        newUsername: 'admin.alpha'
      }, pToken);
      assert.equal(dupUname.status, 409);
      assert.equal(dupUname.data.code, 'USERNAME_TAKEN');

      // Valid custom username change succeeds & preserves userId + all 3 child links
      const changeRes = await reqJson(baseUrl, 'PUT', '/api/auth/username', {
        newUsername: 'ramesh.reddy.home'
      }, pToken);
      assert.equal(changeRes.status, 200);
      assert.equal(changeRes.data.userId, sharedParentUserId);
      assert.equal(changeRes.data.username, 'ramesh.reddy.home');

      // Login works immediately with the new username and retains all 3 linked children
      const relogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'ramesh.reddy.home',
        password: 'ParentStrong@2026'
      });
      assert.equal(relogin.status, 200);
      assert.equal(relogin.data.user.id, sharedParentUserId);
      const childrenAfter = await reqJson(baseUrl, 'GET', '/api/v1/identity/parent/children', undefined, relogin.data.token);
      assert.equal(childrenAfter.status, 200);
      assert.equal(childrenAfter.data.total, 3);
    });

    // 14. Concurrent admissions, Idempotency-Key replay, and failed provisioning + retry
    await test('14. Concurrent admissions, idempotent duplicate form submit, and failed provisioning safe retry', async () => {
      const idemKey = `idem-${crypto.randomUUID()}`;
      const payload = {
        firstName: 'Kabir',
        lastName: 'Patel',
        classGrade: 'Grade 7',
        section: 'A',
        dob: '2013-06-15',
        aadhaarNo: '293847561029',
        parentName: 'Suresh Patel',
        parentPhone: '9855667788'
      };
      const first = await reqJson(baseUrl, 'POST', '/api/v1/students', payload, alphaToken, { 'Idempotency-Key': idemKey });
      const replay = await reqJson(baseUrl, 'POST', '/api/v1/students', payload, alphaToken, { 'Idempotency-Key': idemKey });
      assert.equal(first.status, 201);
      assert.equal(replay.status, 200);
      assert.equal(replay.data.id, first.data.id);
      assert.equal(replay.data.idempotentReplay, true);

      // Concurrent 3 distinct student admissions -> strictly unique public IDs
      const concurrent = await Promise.all([1, 2, 3].map((idx) =>
        reqJson(baseUrl, 'POST', '/api/v1/students', {
          firstName: `Conc${idx}`,
          lastName: 'Scholar',
          classGrade: 'Grade 7',
          section: 'B',
          dob: `2013-01-1${idx}`,
          aadhaarNo: `61728394051${idx}`,
          parentName: `Parent ${idx}`,
          parentPhone: `986600000${idx}`
        }, alphaToken)
      ));
      const ids = new Set(concurrent.map(r => r.data.student.publicId));
      assert.equal(ids.size, 3);

      // Failed provisioning -> retry creates account without duplicating student
      const failedProv = await reqJson(baseUrl, 'POST', '/api/v1/students', {
        firstName: 'Retry',
        lastName: 'Student',
        classGrade: 'Grade 7',
        section: 'C',
        dob: '2013-02-18',
        aadhaarNo: '718293046512',
        parentName: 'Retry Parent',
        parentPhone: '9866000099',
        simulateProvisioningFailure: true
      }, alphaToken);
      assert.equal(failedProv.status, 201);
      assert.equal(failedProv.data.provisioningFailed, true);

      const retryRes = await reqJson(baseUrl, 'POST', '/api/v1/identity/provisioning/retry', {
        entityType: 'student',
        entityId: failedProv.data.id
      }, alphaToken);
      assert.equal(retryRes.status, 200);
      assert.ok(retryRes.data.account?.username);
    });

    // 15. Existing PBKDF2 & Scrypt password compatibility + byte-for-byte hash/salt preservation
    await test('15. Existing legacy PBKDF2 and Scrypt accounts authenticate cleanly with zero hash/salt mutation', async () => {
      const pbkdf2Res = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'legacy.pbkdf2',
        password: 'LegacyPass@2026'
      }, undefined, { 'X-Forwarded-For': '10.88.0.1' });
      assert.equal(pbkdf2Res.status, 200);

      const scryptRes = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'existing.scrypt',
        password: 'ScryptPass@2026'
      }, undefined, { 'X-Forwarded-For': '10.88.0.2' });
      assert.equal(scryptRes.status, 200);

      const state = db.getLocalState();
      const legacyRow = state.users.find((u: any) => u.id === 'usr-legacy-pbkdf2');
      const scryptRow = state.users.find((u: any) => u.id === 'usr-existing-scrypt');
      assert.equal(legacyRow.password_hash, creds.legacyPbkdf2Hash, 'PBKDF2 hash must remain byte-for-byte identical');
      assert.equal(legacyRow.password_salt, creds.legacySalt, 'PBKDF2 salt must remain byte-for-byte identical');
      assert.equal(scryptRow.password_hash, creds.scryptHash, 'Scrypt hash must remain byte-for-byte identical');
      assert.equal(scryptRow.password_salt, creds.scryptSalt, 'Scrypt salt must remain byte-for-byte identical');
    });

    // 16. Startup liveness/readiness probes, SERVICE_STARTING/FAILED 503 handling, session persistence & logout
    await test('16. /api/health/live & /ready probes, 503 startup diagnostics (never INVALID_CREDENTIALS), session persistence & logout', async () => {
      const liveRes = await reqJson(baseUrl, 'GET', '/api/health/live');
      assert.equal(liveRes.status, 200);
      assert.equal(String(liveRes.data.status).toLowerCase(), 'alive');

      const readyOk = await reqJson(baseUrl, 'GET', '/api/health/ready');
      assert.equal(readyOk.status, 200);
      assert.equal(readyOk.data.ready, true);

      // Simulate startup failure -> /ready returns 503 with safe diagnosticCode (zero secrets), /login returns 503 SERVICE_INITIALIZATION_FAILED
      __setStartupStateForTest({ status: 'failed', code: 'DATABASE_CONNECT_TIMEOUT' });
      try {
        const readyFail = await reqJson(baseUrl, 'GET', '/api/health/ready');
        assert.equal(readyFail.status, 503);
        assert.equal(readyFail.data.ready, false);
        assert.equal(readyFail.data.diagnostics?.code, 'DATABASE_CONNECT_TIMEOUT');
        assert.equal(JSON.stringify(readyFail.data).includes('postgres://'), false);

        const loginFail = await reqJson(baseUrl, 'POST', '/api/auth/login', {
          username: 'admin.alpha',
          password: 'AdminPass@2026'
        }, undefined, { 'X-Forwarded-For': '10.88.0.3' });
        assert.equal(loginFail.status, 503);
        assert.equal(loginFail.data.code, 'SERVICE_INITIALIZATION_FAILED');
        assert.equal(loginFail.data.diagnosticCode, 'DATABASE_CONNECT_TIMEOUT');
        assert.notEqual(loginFail.data.code, 'INVALID_CREDENTIALS');

        // Simulate starting -> 503 SERVICE_STARTING
        __setStartupStateForTest({ status: 'starting', code: 'INITIALIZING' });
        const loginStarting = await reqJson(baseUrl, 'POST', '/api/auth/login', {
          username: 'admin.alpha',
          password: 'AdminPass@2026'
        }, undefined, { 'X-Forwarded-For': '10.88.0.4' });
        assert.equal(loginStarting.status, 503);
        assert.equal(loginStarting.data.code, 'SERVICE_STARTING');
      } finally {
        __setStartupStateForTest({ status: 'ready', code: 'READY' });
      }

      // Session persistence (/api/auth/me) and logout revocation
      const sessLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'admin.alpha',
        password: 'AdminPass@2026'
      }, undefined, { 'X-Forwarded-For': '10.88.0.5' });
      assert.equal(sessLogin.status, 200);
      assert.ok(sessLogin.headers.get('server-timing'), 'Login response should include Server-Timing breakdown');
      const meBefore = await reqJson(baseUrl, 'GET', '/api/auth/me', undefined, sessLogin.data.token);
      assert.equal(meBefore.status, 200);
      const logoutRes = await reqJson(baseUrl, 'POST', '/api/auth/logout', {}, sessLogin.data.token);
      assert.equal(logoutRes.status, 200);
      const meAfter = await reqJson(baseUrl, 'GET', '/api/auth/me', undefined, sessLogin.data.token);
      assert.equal(meAfter.status, 401);
    });

    // 17. RBAC, cross-tenant rejection, and read-only audit report
    await test('17. RBAC & cross-tenant isolation enforced; read-only audit detects shared mobiles & multi-child parents with zero mutations', async () => {
      // Teacher cannot view onboarding audit (403)
      const teacherAudit = await reqJson(baseUrl, 'GET', '/api/v1/identity/onboarding-audit', undefined, teacherToken);
      assert.equal(teacherAudit.status, 403);

      // Alpha admin cannot view Beta student (404/403)
      const crossTenantRead = await reqJson(baseUrl, 'GET', `/api/v1/students/${childBetaId}`, undefined, alphaToken);
      assert.ok(crossTenantRead.status === 404 || crossTenantRead.status === 403);

      // Read-only audit report includes sharedMobileGroups & parentsWithMultipleChildren
      const stateSnapshot = db.getLocalState();
      const userCountBefore = stateSnapshot.users.length;
      const report = buildSchoolOnboardingAuditReport({
        scope: 'PLATFORM',
        institutions: stateSnapshot.institutions,
        students: stateSnapshot.students,
        staff: stateSnapshot.staff,
        users: stateSnapshot.users,
        guardianProfiles: stateSnapshot.guardian_profiles
      });
      assert.equal(report.readOnlyVerified, true);
      assert.ok(report.summary.sharedMobileGroups >= 1, 'Audit must detect shared family mobile group');
      assert.ok(report.summary.parentsWithMultipleChildren >= 1, 'Audit must detect parent with multiple children');
      assert.equal(db.getLocalState().users.length, userCountBefore, 'Audit must perform zero mutations');
    });

    // 18. Real Before-vs-After Login Performance Benchmark
    await test('18. Real Before-vs-After Login Performance Benchmark (sync-blocking vs async non-blocking + Server-Timing)', async () => {
      const sample = hashPassword('BenchPass@2026');

      // Measure baseline synchronous event-loop blocking (5 concurrent simulated requests)
      const tSyncStart = performance.now();
      let maxEventLoopLagSyncMs = 0;
      const syncTimer = setInterval(() => {
        const expected = performance.now();
        maxEventLoopLagSyncMs = Math.max(maxEventLoopLagSyncMs, expected - tSyncStart);
      }, 5);
      for (let i = 0; i < 5; i++) {
        assert.equal(verifyPassword('BenchPass@2026', sample.salt, sample.hash), true);
      }
      clearInterval(syncTimer);
      const sync5TotalMs = performance.now() - tSyncStart;

      // Measure optimized async libuv worker-thread verification (5 concurrent requests)
      const tAsyncStart = performance.now();
      const asyncResults = await Promise.all(
        Array.from({ length: 5 }, () => verifyPasswordAsync('BenchPass@2026', sample.salt, sample.hash))
      );
      const async5TotalMs = performance.now() - tAsyncStart;
      assert.ok(asyncResults.every(Boolean));

      // Measure real HTTP POST /api/auth/login (single + 5 concurrent users from distinct client IPs)
      const singleLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        username: 'existing.scrypt',
        password: 'ScryptPass@2026'
      }, undefined, { 'X-Forwarded-For': '10.99.0.10' });
      assert.equal(singleLogin.status, 200);
      const serverTiming = singleLogin.headers.get('server-timing') || '';

      const tConcStart = performance.now();
      const concLogins = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          reqJson(baseUrl, 'POST', '/api/auth/login', {
            username: 'existing.scrypt',
            password: 'ScryptPass@2026'
          }, undefined, { 'X-Forwarded-For': `10.99.0.${20 + idx}` })
        )
      );
      const conc5HttpMs = performance.now() - tConcStart;
      assert.ok(concLogins.every(r => r.status === 200));

      console.log('\n  --- Measured Login Performance Benchmark ---');
      console.log(`  Single POST /api/auth/login HTTP wall time : ${singleLogin.elapsedMs.toFixed(1)} ms`);
      console.log(`  Server-Timing breakdown                    : ${serverTiming}`);
      console.log(`  5x Sync blocking scryptSync (old baseline) : ${sync5TotalMs.toFixed(1)} ms`);
      console.log(`  5x Async worker verifyPasswordAsync (new)  : ${async5TotalMs.toFixed(1)} ms`);
      console.log(`  5x Concurrent HTTP POST /api/auth/login    : ${conc5HttpMs.toFixed(1)} ms`);
      console.log('  --------------------------------------------\n');

      assert.ok(singleLogin.elapsedMs < 1500, `Single login should complete well under 1.5s (observed ${singleLogin.elapsedMs.toFixed(1)}ms)`);
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
