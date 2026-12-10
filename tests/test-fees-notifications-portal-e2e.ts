process.env.IS_TEST = 'true';
process.env.AADHAAR_HMAC_SECRET = 'teqverse-test-hmac-secret-key-2026-v1';

import assert from 'node:assert/strict';
import http from 'node:http';

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

function record(id: string, name: string, passed: boolean, detail: string) {
  results.push({ id, name, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}: ${detail}`);
}

async function apiReq(
  baseUrl: string,
  method: string,
  path: string,
  token: string | null,
  body?: any
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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
  return { status: res.status, data };
}

async function runSuite() {
  const [{ default: app }, { db }, { hashPassword }] = await Promise.all([
    import('../server/serverApp'),
    import('../server/db/connection'),
    import('../server/middleware/auth')
  ]);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const state = db.getLocalState();
  const originalStateSnapshot = JSON.stringify(state);
  const runId = Date.now().toString().slice(-6);
  const instA = `inst-e2e-alpha-${runId}`;

  const ensureArr = (key: string) => {
    if (!Array.isArray(state[key])) state[key] = [];
  };
  [
    'institutions',
    'users',
    'students',
    'staff',
    'classes',
    'class_timetables',
    'student_attendance',
    'exams',
    'exam_marks',
    'homework_assignments',
    'transport_vehicles',
    'hostel_allocations',
    'guardian_profiles',
    'student_guardians',
    'parent_student_links',
    'fee_payments',
    'fee_invoices',
    'notifications',
    'in_app_notifications',
    'school_events',
    'identity_policies',
    'audit_logs',
    'user_audit_events'
  ].forEach(ensureArr);

  state.institutions.push({
    id: instA,
    name: 'TEQVERSE Model Public School',
    code: 'TMPS',
    phone: '9876543210',
    email: 'office@tmps.edu',
    address: 'Hyderabad Campus',
    academic_year: '2026-2027',
    status: 'Active'
  });

  state.identity_policies.push({
    institution_id: instA,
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

  const adminCreds = hashPassword(`AdminPass#${runId}`);
  const teacherCreds = hashPassword(`TeacherPass#${runId}`);
  const unrelatedCreds = hashPassword(`UntouchedPass#${runId}`);

  const adminUser = {
    id: `usr-admin-${runId}`,
    institution_id: instA,
    username: `school_admin_${runId}`,
    email: `admin.${runId}@tmps.edu`,
    password_hash: adminCreds.hash,
    password_salt: adminCreds.salt,
    full_name: 'Vikram Rao (Admin)',
    role: 'School Admin',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0
  };

  const teacherStaffId = `stf-ct-${runId}`;
  const teacherUser = {
    id: `usr-tchr-${runId}`,
    institution_id: instA,
    username: `class_teacher_${runId}`,
    email: `teacher.${runId}@tmps.edu`,
    password_hash: teacherCreds.hash,
    password_salt: teacherCreds.salt,
    full_name: 'Meena Sharma',
    role: 'Teacher',
    linked_entity_id: teacherStaffId,
    linked_entity_type: 'Teacher',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0
  };

  // Unrelated pre-existing user whose password hash & salt MUST stay untouched across send-credentials
  const unrelatedUser = {
    id: `usr-unrelated-${runId}`,
    institution_id: instA,
    username: `existing_staff_${runId}`,
    email: `existing.staff.${runId}@tmps.edu`,
    password_hash: unrelatedCreds.hash,
    password_salt: unrelatedCreds.salt,
    full_name: 'Existing Staff Member',
    role: 'Staff',
    status: 'Active',
    is_active: true,
    is_locked: false,
    failed_attempts: 0
  };

  // Pending student & unactivated second family student for isolation & send-credentials tests
  const studentBId = `stu-other-${runId}`;
  const classId = `cls-7a-${runId}`;
  const busId = `veh-r1-${runId}`;

  state.users.push(adminUser, teacherUser, unrelatedUser);
  state.staff.push({
    id: teacherStaffId,
    institution_id: instA,
    name: 'Meena Sharma',
    role: 'Teacher',
    designation: 'Senior Mathematics Teacher',
    phone: '9848011223',
    email: `teacher.${runId}@tmps.edu`,
    assigned_classes: ['Grade 7'],
    status: 'Active'
  });

  state.classes.push({
    id: classId,
    institution_id: instA,
    name: 'Grade 7',
    grade_level: 'Grade 7',
    room_number: 'Block B - 204',
    sections: ['A', 'B'],
    class_teacher_id: teacherStaffId
  });

  state.class_timetables.push({
    id: `tt-7a-${runId}`,
    institution_id: instA,
    class_id: classId,
    class_name: 'Grade 7',
    section: 'A',
    schedule: [
      { day: 'Monday', period: '1', startTime: '09:00', endTime: '09:45', subject: 'Mathematics', teacherName: 'Meena Sharma', room: '204' },
      { day: 'Monday', period: '2', startTime: '09:45', endTime: '10:30', subject: 'Science', teacherName: 'Dr. Anand', room: 'Lab 1' }
    ]
  });

  state.transport_vehicles.push({
    id: busId,
    institution_id: instA,
    vehicle_no: 'TS-09-UB-4512',
    route_name: 'Route 12 - Madhapur Express',
    driver_name: 'Raju Yadav',
    driver_phone: '9849123456',
    emergency_contact: '9000112233',
    stops: ['Hitech City', 'Madhapur Main', 'School Gate'],
    transport_fee: 12000,
    status: 'Active'
  });

  state.students.push({
    id: studentBId,
    institution_id: instA,
    admission_no: `ADM-OTHER-${runId}`,
    first_name: 'Rohan',
    last_name: 'Verma',
    gender: 'Male',
    dob: '2013-08-20',
    class_grade: 'Grade 7',
    section: 'B',
    fee_total_assigned: 40000,
    fee_concession: 0,
    fee_balance: 40000,
    status: 'Active'
  });

  state.homework_assignments.push({
    id: `hw-math-${runId}`,
    institution_id: instA,
    title: 'Algebra Practice Sheet 4',
    subject: 'Mathematics',
    class_grade: 'Grade 7',
    section: 'A',
    teacher_name: 'Meena Sharma',
    assigned_date: '2026-12-09',
    due_date: '2026-12-12',
    description: 'Solve exercises 4.1 to 4.3 in notebook.',
    status: 'Published'
  });

  state.exams.push({
    id: `ex-mid-${runId}`,
    institution_id: instA,
    name: 'Mid-Term Examination 2026',
    academic_year: '2026-2027',
    start_date: '2026-11-10',
    end_date: '2026-11-18',
    applicable_classes: ['Grade 7'],
    status: 'Published'
  });

  state.school_events.push({
    id: `evt-${runId}`,
    institution_id: instA,
    title: 'Annual Science Expo',
    category: 'Academic',
    start_date: '2026-12-20',
    end_date: '2026-12-21',
    venue: 'Main Auditorium',
    audience: 'All',
    status: 'Published'
  });

  db.saveLocalState();

  const loginAs = async (username: string, password: string) => {
    const res = await apiReq(baseUrl, 'POST', '/api/auth/login', null, { username, password });
    assert.strictEqual(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
    return res.data;
  };

  try {
    const adminLogin = await loginAs(adminUser.username, `AdminPass#${runId}`);
    const teacherLogin = await loginAs(teacherUser.username, `TeacherPass#${runId}`);
    const tokenAdmin = adminLogin.token as string;
    const tokenTeacher = teacherLogin.token as string;

    // -------------------------------------------------------------------------
    // SC-1: Student Admission with Valid Emails & Custom Assigned Fee
    // -------------------------------------------------------------------------
    const stuEmail = `ananya.k.${runId}@tmps.edu`;
    const parEmail = `parent.k.${runId}@tmps.edu`;
    const admitRes = await apiReq(baseUrl, 'POST', '/api/v1/students', tokenAdmin, {
      firstName: 'Ananya',
      lastName: 'Kulkarni',
      dob: '2013-06-15',
      gender: 'Female',
      classGrade: 'Grade 7',
      section: 'A',
      rollNo: '14',
      academicYear: '2026-2027',
      studentEmail: stuEmail,
      phone: '9849001122',
      fatherName: 'Suresh Kulkarni',
      fatherPhone: '9849001123',
      fatherEmail: parEmail,
      parentName: 'Suresh Kulkarni',
      parentPhone: '9849001123',
      parentEmail: parEmail,
      motherName: 'Lakshmi Kulkarni',
      motherPhone: '9849001124',
      transportOpted: true,
      commuteType: 'School Bus',
      busRoute: 'Route 12 - Madhapur Express',
      busRouteNo: 'TS-09-UB-4512',
      busStop: 'Madhapur Main',
      hostelBlock: 'Kaveri Girls Wing',
      hostelRoomNo: '302',
      hostelBedNo: 'B2',
      feeTotalAssigned: 50000,
      feeConcession: 5000,
      feeNotes: 'Initial sibling concession'
    });

    const studentId = admitRes.data?.student?.id;
    const provisionedStudentAcct = admitRes.data?.provisionedAccount;
    const provisionedParentAcct = admitRes.data?.parentAccount;

    assert.strictEqual(admitRes.status, 201, `Admission failed: ${JSON.stringify(admitRes.data)}`);
    assert.ok(studentId, 'Admitted student ID missing');

    // Add real exam marks and attendance for the admitted student
    state.exam_marks.push(
      {
        id: `mk-1-${runId}`,
        institution_id: instA,
        exam_id: `ex-mid-${runId}`,
        student_id: studentId,
        subject_id: 'Mathematics',
        marks_obtained: 92,
        max_marks: 100,
        grade: 'A+',
        teacher_remarks: 'Excellent problem solving'
      },
      {
        id: `mk-2-${runId}`,
        institution_id: instA,
        exam_id: `ex-mid-${runId}`,
        student_id: studentId,
        subject_id: 'Science',
        marks_obtained: 85,
        max_marks: 100,
        grade: 'A',
        teacher_remarks: 'Consistent lab participation'
      }
    );
    state.student_attendance.push(
      { id: `att-1-${runId}`, institution_id: instA, student_id: studentId, date: '2026-12-08', status: 'Present', punch_time: '08:45 AM' },
      { id: `att-2-${runId}`, institution_id: instA, student_id: studentId, date: '2026-12-09', status: 'Present', punch_time: '08:42 AM' }
    );
    db.saveLocalState();

    record(
      'SC-1',
      'Student admission with email auto-issues active Student & Parent credentials + custom fee',
      Boolean(
        provisionedStudentAcct?.username &&
          provisionedParentAcct?.username &&
          admitRes.data?.student?.feeTotalAssigned === 50000 &&
          admitRes.data?.student?.feeConcession === 5000 &&
          admitRes.data?.student?.feeBalance === 45000
      ),
      `studentUser=${provisionedStudentAcct?.username}, parentUser=${provisionedParentAcct?.username}, balance=${admitRes.data?.student?.feeBalance}`
    );

    // -------------------------------------------------------------------------
    // SC-2: Admin Edits Per-Student Fee Assignment & RBAC Enforcement
    // -------------------------------------------------------------------------
    const teacherEditBlocked = await apiReq(
      baseUrl,
      'PUT',
      `/api/v1/fee-ledger/students/${encodeURIComponent(studentId)}/assignment`,
      tokenTeacher,
      { totalFee: 1000 }
    );

    const editFeeRes = await apiReq(
      baseUrl,
      'PUT',
      `/api/v1/fee-ledger/students/${encodeURIComponent(studentId)}/assignment`,
      tokenAdmin,
      {
        breakdown: [
          { head: 'Tuition Fee', amount: 42000 },
          { head: 'Bus / Fleet Fee', amount: 12000 },
          { head: 'Books & Lab Fee', amount: 6000 }
        ],
        concession: 5000,
        notes: 'Merit + Bus Package',
        academicYear: '2026-2027'
      }
    );
    // Expected: Total = 60000, Concession = 5000, NetFee = 55000, AlreadyPaid = 0, Remaining = 55000
    const summaryAfterEditRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/fee-ledger/students/${encodeURIComponent(studentId)}/summary`,
      tokenAdmin
    );
    const ledgerSummaryRes = await apiReq(baseUrl, 'GET', '/api/v1/fee-ledger/summary', tokenAdmin);

    const editSummary = summaryAfterEditRes.data?.summary;
    record(
      'SC-2',
      'Admin editable fee per student updates breakdown, net payable, and blocks unauthorized Teacher edit',
      teacherEditBlocked.status === 403 &&
        editFeeRes.status === 200 &&
        editSummary?.totalFee === 60000 &&
        editSummary?.concession === 5000 &&
        editSummary?.netFee === 55000 &&
        editSummary?.remainingBalance === 55000 &&
        ledgerSummaryRes.status === 200 &&
        ledgerSummaryRes.data?.assessed === 95000, // 55000 (Ananya) + 40000 (Rohan)
      `teacherBlocked=${teacherEditBlocked.status}, netFee=${editSummary?.netFee}, remaining=${editSummary?.remainingBalance}, schoolAssessed=${ledgerSummaryRes.data?.assessed}`
    );

    // -------------------------------------------------------------------------
    // SC-3: Admin Collects Partial Fee Payment -> Remaining Math + Parent & Student Notifications
    // -------------------------------------------------------------------------
    const payRes = await apiReq(baseUrl, 'POST', '/api/v1/fee-ledger/payments', tokenAdmin, {
      studentId,
      amountPaid: 20000,
      paymentMode: 'UPI',
      category: 'Tuition Fee',
      feeHead: 'Tuition Fee',
      academicYear: '2026-2027',
      idempotencyKey: `idem-pay-${runId}`
    });

    const summaryAfterPayRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/fee-ledger/students/${encodeURIComponent(studentId)}/summary`,
      tokenAdmin
    );
    const paySummary = summaryAfterPayRes.data?.summary;
    const allNotifs = state.notifications || [];
    const parentNotifs = allNotifs.filter(
      (n: any) => String(n.recipient_user_id) === String(provisionedParentAcct.userId) && n.category === 'FEES'
    );
    const studentNotifs = allNotifs.filter(
      (n: any) => String(n.recipient_user_id) === String(provisionedStudentAcct.userId) && n.category === 'FEES'
    );

    record(
      'SC-3',
      'Fee collection calculates Remaining = NetFee - Paid and delivers FEES notification to Parent & Student',
      payRes.status === 201 &&
        paySummary?.alreadyPaid === 20000 &&
        paySummary?.remainingBalance === 35000 &&
        parentNotifs.length >= 1 &&
        studentNotifs.length >= 1 &&
        String(parentNotifs[0].body).includes('20,000') &&
        String(parentNotifs[0].body).includes('35,000'),
      `paid=${paySummary?.alreadyPaid}, remaining=${paySummary?.remainingBalance}, parentNotifs=${parentNotifs.length}, studentNotifs=${studentNotifs.length}`
    );

    // -------------------------------------------------------------------------
    // SC-4: Admin Send-Credentials Flow Sets Temp Password ONLY for Target User & Preserves Other Hashes
    // -------------------------------------------------------------------------
    const sendParentCredsRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/identity/users/${encodeURIComponent(provisionedParentAcct.userId)}/send-credentials`,
      tokenAdmin,
      { email: parEmail }
    );
    const sendStudentCredsRes = await apiReq(
      baseUrl,
      'POST',
      `/api/v1/identity/users/${encodeURIComponent(provisionedStudentAcct.userId)}/send-credentials`,
      tokenAdmin,
      { email: stuEmail }
    );

    // Ensure no RESEND_API_KEY in test env returned initialPassword transiently for handover verification
    const parentTempPwd = sendParentCredsRes.data?.initialPassword || provisionedParentAcct.initialPassword;
    const studentTempPwd = sendStudentCredsRes.data?.initialPassword || provisionedStudentAcct.initialPassword;

    const parentLogin = await loginAs(provisionedParentAcct.username, parentTempPwd);
    const studentLogin = await loginAs(provisionedStudentAcct.username, studentTempPwd);
    const unrelatedReLogin = await loginAs(unrelatedUser.username, `UntouchedPass#${runId}`);

    const unrelatedAfter = (state.users || []).find((u: any) => u.id === unrelatedUser.id);
    const unrelatedHashUntouched =
      unrelatedAfter?.password_hash === unrelatedCreds.hash &&
      unrelatedAfter?.password_salt === unrelatedCreds.salt;

    record(
      'SC-4',
      'Send-credentials updates only target user, enables instant login, and preserves unrelated hashes',
      sendParentCredsRes.status === 200 &&
        sendStudentCredsRes.status === 200 &&
        Boolean(parentLogin.token) &&
        Boolean(studentLogin.token) &&
        Boolean(unrelatedReLogin.token) &&
        unrelatedHashUntouched,
      `parentLogin=${Boolean(parentLogin.token)}, studentLogin=${Boolean(studentLogin.token)}, unrelatedUntouched=${unrelatedHashUntouched}`
    );

    // -------------------------------------------------------------------------
    // SC-5: Student & Parent Portal Overview Returns Complete Real Data + 403 Cross-Family Isolation
    // -------------------------------------------------------------------------
    const parentOverviewRes = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/portal/my-overview?studentId=${encodeURIComponent(studentId)}`,
      parentLogin.token
    );
    const studentOverviewRes = await apiReq(
      baseUrl,
      'GET',
      '/api/v1/portal/my-overview',
      studentLogin.token
    );
    const crossStudentForbidden = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/portal/my-overview?studentId=${encodeURIComponent(studentBId)}`,
      parentLogin.token
    );

    const pov = parentOverviewRes.data;
    const sov = studentOverviewRes.data;
    const portalComplete =
      parentOverviewRes.status === 200 &&
      studentOverviewRes.status === 200 &&
      pov?.activeStudent?.id === studentId &&
      pov?.parents?.father?.name === 'Suresh Kulkarni' &&
      pov?.classInfo?.classTeacher?.name === 'Meena Sharma' &&
      pov?.timetable?.length === 2 &&
      pov?.fees?.netFee === 55000 &&
      pov?.fees?.alreadyPaid === 20000 &&
      pov?.fees?.remainingBalance === 35000 &&
      pov?.progressReport?.examMarks?.length === 2 &&
      pov?.progressReport?.summary?.averagePercentage === 88.5 &&
      pov?.attendance?.totalDays === 2 &&
      pov?.attendance?.rate === 100 &&
      pov?.homework?.length === 1 &&
      pov?.fleet?.vehicle?.driverName === 'Raju Yadav' &&
      pov?.fleet?.hostel?.roomNo === '302' &&
      pov?.notifications?.length >= 1 &&
      sov?.activeStudent?.id === studentId &&
      crossStudentForbidden.status === 403;

    record(
      'SC-5',
      'Parent & Student portal returns real details, class, fees, marks, attendance, homework, fleet & blocks cross-family access',
      portalComplete,
      `parentStatus=${parentOverviewRes.status}, studentStatus=${studentOverviewRes.status}, marks=${pov?.progressReport?.examMarks?.length}, driver=${pov?.fleet?.vehicle?.driverName}, crossAccess=${crossStudentForbidden.status}`
    );

    // -------------------------------------------------------------------------
    // SC-6: Portal Fee Payment Updates Balance & Notifies Both Parent and Student + Reconciliation Check
    // -------------------------------------------------------------------------
    const portalPayBlocked = await apiReq(baseUrl, 'POST', '/api/v1/portal/pay-fee', parentLogin.token, {
      studentId: studentBId,
      amountPaid: 5000,
      paymentMode: 'UPI'
    });

    const portalPayRes = await apiReq(baseUrl, 'POST', '/api/v1/portal/pay-fee', parentLogin.token, {
      studentId,
      amountPaid: 15000,
      paymentMode: 'UPI',
      feeHead: 'Bus / Fleet Fee'
    });

    const reconciliationRes = await apiReq(baseUrl, 'GET', '/api/v1/fee-ledger/reconciliation', tokenAdmin);
    const parentNotifsAfter = (state.notifications || []).filter(
      (n: any) => String(n.recipient_user_id) === String(provisionedParentAcct.userId) && n.category === 'FEES'
    );
    const studentNotifsAfter = (state.notifications || []).filter(
      (n: any) => String(n.recipient_user_id) === String(provisionedStudentAcct.userId) && n.category === 'FEES'
    );

    record(
      'SC-6',
      'Portal fee payment updates balance (35k -> 20k), triggers notifications, blocks unlinked child, and reconciles dashboard totals',
      portalPayBlocked.status === 403 &&
        portalPayRes.status === 201 &&
        portalPayRes.data?.feeSummary?.alreadyPaid === 35000 &&
        portalPayRes.data?.feeSummary?.remainingBalance === 20000 &&
        parentNotifsAfter.length >= 2 &&
        studentNotifsAfter.length >= 2 &&
        reconciliationRes.status === 200 &&
        reconciliationRes.data?.totals?.collected === 35000 &&
        reconciliationRes.data?.totals?.assessed === 95000 &&
        reconciliationRes.data?.totals?.pending === 60000,
      `blocked=${portalPayBlocked.status}, portalRemaining=${portalPayRes.data?.feeSummary?.remainingBalance}, collected=${reconciliationRes.data?.totals?.collected}, pending=${reconciliationRes.data?.totals?.pending}`
    );

    const passedCount = results.filter((r) => r.passed).length;
    console.log(`\nSUMMARY: ${passedCount}/${results.length} fee, notification, credential & portal E2E scenarios passed.`);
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
  console.error('Fees/Notifications/Portal E2E suite failed:', err);
  process.exit(1);
});
