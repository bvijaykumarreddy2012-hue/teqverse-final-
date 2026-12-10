import crypto from 'crypto';
import http from 'http';
import express from 'express';
import { db } from '../server/db/connection';
import { runMigrations } from '../server/db/migrate';
import { generateToken } from '../server/middleware/auth';
import authRoutes from '../server/routes/authRoutes';
import identityRoutes from '../server/routes/identityRoutes';
import erpRoutes from '../server/routes/erpRoutes';
import syncRoutes from '../server/routes/syncRoutes';
import documentRoutes from '../server/routes/documentRoutes';
import meetingRoutes from '../server/routes/meetingRoutes';
import learningRoutes from '../server/routes/learningRoutes';
import { validateUsername } from '../src/utils/usernameValidation';

interface TestResult {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function record(id: string, category: string, name: string, passed: boolean, details: string) {
  results.push({ id, category, name, passed, details });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${id} (${category}) — ${name}: ${details}`);
}

async function apiReq(
  baseUrl: string,
  method: string,
  path: string,
  token?: string | null,
  body?: any
): Promise<{ status: number; data: any; rawBuffer: Buffer; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const headers: Record<string, string> = {};
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(payload));
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers
      },
      res => {
        const chunks: Buffer[] = [];
        res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const rawBuffer = Buffer.concat(chunks);
          let parsed: any = null;
          try {
            parsed = JSON.parse(rawBuffer.toString('utf8'));
          } catch {
            parsed = rawBuffer.toString('utf8');
          }
          resolve({
            status: res.statusCode || 0,
            data: parsed,
            rawBuffer,
            headers: res.headers
          });
        });
      }
    );
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

async function runSuite() {
  console.log('================================================================================');
  console.log(' TEQVERSE ERP — MASTER VERIFICATION SUITE (P3, P4, P5, P6, P8)');
  console.log('================================================================================');

  if (db.engine === 'PostgreSQL') {
    await runMigrations(true);
  }

  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/identity', identityRoutes);
  app.use('/api/v1/sync', syncRoutes);
  app.use('/api/v1/documents', documentRoutes);
  app.use('/api/v1/meetings', meetingRoutes);
  app.use('/api/v1/learning', learningRoutes);
  app.use('/api/v1', erpRoutes);

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const runId = Date.now().toString().slice(-6);
  const instA = `TEST-INST-A-${runId}`;
  const instB = `TEST-INST-B-${runId}`;

  const adminAUser = {
    id: `usr-admin-a-${runId}`,
    username: `admin.inst.a.${runId}`,
    email: `admin.a.${runId}@campus.in`,
    role: 'Super Admin',
    institutionId: instA,
    fullName: 'Institution A Super Admin'
  };
  const adminBUser = {
    id: `usr-admin-b-${runId}`,
    username: `admin.inst.b.${runId}`,
    email: `admin.b.${runId}@campus.in`,
    role: 'Super Admin',
    institutionId: instB,
    fullName: 'Institution B Super Admin'
  };

  const adminASession = generateToken(adminAUser);
  const adminBSession = generateToken(adminBUser);
  const tokenAdminA = adminASession.token;
  const tokenAdminB = adminBSession.token;

  try {
    // Seed disposable institutions & root admins
    const state = db.getLocalState();
    state.user_sessions = state.user_sessions || [];
    for (const session of [
      { user: adminAUser, issued: adminASession },
      { user: adminBUser, issued: adminBSession }
    ]) {
      state.user_sessions.push({
        id: session.issued.sessionId,
        user_id: session.user.id,
        institution_id: session.user.institutionId,
        token_hash: crypto.createHash('sha256').update(session.issued.token).digest('hex'),
        is_revoked: false,
        expires_at: session.issued.expiresAt.toISOString()
      });
    }
    state.users.push(
      {
        id: adminAUser.id,
        institution_id: instA,
        username: adminAUser.username,
        password_hash: 'AdminPass@123',
        full_name: adminAUser.fullName,
        role: adminAUser.role,
        status: 'ACTIVE',
        is_active: true
      },
      {
        id: adminBUser.id,
        institution_id: instB,
        username: adminBUser.username,
        password_hash: 'AdminPass@123',
        full_name: adminBUser.fullName,
        role: adminBUser.role,
        status: 'ACTIVE',
        is_active: true
      }
    );

    if (db.engine === 'PostgreSQL') {
      await db.query(
        `INSERT INTO institutions (id, code, name) VALUES ($1, $1, 'Disposable Test School A'), ($2, $2, 'Disposable Test School B') ON CONFLICT (id) DO NOTHING`,
        [instA, instB]
      );
      await db.query(
        `INSERT INTO users (id, institution_id, username, password_hash, full_name, role, status, is_active)
         VALUES ($1, $2, $3, 'AdminPass@123', $4, 'Super Admin', 'ACTIVE', TRUE),
                ($5, $6, $7, 'AdminPass@123', $8, 'Super Admin', 'ACTIVE', TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [
          adminAUser.id,
          instA,
          adminAUser.username,
          adminAUser.fullName,
          adminBUser.id,
          instB,
          adminBUser.username,
          adminBUser.fullName
        ]
      );
      for (const session of [
        { user: adminAUser, issued: adminASession },
        { user: adminBUser, issued: adminBSession }
      ]) {
        await db.query(
          `INSERT INTO user_sessions (id, user_id, institution_id, token_hash, device_info, ip_address, is_revoked, expires_at)
           VALUES ($1, $2, $3, $4, 'CI acceptance test', '127.0.0.1', FALSE, $5)
           ON CONFLICT (id) DO UPDATE SET is_revoked = FALSE, expires_at = EXCLUDED.expires_at`,
          [
            session.issued.sessionId,
            session.user.id,
            session.user.institutionId,
            crypto.createHash('sha256').update(session.issued.token).digest('hex'),
            session.issued.expiresAt.toISOString()
          ]
        );
      }
    }

    // =========================================================================
    // 1. P4: STRICT USERNAME VALIDATION (CLIENT + SERVER)
    // =========================================================================
    const validUsernames = [
      'student123',
      'teacher.01',
      'parent@school',
      'staff01@campus.in',
      'admin.school01'
    ];
    const invalidUsernames = [
      'student_01',
      'teacher-01',
      'user name',
      'name#123',
      'user!',
      'user/123',
      'user:123',
      'ab',
      'a'.repeat(65),
      '.leadingdot',
      'trailingdot.',
      '@leadingat',
      'trailingat@',
      'double..dot',
      'two@@ats',
      'dot.@at',
      'at@.dot',
      '...',
      '@@@',
      'аdmin.01' // Cyrillic 'а'
    ];

    const allValidPassedClient = validUsernames.every(u => validateUsername(u).valid);
    record(
      'P4-01',
      'Username Validation',
      'Valid usernames pass client validator',
      allValidPassedClient,
      `Tested ${validUsernames.length} valid usernames: ${validUsernames.join(', ')}`
    );

    const allInvalidBlockedClient = invalidUsernames.every(u => !validateUsername(u).valid);
    record(
      'P4-02',
      'Username Validation',
      'Invalid usernames (underscores, hyphens, spaces, symbols, consecutive/edge punctuation, Unicode homoglyphs) rejected by client validator',
      allInvalidBlockedClient,
      `Tested ${invalidUsernames.length} invalid usernames`
    );

    // Server-side rejection check for invalid usernames
    let serverRejectedAllInvalid = true;
    const invalidUsernameResponses: any[] = [];
    for (const bad of ['student_01', 'teacher-01', 'user name', 'name#123', 'user!', 'user/123', 'user:123', 'double..dot']) {
      const res = await apiReq(baseUrl, 'POST', '/api/v1/identity/users', tokenAdminA, {
        fullName: 'Invalid Username Test',
        role: 'Teacher',
        customUsername: bad
      });
      invalidUsernameResponses.push({ username: bad, status: res.status, data: res.data });
      if (res.status !== 400 || res.data?.code !== 'INVALID_USERNAME') serverRejectedAllInvalid = false;
    }
    record(
      'P4-03',
      'Username Validation',
      'Server API rejects all invalid username patterns with HTTP 400 INVALID_USERNAME',
      serverRejectedAllInvalid,
      'Verified POST /api/v1/identity/users with invalid patterns'
    );

    // =========================================================================
    // 2. P3: AUTOMATIC ACCOUNT PROVISIONING & GUARDIAN DEDUPLICATION / RBAC
    // =========================================================================
    const parentSharedPhone = `+91 98111${runId}`;
    const parentSharedEmail = `guardian.shared.${runId}@campus.in`;

    const stu1Res = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      admissionNo: `ADM1${runId}`,
      firstName: 'Aarav',
      lastName: 'Sharma',
      classGrade: 'Grade 10',
      section: 'A',
      fatherName: 'Rajesh Sharma',
      parentPhone: parentSharedPhone,
      parentEmail: parentSharedEmail,
      studentEmail: `aarav.student.${runId}@campus.in`
    });

    const stu1Provisioned = stu1Res.data?.provisionedAccount;
    const parent1Provisioned = stu1Res.data?.parentAccount;
    const stu1ValidUsername = stu1Provisioned?.username && validateUsername(stu1Provisioned.username).valid;
    const par1ValidUsername = parent1Provisioned?.username && validateUsername(parent1Provisioned.username).valid;

    record(
      'P3-01',
      'Account Provisioning',
      'Creating Student 1 auto-provisions both Student account and Parent/Guardian account with valid usernames',
      stu1Res.status === 201 && Boolean(stu1ValidUsername) && Boolean(par1ValidUsername) &&
        parent1Provisioned?.createdNew === true && parent1Provisioned?.invitationStatus === 'EMAIL_PROVIDER_NOT_CONFIGURED',
      `HTTP ${stu1Res.status}: ${JSON.stringify(stu1Res.data)}`
    );

    // Create Sibling (Student 2) with the SAME parent mobile & email -> must link to existing parent without duplicating
    const stu2Res = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      admissionNo: `ADM2${runId}`,
      firstName: 'Ananya',
      lastName: 'Sharma',
      classGrade: 'Grade 8',
      section: 'B',
      fatherName: 'Rajesh Sharma',
      parentPhone: parentSharedPhone,
      parentEmail: parentSharedEmail,
      studentEmail: `ananya.student.${runId}@campus.in`
    });

    const parent2Provisioned = stu2Res.data?.parentAccount;
    const stu1Id = stu1Res.data?.id || stu1Res.data?.student?.id;
    const stu2Id = stu2Res.data?.id || stu2Res.data?.student?.id;
    const linkedBothChildren =
      parent2Provisioned &&
      parent2Provisioned.userId === parent1Provisioned?.userId &&
      parent2Provisioned.createdNew === false &&
      parent2Provisioned.existingAccountLinked === true &&
      Array.isArray(parent2Provisioned.linkedStudentIds) &&
      parent2Provisioned.linkedStudentIds.includes(stu1Id) &&
      parent2Provisioned.linkedStudentIds.includes(stu2Id);

    record(
      'P3-02',
      'Account Provisioning',
      'Creating Sibling Student 2 deduplicates Parent account by mobile/email and links both children',
      stu2Res.status === 201 && Boolean(linkedBothChildren),
      `HTTP ${stu2Res.status}: ${JSON.stringify(stu2Res.data)}`
    );

    // Create Unrelated Student 3 with a DIFFERENT parent
    const stu3Res = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdminA, {
      admissionNo: `ADM3${runId}`,
      firstName: 'Vikram',
      lastName: 'Verma',
      classGrade: 'Grade 8',
      section: 'B',
      fatherName: 'Suresh Verma',
      parentPhone: `+91 98222${runId}`,
      parentEmail: `suresh.verma.${runId}@campus.in`,
      studentEmail: `vikram.student.${runId}@campus.in`
    });

    // Provisioning without a registered email must not create an activatable login.
    // This test fixture exercises directory linkage only; authenticated LMS flows below
    // use explicitly seeded, already-active accounts with test-only credentials.
    const stateNow = db.getLocalState();

    // Teacher & Staff Auto-Provisioning + Privilege Escalation Block
    const staffRes = await apiReq(baseUrl, 'POST', '/api/v1/staff', tokenAdminA, {
      empId: `EMP${runId}`,
      name: 'Dr. Meera Nair',
      role: 'Teacher',
      designation: 'Senior Mathematics Teacher',
      department: 'Academics',
      phone: `+91 98333${runId}`,
      email: `meera.nair.${runId}@campus.in`
    });
    const teacherAccount = staffRes.data?.provisionedAccount;
    if (teacherAccount?.userId) {
      const teacherActivationToken = (db.getLocalState().users || []).find((u: any) => u.id === teacherAccount.userId)?.activation_token;
      if (!teacherActivationToken) throw new Error('Teacher activation token was not persisted by provisioning.');
      const activation = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
        token: teacherActivationToken,
        newPassword: `TeacherTest@${runId}!`
      });
      record('P3-03A', 'Account Provisioning', 'Teacher invitation token activates account once and establishes authenticated session',
        activation.status === 200 && Boolean(activation.data?.token),
        `Activation status: ${activation.status}`);
      teacherAccount.testPassword = `TeacherTest@${runId}!`;
    }

    record(
      'P3-03',
      'Account Provisioning',
      'Creating Teacher in Staff Directory auto-provisions Teacher login account with valid username',
      staffRes.status === 201 &&
        Boolean(teacherAccount?.username) &&
        validateUsername(teacherAccount.username).valid,
      `Teacher username: ${teacherAccount?.username}`
    );

    // =========================================================================
    // 3. P4: LOGIN BY USERNAME, MOBILE NUMBER, AND EMAIL + AMBIGUOUS DETECTION
    // =========================================================================
    const loginByUsernameRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: teacherAccount.username,
      password: teacherAccount.testPassword,
      institutionCode: instA
    });
    record(
      'P4-04',
      'Multi-Identifier Auth',
      'Login by Username succeeds and returns valid JWT + role',
      loginByUsernameRes.status === 200 && Boolean(loginByUsernameRes.data?.token),
      `Logged in as ${loginByUsernameRes.data?.user?.username} (${loginByUsernameRes.data?.user?.role})`
    );

    // =========================================================================
    // LMS: COURSE -> BATCH -> ENROLLMENT -> STUDENT SUBMISSION -> TEACHER GRADING
    // =========================================================================
    const studentActivationToken = stateNow.users.find((u: any) => u.id === stu1Provisioned.userId)?.activation_token;
    if (!studentActivationToken) throw new Error('Student activation token was not persisted by provisioning.');
    const studentTestPassword = `StudentTest@${runId}!`;
    const studentActivation = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
      token: studentActivationToken,
      newPassword: studentTestPassword
    });
    record('P3-01A', 'Account Provisioning', 'Student invitation token activates account once and establishes authenticated session',
      studentActivation.status === 200 && Boolean(studentActivation.data?.token),
      `Activation status: ${studentActivation.status}`);
    const studentLogin = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: stu1Provisioned.username,
      password: studentTestPassword,
      institutionCode: instA
    });
    const studentLearningToken = studentLogin.data?.token;
    const teacherLearningToken = loginByUsernameRes.data?.token;
    const lmsCourse = await apiReq(baseUrl, 'POST', '/api/v1/learning/courses', tokenAdminA, {
      title: 'Acceptance Mathematics Course', subject: 'Mathematics', classGrade: 'Grade 10'
    });
    const lmsBatch = await apiReq(baseUrl, 'POST', '/api/v1/learning/batches', tokenAdminA, {
      name: 'Grade 10-A Acceptance Batch', courseId: lmsCourse.data?.course?.id, classGrade: 'Grade 10', section: 'A'
    });
    const lmsEnrollment = await apiReq(baseUrl, 'POST', `/api/v1/learning/batches/${lmsBatch.data?.batch?.id}/enrollments`, tokenAdminA, {
      studentId: stu1Id
    });
    const lmsAssignment = await apiReq(baseUrl, 'POST', '/api/v1/learning/assignments', tokenAdminA, {
      title: 'Quadratic Equations Written Assignment', courseId: lmsCourse.data?.course?.id,
      batchId: lmsBatch.data?.batch?.id, maxMarks: 20, instructions: 'Solve all questions.'
    });
    const lmsSubmission = await apiReq(baseUrl, 'POST', `/api/v1/learning/assignments/${lmsAssignment.data?.assignment?.id}/submissions`, studentLearningToken, {
      answerText: 'My worked solution is attached in this written response.'
    });
    record(
      'LMS-01',
      'Learning Hub',
      'Student submits assignment using authenticated student identity without sending a studentId',
      studentLogin.status === 200 && lmsCourse.status === 201 && lmsBatch.status === 201 &&
        lmsEnrollment.status === 201 && lmsAssignment.status === 201 && lmsSubmission.status === 201 &&
        lmsSubmission.data?.submission?.student_id === stu1Id,
      `Login: ${studentLogin.status}, course: ${lmsCourse.status}, batch: ${lmsBatch.status}, enrollment: ${lmsEnrollment.status}, assignment: ${lmsAssignment.status}, submission: ${lmsSubmission.status} ${JSON.stringify(lmsSubmission.data)}`
    );
    const lmsReview = await apiReq(baseUrl, 'GET', `/api/v1/learning/assignments/${lmsAssignment.data?.assignment?.id}/submissions`, teacherLearningToken);
    const lmsSubmissionId = lmsReview.data?.submissions?.[0]?.id;
    const lmsGrade = await apiReq(baseUrl, 'PATCH', `/api/v1/learning/assignments/${lmsAssignment.data?.assignment?.id}/submissions/${lmsSubmissionId}/grade`, teacherLearningToken, {
      marksAwarded: 18, teacherFeedback: 'Good work.'
    });
    record(
      'LMS-02',
      'Learning Hub',
      'Teacher reviews and grades student assignment within the same institution',
      lmsReview.status === 200 && lmsSubmissionId && lmsGrade.status === 200 &&
        Number(lmsGrade.data?.submission?.marks_awarded) === 18,
      `Review: ${lmsReview.status}, grade: ${lmsGrade.status}, payload: ${JSON.stringify(lmsGrade.data)}`
    );

    const loginByMobileRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: `+91 98333${runId}`,
      password: teacherAccount.testPassword,
      institutionCode: instA
    });
    record(
      'P4-05',
      'Multi-Identifier Auth',
      'Login by Mobile Number succeeds for unique mobile holder',
      loginByMobileRes.status === 200 && loginByMobileRes.data?.user?.id === teacherAccount.userId,
      `Mobile login resolved to user ${loginByMobileRes.data?.user?.username}`
    );

    const loginByEmailRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: `meera.nair.${runId}@campus.in`,
      password: teacherAccount.testPassword,
      institutionCode: instA
    });
    record(
      'P4-06',
      'Multi-Identifier Auth',
      'Login by Email succeeds for unique email holder',
      loginByEmailRes.status === 200 && loginByEmailRes.data?.user?.id === teacherAccount.userId,
      `Email login resolved to user ${loginByEmailRes.data?.user?.username}`
    );

    // Note: Student 1, Student 2, and Parent 1 all share parentSharedPhone in instA!
    // Therefore, logging in by `parentSharedPhone` must detect multiple matching accounts and return 409 AMBIGUOUS_IDENTITY!
    let parentActivationToken = stateNow.users.find((u: any) => u.id === parent1Provisioned.userId)?.activation_token;
    // Parent provisioning is PostgreSQL-authoritative; read its activation token
    // from the same tenant-scoped database rather than the legacy local-state mirror.
    if (db.engine === 'PostgreSQL') {
      const parentTokenRows = await db.query(
        'SELECT activation_token FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
        [parent1Provisioned.userId, instA]
      );
      parentActivationToken = parentTokenRows[0]?.activation_token;
    }
    if (!parentActivationToken) throw new Error('Parent activation token was not persisted by provisioning.');
    const parentTestPassword = `ParentTest@${runId}!`;
    const parentActivation = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
      token: parentActivationToken,
      newPassword: parentTestPassword
    });
    record('P3-01B', 'Account Provisioning', 'Parent invitation token activates account once and establishes authenticated session',
      parentActivation.status === 200 && Boolean(parentActivation.data?.token),
      `Activation status: ${parentActivation.status}`);
    const ambiguousMobileRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: parentSharedPhone,
      password: parentTestPassword,
      institutionCode: instA
    });
    record(
      'P4-07',
      'Multi-Identifier Auth',
      'Ambiguous mobile number shared by Parent and Student accounts returns HTTP 409 AMBIGUOUS_MOBILE_IDENTITY',
      ambiguousMobileRes.status === 409 && ambiguousMobileRes.data?.code === 'AMBIGUOUS_MOBILE_IDENTITY',
      `Status: ${ambiguousMobileRes.status}, Code: ${ambiguousMobileRes.data?.code}`
    );

    // Meanwhile, Parent 1 logging in with their unique username succeeds
    const parentLoginRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: parent1Provisioned.username,
      password: parentTestPassword,
      institutionCode: instA
    });
    const parentToken = parentLoginRes.data?.token;
    record(
      'P4-08',
      'Multi-Identifier Auth',
      'Parent with shared phone logs in cleanly via unique Username',
      parentLoginRes.status === 200 && Boolean(parentToken),
      `Parent username: ${parent1Provisioned.username}`
    );

    // Guardian Ownership Enforcement on Student Endpoints
    const stu3Id = stu3Res.data?.id || stu3Res.data?.student?.id;
    const parGetChild1 = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu1Id}`, parentToken);
    const parGetChild2 = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu2Id}`, parentToken);
    const parGetUnrelated = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu3Id}`, parentToken);

    record(
      'P3-04',
      'Guardian Ownership RBAC',
      'Parent can view both linked children (200) but is blocked from viewing unrelated Student 3 (403 FORBIDDEN_NOT_GUARDIAN)',
      parGetChild1.status === 200 &&
        parGetChild2.status === 200 &&
        parGetUnrelated.status === 403 &&
        parGetUnrelated.data?.code === 'FORBIDDEN_NOT_GUARDIAN',
      `Child1: ${parGetChild1.status}, Child2: ${parGetChild2.status}, Unrelated: ${parGetUnrelated.status} (${parGetUnrelated.data?.code})`
    );

    // Role names are normalized from the authoritative user record.
    // Verify lowercase legacy role values still receive exact guardian ownership checks.
    const parentRoleRecord = (db.getLocalState().users || []).find((u: any) => u.id === parent1Provisioned.userId);
    const originalParentRole = parentRoleRecord?.role || 'Parent';
    if (db.engine === 'PostgreSQL') {
      await db.query('UPDATE users SET role = $1 WHERE id = $2 AND institution_id = $3', ['parent', parent1Provisioned.userId, instA]);
    } else if (parentRoleRecord) {
      parentRoleRecord.role = 'parent';
    }
    const lowerCaseParentOwnChild = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu1Id}`, parentToken);
    const lowerCaseParentUnrelated = await apiReq(baseUrl, 'GET', `/api/v1/students/${stu3Id}`, parentToken);
    if (db.engine === 'PostgreSQL') {
      await db.query('UPDATE users SET role = $1 WHERE id = $2 AND institution_id = $3', [originalParentRole, parent1Provisioned.userId, instA]);
    } else if (parentRoleRecord) {
      parentRoleRecord.role = originalParentRole;
    }
    record(
      'P3-05',
      'Guardian Ownership RBAC',
      'Lowercase parent role retains linked-child access and is denied access to unrelated students',
      lowerCaseParentOwnChild.status === 200 &&
        lowerCaseParentUnrelated.status === 403 &&
        lowerCaseParentUnrelated.data?.code === 'FORBIDDEN_NOT_GUARDIAN',
      `Own child: ${lowerCaseParentOwnChild.status}, unrelated student: ${lowerCaseParentUnrelated.status} (${lowerCaseParentUnrelated.data?.code})`
    );

    // Session Revocation on Account Suspension
    const suspendRes = await apiReq(
      baseUrl,
      'PUT',
      `/api/v1/identity/users/${parent1Provisioned.userId}/status`,
      tokenAdminA,
      { status: 'Suspended', reason: 'Security test suspension' }
    );
    const parentAfterSuspend = await apiReq(baseUrl, 'GET', '/api/v1/students', parentToken);
    record(
      'P2-01',
      'Session Revocation',
      'Suspending a user revokes their active session immediately (subsequent API call with existing JWT returns 401/403)',
      suspendRes.status === 200 && (parentAfterSuspend.status === 401 || parentAfterSuspend.status === 403),
      `Suspend status: ${suspendRes.status}, API call with old token: ${parentAfterSuspend.status} (${parentAfterSuspend.data?.code})`
    );

    // Re-activate Parent 1 for remaining tests
    await apiReq(
      baseUrl,
      'PUT',
      `/api/v1/identity/users/${parent1Provisioned.userId}/status`,
      tokenAdminA,
      { status: 'Active', reason: 'Re-enable for document tests' }
    );
    const parentRelogin = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: parent1Provisioned.username,
      password: parentTestPassword,
      institutionCode: instA
    });
    const activeParentToken = parentRelogin.data?.token;

    // =========================================================================
    // 4. P5: PERSISTENT DOCUMENT VAULT (UPLOAD, CHECKSUM, SIGNED URL, RBAC)
    // =========================================================================
    const pdfBytes = Buffer.from(
      '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\nTEQVERSE_VERIFIED_PDF_PAYLOAD',
      'utf8'
    );
    const expectedPdfSha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');

    const uploadPdfRes = await apiReq(baseUrl, 'POST', '/api/v1/documents/upload', tokenAdminA, {
      title: 'Aarav Sharma Admission Dossier',
      category: 'ADMISSION_DOCUMENT',
      entityType: 'student',
      entityId: stu1Id,
      fileName: 'aarav_admission.pdf',
      mimeType: 'application/pdf',
      accessScope: 'GUARDIAN_ONLY',
      contentBase64: pdfBytes.toString('base64')
    });

    const uploadedDoc = uploadPdfRes.data?.document;
    record(
      'P5-01',
      'Document Vault',
      'Real PDF upload persists binary bytes, verifies %PDF magic header, and computes exact SHA-256 checksum',
      uploadPdfRes.status === 201 &&
        uploadedDoc?.size_bytes === pdfBytes.length &&
        uploadedDoc?.sha256_checksum === expectedPdfSha256,
      `Size: ${uploadedDoc?.size_bytes} bytes, SHA-256: ${uploadedDoc?.sha256_checksum}`
    );

    // Download via signed URL and verify byte-for-byte identity
    const downloadSignedRes = await apiReq(baseUrl, 'GET', uploadedDoc.downloadUrl, null);
    const downloadedSha256 = crypto.createHash('sha256').update(downloadSignedRes.rawBuffer).digest('hex');
    record(
      'P5-02',
      'Document Vault',
      'Signed URL download returns exact binary bytes matching original SHA-256 checksum',
      downloadSignedRes.status === 200 &&
        downloadSignedRes.rawBuffer.length === pdfBytes.length &&
        downloadedSha256 === expectedPdfSha256,
      `Downloaded ${downloadSignedRes.rawBuffer.length} bytes, SHA-256 match: ${downloadedSha256 === expectedPdfSha256}`
    );

    // Expired Signed URL must fail with 403 EXPIRED_SIGNED_URL
    const expiredUrl = `/api/v1/documents/${uploadedDoc.id}/download?expires=${Date.now() - 60000}&sig=deadbeef`;
    const expiredDownloadRes = await apiReq(baseUrl, 'GET', expiredUrl, null);
    record(
      'P5-03',
      'Document Vault',
      'Expired signed download URL is rejected with HTTP 403 EXPIRED_SIGNED_URL',
      expiredDownloadRes.status === 403 && expiredDownloadRes.data?.code === 'EXPIRED_SIGNED_URL',
      `Status: ${expiredDownloadRes.status}, Code: ${expiredDownloadRes.data?.code}`
    );

    // Spoofed executable disguised as PDF must fail magic-byte validation
    const spoofedExeBytes = Buffer.from('MZ\x90\x00\x03\x00\x00\x00FakeExecutablePayload', 'utf8');
    const spoofedRes = await apiReq(baseUrl, 'POST', '/api/v1/documents/upload', tokenAdminA, {
      title: 'Malicious Spoofed File',
      category: 'GENERAL',
      fileName: 'invoice.pdf',
      mimeType: 'application/pdf',
      contentBase64: spoofedExeBytes.toString('base64')
    });
    record(
      'P5-04',
      'Document Vault',
      'Spoofed binary (MZ executable header with .pdf extension) rejected with HTTP 400 MAGIC_BYTE_MISMATCH',
      spoofedRes.status === 400 && spoofedRes.data?.code === 'MAGIC_BYTE_MISMATCH',
      `Status: ${spoofedRes.status}, Code: ${spoofedRes.data?.code}`
    );

    // Cross-tenant & Guardian ownership checks on private student document
    const crossTenantDocRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/documents/${uploadedDoc.id}/signed-url`,
      tokenAdminB
    );
    // Upload a private document for Student 3 (unrelated to Parent 1)
    const stu3DocRes = await apiReq(baseUrl, 'POST', '/api/v1/documents/upload', tokenAdminA, {
      title: 'Vikram Verma Private Medical Record',
      category: 'ID_PROOF',
      entityType: 'student',
      entityId: stu3Id,
      fileName: 'vikram_id.pdf',
      mimeType: 'application/pdf',
      accessScope: 'GUARDIAN_ONLY',
      contentBase64: pdfBytes.toString('base64')
    });
    const parAccessUnrelatedDoc = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/documents/${stu3DocRes.data.document.id}/signed-url`,
      activeParentToken
    );
    const parAccessOwnChildDoc = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/documents/${uploadedDoc.id}/signed-url`,
      activeParentToken
    );

    record(
      'P5-05',
      'Document Vault Security',
      'Cross-tenant access (403) and non-guardian access to another student document (403 FORBIDDEN_NOT_GUARDIAN) are blocked while guardian access to own child succeeds (200)',
      crossTenantDocRes.status === 403 &&
        parAccessUnrelatedDoc.status === 403 &&
        parAccessUnrelatedDoc.data?.code === 'FORBIDDEN_NOT_GUARDIAN' &&
        parAccessOwnChildDoc.status === 200,
      `CrossTenant: ${crossTenantDocRes.status}, UnrelatedParent: ${parAccessUnrelatedDoc.status}, OwnChildParent: ${parAccessOwnChildDoc.status}`
    );

    // =========================================================================
    // 5. P6: VIRTUAL CLASSROOM / LIVE CLASSES (SCHEDULE, JOIN, RBAC, ATTENDANCE)
    // =========================================================================
    const teacherToken = loginByUsernameRes.data.token;
    const stu1LoginRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: stu1Provisioned.username,
      password: studentTestPassword,
      institutionCode: instA
    });
    const stu1Token = stu1LoginRes.data?.token;

    const stu3Account = stu3Res.data?.provisionedAccount;
    const stu3ActivationToken = (db.getLocalState().users || []).find((u: any) => u.id === stu3Account?.userId)?.activation_token;
    if (!stu3ActivationToken) throw new Error('Student 3 activation token was not persisted by provisioning.');
    const stu3Activation = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
      token: stu3ActivationToken,
      newPassword: `Student3Test@${runId}!`
    });
    record('P3-01C', 'Account Provisioning', 'Unrelated student activation token establishes its own account',
      stu3Activation.status === 200 && Boolean(stu3Activation.data?.token),
      `Activation status: ${stu3Activation.status}`);
    const stu3LoginRes = await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
      identifier: stu3Account?.username,
      password: `Student3Test@${runId}!`,
      institutionCode: instA
    });
    const stu3Token = stu3LoginRes.data?.token;

    // Student attempting to create a live class must be rejected (403 FORBIDDEN_HOST_ONLY)
    const stuCreateMeetRes = await apiReq(baseUrl, 'POST', '/api/v1/meetings', stu1Token, {
      title: 'Unauthorized Student Room',
      meetingType: 'LIVE_CLASS',
      meetingScope: 'Class',
      classGrade: 'Grade 10',
      section: 'A'
    });
    record(
      'P6-01',
      'Live Classes RBAC',
      'Student role is blocked from scheduling/hosting a live class (HTTP 403 FORBIDDEN_HOST_ONLY)',
      stuCreateMeetRes.status === 403 && stuCreateMeetRes.data?.code === 'FORBIDDEN_HOST_ONLY',
      `Status: ${stuCreateMeetRes.status}, Code: ${stuCreateMeetRes.data?.code}`
    );

    // Teacher schedules Live Class for Grade 10 Section A
    const createMeetRes = await apiReq(baseUrl, 'POST', '/api/v1/meetings', teacherToken, {
      title: 'Grade 10-A Quadratic Equations Live Class',
      meetingType: 'LIVE_CLASS',
      meetingScope: 'Class',
      subject: 'Mathematics',
      classGrade: 'Grade 10',
      section: 'A',
      durationMinutes: 45
    });
    const liveMeeting = createMeetRes.data?.meeting;
    record(
      'P6-02',
      'Live Classes',
      'Teacher schedules Class-Scoped Live Session backed by PostgreSQL virtual_meetings table',
      createMeetRes.status === 201 && Boolean(liveMeeting?.id) && Boolean(liveMeeting?.room_name),
      `Meeting ID: ${liveMeeting?.id}, Room: ${liveMeeting?.room_name}`
    );

    // Teacher joins -> becomes HOST and transitions meeting to LIVE
    const teacherJoinRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/join`, teacherToken, {});
    // Student 1 (Grade 10-A) joins -> becomes PARTICIPANT
    const stu1JoinRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/join`, stu1Token, {});
    // Student 3 (Grade 8-B) attempts to join Grade 10-A class -> blocked (403 FORBIDDEN_CLASS_MISMATCH)
    const stu3JoinRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/join`, stu3Token, {});
    // Institution B Admin attempts to join -> blocked (403 TENANT_ISOLATION_VIOLATION)
    const crossTenantJoinRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/meetings/${liveMeeting.id}/join`,
      tokenAdminB,
      {}
    );

    record(
      'P6-03',
      'Live Classes Join & Eligibility',
      'Teacher joins as HOST, Grade 10-A Student joins as PARTICIPANT, Grade 8-B Student is rejected (403 FORBIDDEN_CLASS_MISMATCH), Cross-Tenant user is rejected (403)',
      teacherJoinRes.status === 200 &&
        teacherJoinRes.data?.participantRole === 'HOST' &&
        stu1JoinRes.status === 200 &&
        stu1JoinRes.data?.participantRole === 'PARTICIPANT' &&
        stu3JoinRes.status === 403 &&
        stu3JoinRes.data?.code === 'FORBIDDEN_CLASS_MISMATCH' &&
        crossTenantJoinRes.status === 403,
      `Teacher: ${teacherJoinRes.data?.participantRole}, Stu1: ${stu1JoinRes.data?.participantRole}, Stu3(WrongClass): ${stu3JoinRes.status}, CrossTenant: ${crossTenantJoinRes.status}`
    );

    // A different staff account in the same institution must not bypass
    // participant-specific invitations for a restricted class meeting.
    const uninvitedStaffCreate = await apiReq(baseUrl, 'POST', '/api/v1/staff', tokenAdminA, {
      empId: `UNINVITED-${runId}`,
      name: 'Uninvited Staff Member',
      role: 'Staff',
      designation: 'Office Staff',
      department: 'Administration',
      phone: `+91 98444${runId}`,
      email: `uninvited.staff.${runId}@campus.in`
    });
    const uninvitedStaffAccount = uninvitedStaffCreate.data?.provisionedAccount;
    if (uninvitedStaffAccount?.userId) {
      const localUser = (db.getLocalState().users || []).find((entry: any) => entry.id === uninvitedStaffAccount.userId);
      const staffActivationToken = localUser?.activation_token;
      if (!staffActivationToken) throw new Error('Staff activation token was not persisted by provisioning.');
      uninvitedStaffAccount.testPassword = `StaffTest@${runId}!`;
      const staffActivation = await apiReq(baseUrl, 'POST', '/api/auth/activate', null, {
        token: staffActivationToken,
        newPassword: uninvitedStaffAccount.testPassword
      });
      record('P3-03B', 'Account Provisioning', 'Staff activation token establishes the account before meeting access checks',
        staffActivation.status === 200 && Boolean(staffActivation.data?.token),
        `Activation status: ${staffActivation.status}`);
    }
    const uninvitedStaffLogin = uninvitedStaffAccount
      ? await apiReq(baseUrl, 'POST', '/api/auth/login', null, {
          identifier: uninvitedStaffAccount.username,
          password: uninvitedStaffAccount.testPassword,
          institutionCode: instA
        })
      : { status: 0, data: {} as any };
    const uninvitedStaffToken = uninvitedStaffLogin.data?.token;
    const uninvitedStaffJoinRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/meetings/${liveMeeting.id}/join`,
      uninvitedStaffToken,
      {}
    );
    record(
      'P6-03A',
      'Live Classes Participant Authorization',
      'Uninvited staff account in the same institution is rejected from a restricted class meeting (403 FORBIDDEN_NOT_INVITED)',
      uninvitedStaffJoinRes.status === 403 &&
        uninvitedStaffJoinRes.data?.code === 'FORBIDDEN_NOT_INVITED',
      `Status: ${uninvitedStaffJoinRes.status}, Code: ${uninvitedStaffJoinRes.data?.code}`
    );

    // Student 1 attempts to end the meeting -> blocked (403 FORBIDDEN_HOST_ONLY)
    const stuEndMeetRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/end`, stu1Token, {});
    record(
      'P6-04',
      'Live Classes Host Control',
      'Student participant cannot end the live class for all participants (HTTP 403 FORBIDDEN_HOST_ONLY)',
      stuEndMeetRes.status === 403 && stuEndMeetRes.data?.code === 'FORBIDDEN_HOST_ONLY',
      `Status: ${stuEndMeetRes.status}, Code: ${stuEndMeetRes.data?.code}`
    );

    // Student 1 leaves -> attendance duration recorded; Teacher fetches attendance roster
    const stu1LeaveRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/leave`, stu1Token, {});
    const attendanceRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/meetings/${liveMeeting.id}/attendance`,
      teacherToken
    );
    record(
      'P6-05',
      'Live Classes Attendance',
      'Join and leave events are persisted idempotently in meeting_participants with duration',
      stu1LeaveRes.status === 200 &&
        attendanceRes.status === 200 &&
        attendanceRes.data?.totalPresent === 2,
      `Total Present: ${attendanceRes.data?.totalPresent}, Leave duration: ${stu1LeaveRes.data?.durationSeconds}s`
    );

    // Teacher ends the meeting -> status becomes ENDED, subsequent join is blocked (403 MEETING_ENDED_OR_CANCELLED)
    const hostEndRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/end`, teacherToken, {});
    const joinAfterEndRes = await apiReq(baseUrl, 'POST', `/api/v1/meetings/${liveMeeting.id}/join`, stu1Token, {});
    record(
      'P6-06',
      'Live Classes Lifecycle',
      'Host ending the meeting transitions status to ENDED and blocks any subsequent join attempts (HTTP 403 MEETING_ENDED_OR_CANCELLED)',
      hostEndRes.status === 200 &&
        hostEndRes.data?.status === 'ENDED' &&
        joinAfterEndRes.status === 403 &&
        joinAfterEndRes.data?.code === 'MEETING_ENDED_OR_CANCELLED',
      `End status: ${hostEndRes.data?.status}, Re-join attempt: ${joinAfterEndRes.status} (${joinAfterEndRes.data?.code})`
    );
  } finally {
    // Clean up all disposable test records from PostgreSQL and Local Store
    const state = db.getLocalState();
    state.users = (state.users || []).filter(
      (u: any) => u.institution_id !== instA && u.institution_id !== instB
    );
    state.students = (state.students || []).filter(
      (s: any) => s.institution_id !== instA && s.institution_id !== instB
    );
    state.staff = (state.staff || []).filter(
      (st: any) => st.institution_id !== instA && st.institution_id !== instB
    );
    state.documents = (state.documents || []).filter(
      (d: any) => d.institution_id !== instA && d.institution_id !== instB
    );
    state.virtual_meetings = (state.virtual_meetings || []).filter(
      (m: any) => m.institution_id !== instA && m.institution_id !== instB
    );
    state.meeting_participants = (state.meeting_participants || []).filter(
      (p: any) => p.institution_id !== instA && p.institution_id !== instB
    );
    db.saveLocalState();

    if (db.engine === 'PostgreSQL') {
      try {
        await db.query('DELETE FROM meeting_participants WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM virtual_meetings WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM documents WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM students WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM staff WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM user_sessions WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM user_audit_events WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM users WHERE institution_id = ANY($1::text[])', [[instA, instB]]);
        await db.query('DELETE FROM institutions WHERE id = ANY($1::text[])', [[instA, instB]]);
      } catch (cleanupErr: any) {
        console.warn('[Cleanup Warning]:', cleanupErr.message);
      }
      await db.close();
    }

    await new Promise<void>(resolve => server.close(() => resolve()));
  }

  const passedCount = results.filter(r => r.passed).length;
  const failedCount = results.filter(r => !r.passed).length;

  console.log('================================================================================');
  console.log(` TOTAL: ${results.length} | PASSED: ${passedCount} | FAILED: ${failedCount}`);
  console.log('================================================================================');

  if (failedCount > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runSuite().catch(err => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
