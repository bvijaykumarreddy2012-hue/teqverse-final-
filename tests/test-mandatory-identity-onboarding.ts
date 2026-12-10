/**
 * TEQVERSE ERP — Comprehensive 20-Scenario Mandatory Identity, Admission,
 * Staff Onboarding & Automatic Login Credentials Regression Suite
 *
 * Covers all 20 required scenarios:
 *  1. New student admission (monotonic ID, masked Aadhaar, unique login, zero raw Aadhaar/HMAC leak)
 *  2. New parent account (including mobile-only parent without email -> MOBILE_OTP activation)
 *  3. Existing parent with a second child (reuses exact parent account, links both siblings)
 *  4. Two guardians linked to one child (Father + Mother both linked via student_guardians)
 *  5. New staff hiring (monotonic ID, unique login, masked Aadhaar, zero dummy defaults)
 *  6. Unique username generation across schools & roles
 *  7. Duplicate Aadhaar detection via keyed HMAC-SHA256 (same-school + cross-school minimum-disclosure + override approval)
 *  8. Alternative identity verification (Birth Certificate / APAAR when Aadhaar unavailable)
 *  9. Concurrent admission submissions (unique monotonic IDs & usernames, parent reused cleanly)
 * 10. Duplicate form submission (Idempotency-Key replay returns existing record cleanly)
 * 11. Account provisioning failure and safe retry (no duplicate student created on retry)
 * 12. Parent-child authorization (Parent accesses linked children only, blocked from unlinked student)
 * 13. Student self-access restrictions (Student accesses own record only, denied admin routes)
 * 14. Staff role authorization (Teacher denied admin identity routes; Principal allowed onboarding review but blocked from Super Admin escalation)
 * 15. Cross-school access rejection (School A admin denied School B records & duplicate reviews)
 * 16. Existing account preservation (pre-existing users keep exact ID, username, role, institution)
 * 17. Existing password hash and salt preservation (byte-for-byte identical after onboarding & audit)
 * 18. Web-to-APK synchronization (sync pull returns newly admitted student & hired staff)
 * 19. APK-to-Web synchronization (Android sync push reflects on Web students & staff endpoints)
 * 20. Refresh and session persistence (activate -> private password -> /api/auth/me persistence + read-only audit)
 */

process.env.IS_TEST = 'true';
process.env.AADHAAR_HMAC_SECRET = 'teqverse-test-hmac-secret-key-2026-v1';

import assert from 'node:assert/strict';
import http from 'node:http';
import { validateUsername } from '../src/utils/usernameValidation';

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

function record(id: string, name: string, passed: boolean, detail: string) {
  results.push({ id, name, passed, detail });
  const badge = passed ? 'PASS' : 'FAIL';
  console.log(`[${badge}] ${id} — ${name}: ${detail}`);
}

async function apiReq(
  baseUrl: string,
  method: string,
  path: string,
  token: string | null,
  body?: any,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: any; headers: Headers }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders || {})
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data, headers: res.headers };
}

async function runSuite() {
  const [
    { default: app },
    { db },
    { hashPassword, generateToken },
    { computeAadhaarHmac }
  ] = await Promise.all([
    import('../server/serverApp'),
    import('../server/db/connection'),
    import('../server/middleware/auth'),
    import('../server/services/identityProvisioningService')
  ]);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const state = db.getLocalState();
  const originalStateSnapshot = JSON.stringify(state);
  const runId = Date.now().toString().slice(-6);
  const instA = `inst-id-alpha-${runId}`;
  const instB = `inst-id-beta-${runId}`;

  if (!state.institutions) state.institutions = [];
  if (!state.users) state.users = [];
  if (!state.students) state.students = [];
  if (!state.staff) state.staff = [];
  if (!state.identity_policies) state.identity_policies = [];

  state.institutions.push(
    { id: instA, name: 'Alpha Public School', code: 'ALP', status: 'Active' },
    { id: instB, name: 'Beta International Academy', code: 'BET', status: 'Active' }
  );

  // Ensure both schools auto-provision students, parents, teachers, staff
  for (const instId of [instA, instB]) {
    state.identity_policies.push({
      institution_id: instId,
      student_prefix: 'STU',
      teacher_prefix: 'TCH',
      staff_prefix: 'STF',
      parent_prefix: 'PAR',
      username_format: '{PREFIX}-{YEAR}-{SEQUENCE}',
      sequence_padding: 4,
      auto_provision_students: true,
      auto_provision_teachers: true,
      auto_provision_staff: true,
      auto_provision_parents: true,
      require_activation: true,
      activation_token_expiry_hours: 48,
      password_min_length: 8
    });
  }

  // Seed pre-existing users (School A Admin, Principal, Teacher, Legacy Existing User, School B Admin)
  const legacyCreds = hashPassword(`LegacyStrong#${runId}`);
  const legacyUserId = `usr-legacy-${runId}`;
  const legacyUserRecord = {
    id: legacyUserId,
    institution_id: instA,
    username: `legacy_admin_${runId}`,
    email: `legacy.admin.${runId}@alpha.edu`,
    password_hash: legacyCreds.hash,
    password_salt: legacyCreds.salt,
    full_name: 'Legacy School Admin',
    role: 'School Admin',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0,
    created_at: new Date().toISOString()
  };

  const principalUser = {
    id: `usr-prin-${runId}`,
    institution_id: instA,
    username: `principal_${runId}`,
    email: `principal.${runId}@alpha.edu`,
    ...hashPassword(`PrinPass#${runId}`),
    full_name: 'Dr. Kavita Rao',
    role: 'Principal',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0
  };

  const teacherUser = {
    id: `usr-tchr-${runId}`,
    institution_id: instA,
    username: `teacher_${runId}`,
    email: `teacher.${runId}@alpha.edu`,
    ...hashPassword(`TchrPass#${runId}`),
    full_name: 'Ramesh Iyer',
    role: 'Teacher',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0
  };

  const adminBUser = {
    id: `usr-adminb-${runId}`,
    institution_id: instB,
    username: `admin_beta_${runId}`,
    email: `admin.${runId}@beta.edu`,
    ...hashPassword(`BetaPass#${runId}`),
    full_name: 'Beta School Admin',
    role: 'School Admin',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0
  };

  state.users.push(
    legacyUserRecord,
    { ...principalUser, password_hash: principalUser.hash, password_salt: principalUser.salt },
    { ...teacherUser, password_hash: teacherUser.hash, password_salt: teacherUser.salt },
    { ...adminBUser, password_hash: adminBUser.hash, password_salt: adminBUser.salt }
  );
  db.saveLocalState();

  const loginAs = async (username: string, password: string): Promise<string> => {
    const res = await apiReq(baseUrl, 'POST', '/api/auth/login', null, { username, password });
    assert.strictEqual(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
    assert.ok(res.data?.token, `Missing token for ${username}`);
    return res.data.token;
  };

  const tokenAdminA = await loginAs(legacyUserRecord.username, `LegacyStrong#${runId}`);
  const tokenPrincipalA = await loginAs(principalUser.username, `PrinPass#${runId}`);
  const tokenTeacherA = await loginAs(teacherUser.username, `TchrPass#${runId}`);
  const tokenAdminB = await loginAs(adminBUser.username, `BetaPass#${runId}`);

  // Snapshot original legacy credentials for Scenarios 16 & 17
  const originalLegacySnapshot = {
    id: legacyUserRecord.id,
    username: legacyUserRecord.username,
    role: legacyUserRecord.role,
    institution_id: legacyUserRecord.institution_id,
    password_hash: legacyUserRecord.password_hash,
    password_salt: legacyUserRecord.password_salt
  };

  try {
    // -----------------------------------------------------------------------
    // SCENARIO 1: New Student Admission + Keyed Aadhaar HMAC + Privacy
    // -----------------------------------------------------------------------
    const student1Aadhaar = `43218765${runId.slice(-4)}`;
    const expectedHmac = computeAadhaarHmac(student1Aadhaar);
    const stu1Res = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'Aarav',
      lastName: 'Reddy',
      dob: '2014-05-14',
      gender: 'Male',
      classGrade: 'Grade 6',
      section: 'A',
      academicYear: '2026-2027',
      aadhaarNo: student1Aadhaar,
      aadhaarVerificationStatus: 'OFFLINE_VERIFIED',
      aadhaarVerificationRef: `KYC-REF-${runId}`,
      fatherName: 'Srinivas Reddy',
      fatherPhone: `98490${runId.slice(-5)}`,
      parentName: 'Srinivas Reddy',
      parentPhone: `98490${runId.slice(-5)}`
      // Deliberately NO parentEmail or studentEmail (testing mobile-only activation!)
    });

    const stu1BodyStr = JSON.stringify(stu1Res.data || {});
    const stu1NoRawLeak =
      !stu1BodyStr.includes(student1Aadhaar) &&
      !stu1BodyStr.includes(String(expectedHmac.hmac));
    const stu1PublicIdOk = /^ALP-STU-\d{6}$/.test(String(stu1Res.data?.publicId || ''));
    const stu1Acct = stu1Res.data?.provisionedAccount;

    record(
      'SC-01',
      'New student admission (monotonic ID, masked Aadhaar, unique login, zero raw leak)',
      stu1Res.status === 201 &&
        stu1PublicIdOk &&
        stu1Res.data?.student?.aadhaarMasked === `XXXX-XXXX-${student1Aadhaar.slice(-4)}` &&
        stu1NoRawLeak &&
        Boolean(stu1Acct?.username) &&
        validateUsername(stu1Acct.username).valid &&
        stu1Acct?.status === 'Pending Activation',
      `status=${stu1Res.status}, publicId=${stu1Res.data?.publicId}, masked=${stu1Res.data?.student?.aadhaarMasked}, username=${stu1Acct?.username}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 2: New Mobile-Only Parent Account (email NOT mandatory)
    // -----------------------------------------------------------------------
    const par1Acct = stu1Res.data?.parentAccount;
    record(
      'SC-02',
      'New parent account created without email (MOBILE_OTP channel)',
      Boolean(par1Acct?.userId) &&
        par1Acct?.createdNew === true &&
        /^ALP-PAR-\d{6}$/.test(String(par1Acct?.publicId || '')) &&
        par1Acct?.activationChannel === 'MOBILE_OTP' &&
        validateUsername(par1Acct.username).valid,
      `parentUser=${par1Acct?.username}, publicId=${par1Acct?.publicId}, channel=${par1Acct?.activationChannel}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 3: Existing Parent With Second Child (sibling reuse)
    // -----------------------------------------------------------------------
    const stu2Res = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'Ananya',
      lastName: 'Reddy',
      dob: '2016-08-21',
      gender: 'Female',
      classGrade: 'Grade 4',
      section: 'B',
      fatherName: 'Srinivas Reddy',
      fatherPhone: `98490${runId.slice(-5)}`,
      parentName: 'Srinivas Reddy',
      parentPhone: `98490${runId.slice(-5)}`
    });
    const par2Acct = stu2Res.data?.parentAccount;
    record(
      'SC-03',
      'Existing parent with second child reuses same parent account & links both siblings',
      stu2Res.status === 201 &&
        par2Acct?.userId === par1Acct?.userId &&
        par2Acct?.createdNew === false &&
        par2Acct?.existingAccountLinked === true &&
        Array.isArray(par2Acct?.linkedStudentIds) &&
        par2Acct.linkedStudentIds.includes(stu1Res.data.id) &&
        par2Acct.linkedStudentIds.includes(stu2Res.data.id),
      `reusedUserId=${par2Acct?.userId === par1Acct?.userId}, linkedCount=${par2Acct?.linkedStudentIds?.length}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 4: Two Guardians Linked to One Child (Father + Mother)
    // -----------------------------------------------------------------------
    const stu3Res = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'Diya',
      lastName: 'Menon',
      dob: '2015-03-11',
      gender: 'Female',
      classGrade: 'Grade 5',
      section: 'A',
      fatherName: 'Arun Menon',
      fatherPhone: `98110${runId.slice(-5)}`,
      fatherEmail: `arun.menon.${runId}@mail.in`,
      motherName: 'Lakshmi Menon',
      motherPhone: `98119${runId.slice(-5)}`,
      motherEmail: `lakshmi.menon.${runId}@mail.in`
    });
    const guardians3 = stu3Res.data?.guardianAccounts || [];
    const guardianLinks3 = (db.getLocalState().student_guardians || []).filter(
      (g: any) => g.student_id === stu3Res.data?.id && g.institution_id === instA
    );
    record(
      'SC-04',
      'Two guardians linked to one child (Father + Mother accounts & student_guardians links)',
      stu3Res.status === 201 &&
        guardians3.length === 2 &&
        guardians3[0].userId !== guardians3[1].userId &&
        guardianLinks3.length >= 2,
      `guardianAccounts=${guardians3.length}, guardianLinks=${guardianLinks3.length}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 5: New Staff Hiring (monotonic ID, masked Aadhaar, auto login)
    // -----------------------------------------------------------------------
    const staff1Aadhaar = `65432109${runId.slice(-4)}`;
    const stf1Res = await apiReq(baseUrl, 'POST', '/api/v1/staff', tokenAdminA, {
      name: 'Dr. Meenakshi Sundaram',
      role: 'Teacher',
      designation: 'Senior Physics Faculty',
      department: 'Science',
      employmentType: 'Full-Time',
      dob: '1988-11-04',
      phone: `97001${runId.slice(-5)}`,
      aadhaarNo: staff1Aadhaar,
      aadhaarVerificationStatus: 'OFFLINE_VERIFIED'
    });
    const stf1BodyStr = JSON.stringify(stf1Res.data || {});
    const stf1NoRawLeak = !stf1BodyStr.includes(staff1Aadhaar) && !stf1BodyStr.includes('aadhaar_hmac');
    record(
      'SC-05',
      'New staff hiring (monotonic STF ID, masked Aadhaar, unique login, mobile-only supported)',
      stf1Res.status === 201 &&
        /^ALP-STF-\d{6}$/.test(String(stf1Res.data?.publicId || '')) &&
        stf1Res.data?.staff?.aadhaarMasked === `XXXX-XXXX-${staff1Aadhaar.slice(-4)}` &&
        stf1NoRawLeak &&
        Boolean(stf1Res.data?.provisionedAccount?.username) &&
        stf1Res.data?.provisionedAccount?.activationChannel === 'MOBILE_OTP',
      `publicId=${stf1Res.data?.publicId}, username=${stf1Res.data?.provisionedAccount?.username}, masked=${stf1Res.data?.staff?.aadhaarMasked}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 6: Unique Username Generation Across Schools & Roles
    // -----------------------------------------------------------------------
    const stuBRes = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminB, {
      firstName: 'Aarav',
      lastName: 'Reddy',
      dob: '2014-09-10',
      classGrade: 'Grade 6',
      section: 'A',
      parentName: 'Beta Parent',
      parentPhone: `98220${runId.slice(-5)}`
    });
    const allUsernames = (db.getLocalState().users || [])
      .map((u: any) => String(u.username || '').toLowerCase())
      .filter(Boolean);
    const uniqueUsernames = new Set(allUsernames);
    record(
      'SC-06',
      'Unique username generation across schools and roles (zero collisions)',
      stuBRes.status === 201 &&
        /^BET-STU-\d{6}$/.test(String(stuBRes.data?.publicId || '')) &&
        allUsernames.length === uniqueUsernames.size,
      `totalUsers=${allUsernames.length}, uniqueUsernames=${uniqueUsernames.size}, betaPublicId=${stuBRes.data?.publicId}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 7: Duplicate Aadhaar Detection (Same-School + Cross-School Minimum Disclosure + Override)
    // -----------------------------------------------------------------------
    const dupSameSchool = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'Duplicate',
      lastName: 'Attempt',
      dob: '2014-05-14',
      classGrade: 'Grade 6',
      section: 'B',
      aadhaarNo: student1Aadhaar,
      parentName: 'Other Parent',
      parentPhone: `98330${runId.slice(-5)}`
    });

    const dupCrossSchool = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminB, {
      firstName: 'Transfer',
      lastName: 'Student',
      dob: '2014-05-14',
      classGrade: 'Grade 6',
      section: 'A',
      aadhaarNo: student1Aadhaar,
      parentName: 'Transfer Parent',
      parentPhone: `98331${runId.slice(-5)}`
    });
    const crossStr = JSON.stringify(dupCrossSchool.data || {});
    const zeroCrossPiiLeak =
      !crossStr.includes('Aarav') &&
      !crossStr.includes('Srinivas') &&
      !crossStr.includes(instA) &&
      !crossStr.includes(student1Aadhaar);

    // Principal/Admin approves override on cross-school transfer review, then admission succeeds
    const crossReviewId = dupCrossSchool.data?.reviewId;
    const approveRes = await apiReq(
      baseUrl,
      'PUT',
      `/api/v1/identity/duplicate-reviews/${encodeURIComponent(crossReviewId)}`,
      tokenAdminB,
      { status: 'APPROVED_OVERRIDE', resolutionNotes: 'Verified official school transfer certificate' }
    );
    const transferAdmitRes = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminB, {
      firstName: 'Transfer',
      lastName: 'Student',
      dob: '2014-05-14',
      classGrade: 'Grade 6',
      section: 'A',
      aadhaarNo: student1Aadhaar,
      approvedDuplicateReviewId: crossReviewId,
      parentName: 'Transfer Parent',
      parentPhone: `98331${runId.slice(-5)}`
    });

    record(
      'SC-07',
      'Duplicate Aadhaar HMAC detection (same-school block, zero-PII cross-school alert, authorized override)',
      dupSameSchool.status === 409 &&
        dupSameSchool.data?.code === 'DUPLICATE_IDENTITY_DETECTED' &&
        dupCrossSchool.status === 409 &&
        dupCrossSchool.data?.crossInstitutionMatchCount >= 1 &&
        zeroCrossPiiLeak &&
        approveRes.status === 200 &&
        transferAdmitRes.status === 201,
      `sameSchool=${dupSameSchool.status}, crossSchool=${dupCrossSchool.status}, zeroCrossPii=${zeroCrossPiiLeak}, overrideAdmit=${transferAdmitRes.status}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 8: Alternative Identity Verification (Birth Certificate / APAAR without Aadhaar)
    // -----------------------------------------------------------------------
    const altRef = `BC-AP-${runId}`;
    const altStuRes = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'Kabir',
      lastName: 'Das',
      dob: '2017-01-19',
      classGrade: 'Grade 3',
      section: 'A',
      aadhaarVerificationStatus: 'NOT_REQUIRED',
      altIdentityType: 'BIRTH_CERTIFICATE',
      altIdentityRef: altRef,
      parentName: 'Mohan Das',
      parentPhone: `98440${runId.slice(-5)}`
    });
    const altDupRes = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'Kabir Copy',
      lastName: 'Das',
      dob: '2017-01-19',
      classGrade: 'Grade 3',
      section: 'B',
      altIdentityType: 'BIRTH_CERTIFICATE',
      altIdentityRef: altRef,
      parentName: 'Mohan Das',
      parentPhone: `98440${runId.slice(-5)}`
    });
    record(
      'SC-08',
      'Alternative identity verification (Birth Certificate without Aadhaar + duplicate check)',
      altStuRes.status === 201 &&
        altStuRes.data?.student?.altIdentityType === 'BIRTH_CERTIFICATE' &&
        altStuRes.data?.student?.altIdentityRef === altRef &&
        altDupRes.status === 409,
      `admit=${altStuRes.status}, altType=${altStuRes.data?.student?.altIdentityType}, dupBlock=${altDupRes.status}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 9: Concurrent Admission Submissions (monotonic unique IDs + unique usernames)
    // -----------------------------------------------------------------------
    const concurrentReqs = [1, 2, 3, 4].map((idx) =>
      apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
        firstName: `Concurrent${idx}`,
        lastName: 'Scholar',
        dob: `2015-0${idx}-10`,
        classGrade: 'Grade 5',
        section: 'C',
        parentName: `ParentC${idx}`,
        parentPhone: `9855${idx}${runId.slice(-5)}`
      })
    );
    const concurrentRes = await Promise.all(concurrentReqs);
    const concPublicIds = concurrentRes.map((r) => r.data?.publicId).filter(Boolean);
    const concUsernames = concurrentRes.map((r) => r.data?.provisionedAccount?.username).filter(Boolean);
    record(
      'SC-09',
      'Concurrent admission submissions yield unique monotonic public IDs & usernames',
      concurrentRes.every((r) => r.status === 201) &&
        new Set(concPublicIds).size === 4 &&
        new Set(concUsernames).size === 4,
      `publicIds=${concPublicIds.join(', ')}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 10: Duplicate Form Submission (Idempotency-Key Replay Protection)
    // -----------------------------------------------------------------------
    const idemKey = `adm-idem-${runId}`;
    const idemPayload = {
      firstName: 'Rohan',
      lastName: 'Kulkarni',
      dob: '2014-12-03',
      classGrade: 'Grade 7',
      section: 'A',
      parentName: 'Deepak Kulkarni',
      parentPhone: `98660${runId.slice(-5)}`
    };
    const firstSubmit = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, idemPayload, {
      'Idempotency-Key': idemKey
    });
    const replaySubmit = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, idemPayload, {
      'Idempotency-Key': idemKey
    });
    const matchingIdemStudents = (db.getLocalState().students || []).filter(
      (s: any) => s.institution_id === instA && s.idempotency_key === idemKey
    );
    record(
      'SC-10',
      'Duplicate form submission prevented via Idempotency-Key replay',
      firstSubmit.status === 201 &&
        replaySubmit.status === 200 &&
        replaySubmit.data?.idempotentReplay === true &&
        replaySubmit.data?.id === firstSubmit.data?.id &&
        matchingIdemStudents.length === 1,
      `first=${firstSubmit.status}, replay=${replaySubmit.status}, sameId=${replaySubmit.data?.id === firstSubmit.data?.id}, rows=${matchingIdemStudents.length}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 11: Provisioning Failure & Safe Retry Without Duplicating Student
    // -----------------------------------------------------------------------
    const failStuRes = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      firstName: 'RetryTest',
      lastName: 'Student',
      dob: '2015-07-07',
      classGrade: 'Grade 5',
      section: 'B',
      parentName: 'Retry Parent',
      parentPhone: `98770${runId.slice(-5)}`,
      simulateProvisioningFailure: true
    });
    const countBeforeRetry = (db.getLocalState().students || []).filter(
      (s: any) => s.institution_id === instA
    ).length;
    const retryRes = await apiReq(baseUrl, 'POST', '/api/v1/identity/provisioning/retry', tokenAdminA, {
      entityType: 'student',
      entityId: failStuRes.data?.id
    });
    const countAfterRetry = (db.getLocalState().students || []).filter(
      (s: any) => s.institution_id === instA
    ).length;
    record(
      'SC-11',
      'Provisioning failure recovered safely via retry endpoint without duplicating student',
      failStuRes.status === 201 &&
        failStuRes.data?.provisioningFailed === true &&
        failStuRes.data?.provisionedAccount === null &&
        retryRes.status === 200 &&
        Boolean(retryRes.data?.account?.username) &&
        countBeforeRetry === countAfterRetry,
      `failedInit=${failStuRes.data?.provisioningFailed}, retryUser=${retryRes.data?.account?.username}, studentCountUnchanged=${countBeforeRetry === countAfterRetry}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 12: Parent-Child Authorization (Linked Children Only)
    // -----------------------------------------------------------------------
    // Activate Parent 1 via admin handover token (no email required) so they get a real session
    const parHandover = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/identity/users/${encodeURIComponent(par1Acct.userId)}/handover-activation`,
      tokenAdminA
    );
    const parentPrivatePassword = `ParentPrivate@${runId}!`;
    const parActivate = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
      token: parHandover.data?.activationToken,
      newPassword: parentPrivatePassword
    });
    const parentToken = parActivate.data?.token;
    const parentDirRes = await apiReq(baseUrl, 'GET', '/api/v1/students', parentToken);
    const parentChild1Res = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu1Res.data.id}`, parentToken);
    const parentChild2Res = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu2Res.data.id}`, parentToken);
    const parentUnlinkedRes = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu3Res.data.id}`, parentToken);
    record(
      'SC-12',
      'Parent-child authorization restricts parent to linked children only (and blocks school directory)',
      parHandover.status === 200 &&
        parActivate.status === 200 &&
        parentDirRes.status === 403 &&
        parentChild1Res.status === 200 &&
        parentChild1Res.data?.student?.id === stu1Res.data.id &&
        parentChild2Res.status === 200 &&
        parentChild2Res.data?.student?.id === stu2Res.data.id &&
        (parentUnlinkedRes.status === 403 || parentUnlinkedRes.status === 404),
      `dirBlocked=${parentDirRes.status}, child1=${parentChild1Res.status}, child2=${parentChild2Res.status}, unlinked=${parentUnlinkedRes.status}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 13: Student Self-Access Restrictions
    // -----------------------------------------------------------------------
    const stuHandover = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/identity/users/${encodeURIComponent(stu1Acct.userId)}/handover-activation`,
      tokenAdminA
    );
    const stuActivate = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
      token: stuHandover.data?.activationToken,
      newPassword: `StudentPrivate@${runId}!`
    });
    const studentToken = stuActivate.data?.token;
    const stuDirRes = await apiReq(baseUrl, 'GET', '/api/v1/students', studentToken);
    const stuOwnRes = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu1Res.data.id}`, studentToken);
    const stuOtherRes = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu3Res.data.id}`, studentToken);
    const stuAdminHubRes = await apiReq(baseUrl, 'GET', '/api/v1/identity/onboarding-overview', studentToken);
    record(
      'SC-13',
      'Student self-access restricted to own record and denied directory & admin identity endpoints',
      stuActivate.status === 200 &&
        stuDirRes.status === 403 &&
        stuOwnRes.status === 200 &&
        stuOwnRes.data?.student?.id === stu1Res.data.id &&
        (stuOtherRes.status === 403 || stuOtherRes.status === 404) &&
        stuAdminHubRes.status === 403,
      `dirBlocked=${stuDirRes.status}, own=${stuOwnRes.status}, otherStudent=${stuOtherRes.status}, adminHub=${stuAdminHubRes.status}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 14: Staff Role Authorization (Teacher denied admin routes; Principal blocked from Super Admin escalation)
    // -----------------------------------------------------------------------
    const teacherAdminHub = await apiReq(baseUrl, 'GET', '/api/v1/identity/onboarding-overview', tokenTeacherA);
    const principalHub = await apiReq(baseUrl, 'GET', '/api/v1/identity/onboarding-overview', tokenPrincipalA);
    const principalEscalate = await apiReq(baseUrl, 'POST', '/api/v1/staff', tokenPrincipalA, {
      name: 'Unauthorized Super Admin',
      role: 'Super Admin',
      designation: 'Root',
      department: 'IT',
      phone: `98880${runId.slice(-5)}`
    });
    record(
      'SC-14',
      'Staff RBAC enforced (Teacher blocked from Identity Hub; Principal allowed Hub but blocked from Super Admin escalation)',
      teacherAdminHub.status === 403 &&
        principalHub.status === 200 &&
        principalEscalate.status === 403,
      `teacherHub=${teacherAdminHub.status}, principalHub=${principalHub.status}, principalEscalate=${principalEscalate.status}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 15: Cross-School Access Rejection
    // -----------------------------------------------------------------------
    const crossStuGet = await apiReq(baseUrl, 'GET', `/api/v1/students/${stuBRes.data.id}`, tokenAdminA);
    const crossReviewResolve = await apiReq(
      baseUrl,
      'PUT',
      `/api/v1/identity/duplicate-reviews/${encodeURIComponent(crossReviewId)}`,
      tokenAdminA,
      { status: 'REJECTED' }
    );
    const hubA = await apiReq(baseUrl, 'GET', '/api/v1/identity/onboarding-overview', tokenAdminA);
    const hubAContainsB = (hubA.data?.students || []).some((s: any) => s.id === stuBRes.data.id);
    record(
      'SC-15',
      'Cross-school tenant isolation blocks School A from reading/modifying School B records',
      (crossStuGet.status === 403 || crossStuGet.status === 404) &&
        (crossReviewResolve.status === 403 || crossReviewResolve.status === 404) &&
        !hubAContainsB,
      `crossStuGet=${crossStuGet.status}, crossReview=${crossReviewResolve.status}, hubAContainsB=${hubAContainsB}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 16 & 17: Existing Account + Password Hash & Salt Preservation
    // -----------------------------------------------------------------------
    const auditRes = await apiReq(baseUrl, 'GET', '/api/v1/identity/onboarding-audit', tokenAdminA);
    const currentLegacy = (db.getLocalState().users || []).find((u: any) => u.id === legacyUserId);
    const accountPreserved =
      Boolean(currentLegacy) &&
      currentLegacy.id === originalLegacySnapshot.id &&
      currentLegacy.username === originalLegacySnapshot.username &&
      currentLegacy.role === originalLegacySnapshot.role &&
      currentLegacy.institution_id === originalLegacySnapshot.institution_id;
    const hashSaltPreserved =
      Boolean(currentLegacy) &&
      currentLegacy.password_hash === originalLegacySnapshot.password_hash &&
      currentLegacy.password_salt === originalLegacySnapshot.password_salt;

    record(
      'SC-16',
      'Existing account preservation (ID, username, role, institution untouched)',
      accountPreserved && auditRes.status === 200 && auditRes.data?.readOnly === true,
      `preserved=${accountPreserved}, auditStatus=${auditRes.status}`
    );
    record(
      'SC-17',
      'Existing password hash and salt preserved byte-for-byte',
      hashSaltPreserved,
      `hashIdentical=${hashSaltPreserved}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 18: Web-to-APK Synchronization (sync pull receives newly admitted student & staff)
    // -----------------------------------------------------------------------
    const apkPullRes = await apiReq(baseUrl, 'GET', '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z', tokenAdminA);
    const pulledStudents = apkPullRes.data?.delta?.students || [];
    const pulledStaff = apkPullRes.data?.delta?.staff || [];
    const pulledHasStu1 = pulledStudents.some((s: any) => s.id === stu1Res.data.id);
    const pulledHasStf1 = pulledStaff.some((st: any) => st.id === stf1Res.data.staff.id);
    record(
      'SC-18',
      'Web-to-APK synchronization pulls newly admitted student and hired staff',
      apkPullRes.status === 200 && pulledHasStu1 && pulledHasStf1,
      `pullStatus=${apkPullRes.status}, hasStudent=${pulledHasStu1}, hasStaff=${pulledHasStf1}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 19: APK-to-Web Synchronization (Android sync push visible on Web API)
    // -----------------------------------------------------------------------
    const apkStudentId = `stu-apk-${runId}`;
    const apkPushRes = await apiReq(baseUrl, 'POST', '/api/v1/sync/push', tokenAdminA, {
      deviceId: `android-apk-${runId}`,
      operations: [
        {
          operationId: `op-apk-${runId}`,
          idempotencyKey: `idem-apk-${runId}`,
          entityType: 'student',
          action: 'CREATE',
          recordId: apkStudentId,
          clientTimestamp: new Date().toISOString(),
          payload: {
            id: apkStudentId,
            firstName: 'ApkSynced',
            lastName: 'Learner',
            admissionNo: `APK-${runId}`,
            classGrade: 'Grade 8',
            section: 'A',
            dob: '2013-04-12',
            parentName: 'Apk Parent',
            parentPhone: `98990${runId.slice(-5)}`
          }
        }
      ]
    });
    const webStudentsAfterPush = await apiReq(baseUrl, 'GET', '/api/v1/students', tokenAdminA);
    const webHasApkStudent = (webStudentsAfterPush.data?.students || []).some((s: any) => s.id === apkStudentId);
    record(
      'SC-19',
      'APK-to-Web synchronization reflects Android pushed student on Web directory API',
      apkPushRes.status === 200 && webHasApkStudent,
      `pushStatus=${apkPushRes.status}, visibleOnWeb=${webHasApkStudent}`
    );

    // -----------------------------------------------------------------------
    // SCENARIO 20: Refresh & Session Persistence (/api/auth/me + fresh re-login) + Staff Handover Activation
    // -----------------------------------------------------------------------
    const staffHandoverRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/identity/users/${encodeURIComponent(stf1Res.data.provisionedAccount.userId)}/handover-activation`,
      tokenAdminA
    );
    const staffActivationToken = staffHandoverRes.data?.activationToken;
    const newStaffPassword = `StaffPrivate@${runId}!`;
    const staffActivateRes = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
      token: staffActivationToken,
      newPassword: newStaffPassword
    });
    const staffToken = staffActivateRes.data?.token;
    const meStaffRes = await apiReq(baseUrl, 'GET', '/api/auth/me', staffToken);
    const reloginParentRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      username: par1Acct.username,
      password: parentPrivatePassword
    });
    const meParentRes = await apiReq(baseUrl, 'GET', '/api/auth/me', reloginParentRes.data?.token);
    record(
      'SC-20',
      'Activation handover, private password setup, refresh/session persistence (/api/auth/me + re-login)',
      staffHandoverRes.status === 200 &&
        Boolean(staffActivationToken) &&
        staffActivateRes.status === 200 &&
        meStaffRes.status === 200 &&
        meStaffRes.data?.user?.username === stf1Res.data.provisionedAccount.username &&
        reloginParentRes.status === 200 &&
        meParentRes.status === 200 &&
        meParentRes.data?.user?.username === par1Acct.username,
      `staffHandover=${staffHandoverRes.status}, staffActivate=${staffActivateRes.status}, meStaff=${meStaffRes.status}, parentRelogin=${reloginParentRes.status}, meParent=${meParentRes.status}`
    );

    const passedCount = results.filter((r) => r.passed).length;
    console.log(`\nSUMMARY: ${passedCount}/${results.length} mandatory identity & onboarding scenarios passed.`);
    assert.strictEqual(passedCount, results.length, `${results.length - passedCount} scenario(s) failed.`);
  } finally {
    const restored = JSON.parse(originalStateSnapshot);
    Object.keys(state).forEach((k) => delete state[k]);
    Object.assign(state, restored);
    db.saveLocalState();
    server.close();
  }
}

runSuite().catch((err) => {
  console.error('Mandatory identity onboarding suite failed:', err);
  process.exit(1);
});
