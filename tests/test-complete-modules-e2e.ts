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
  const instA = `inst-mod-${runId}`;

  const ensureArr = (key: string) => {
    if (!Array.isArray(state[key])) state[key] = [];
  };
  [
    'institutions',
    'users',
    'students',
    'staff',
    'classes',
    'exams',
    'exam_marks',
    'hall_tickets',
    'library_books',
    'library_circulations',
    'fee_payments',
    'fee_invoices',
    'notifications',
    'in_app_notifications',
    'guardian_profiles',
    'student_guardians',
    'parent_student_links',
    'audit_logs',
    'user_audit_events'
  ].forEach(ensureArr);

  state.institutions.push({
    id: instA,
    name: 'TEQVERSE Heritage Academy',
    code: 'TVHA',
    phone: '9876500111',
    email: 'office@tvha.edu',
    address: 'Jubilee Hills Campus',
    academic_year: '2026-2027',
    status: 'Active'
  });

  const adminCreds = hashPassword(`AdminMod#${runId}`);
  const teacherCreds = hashPassword(`TeachMod#${runId}`);
  const studentACreds = hashPassword(`StuModA#${runId}`);
  const parentACreds = hashPassword(`ParModA#${runId}`);

  const stuAId = `stu-mod-a-${runId}`;
  const stuBId = `stu-mod-b-${runId}`;
  const parentAId = `usr-par-a-${runId}`;

  state.users.push(
    {
      id: `usr-adm-${runId}`,
      institution_id: instA,
      username: `admin_mod_${runId}`,
      email: `admin.mod.${runId}@tvha.edu`,
      password_hash: adminCreds.hash,
      password_salt: adminCreds.salt,
      full_name: 'Principal Arvind',
      role: 'School Admin',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: `usr-tch-${runId}`,
      institution_id: instA,
      username: `teacher_mod_${runId}`,
      email: `teacher.mod.${runId}@tvha.edu`,
      password_hash: teacherCreds.hash,
      password_salt: teacherCreds.salt,
      full_name: 'Kavita Rao',
      role: 'Teacher',
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: `usr-stu-a-${runId}`,
      institution_id: instA,
      username: `stu_mod_a_${runId}`,
      email: `stu.a.${runId}@tvha.edu`,
      password_hash: studentACreds.hash,
      password_salt: studentACreds.salt,
      full_name: 'Aarav Sharma',
      role: 'Student',
      linked_entity_type: 'Student',
      linked_entity_id: stuAId,
      student_id: stuAId,
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    },
    {
      id: parentAId,
      institution_id: instA,
      username: `par_mod_a_${runId}`,
      email: `par.a.${runId}@tvha.edu`,
      password_hash: parentACreds.hash,
      password_salt: parentACreds.salt,
      full_name: 'Rajesh Sharma',
      role: 'Parent',
      linked_entity_type: 'Parent',
      linked_entity_id: stuAId,
      linked_student_ids: [stuAId],
      status: 'Active',
      is_active: true,
      is_locked: false,
      failed_attempts: 0
    }
  );

  state.students.push(
    {
      id: stuAId,
      institution_id: instA,
      admission_no: `TV-A-${runId}`,
      roll_no: '101',
      first_name: 'Aarav',
      last_name: 'Sharma',
      class_grade: 'Grade 8',
      section: 'A',
      gender: 'Male',
      status: 'Active'
    },
    {
      id: stuBId,
      institution_id: instA,
      admission_no: `TV-B-${runId}`,
      roll_no: '102',
      first_name: 'Diya',
      last_name: 'Nair',
      class_grade: 'Grade 8',
      section: 'A',
      gender: 'Female',
      status: 'Active'
    }
  );

  state.parent_student_links.push({
    id: `psl-${runId}`,
    institution_id: instA,
    parent_user_id: parentAId,
    student_id: stuAId,
    is_primary: true
  });

  state.classes.push({
    id: `cls-8a-${runId}`,
    institution_id: instA,
    name: 'Grade 8',
    grade_level: 'Grade 8',
    sections: ['A']
  });

  db.saveLocalState();

  const loginAs = async (username: string, password: string) => {
    const res = await apiReq(baseUrl, 'POST', '/api/auth/login', null, { username, password });
    assert.strictEqual(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
    return res.data.token as string;
  };

  try {
    const tokenAdmin = await loginAs(`admin_mod_${runId}`, `AdminMod#${runId}`);
    const tokenTeacher = await loginAs(`teacher_mod_${runId}`, `TeachMod#${runId}`);
    const tokenStudentA = await loginAs(`stu_mod_a_${runId}`, `StuModA#${runId}`);
    const tokenParentA = await loginAs(`par_mod_a_${runId}`, `ParModA#${runId}`);

    // 1. Institution Branding PUT + GET + RBAC + URL safety
    const forbiddenBrand = await apiReq(baseUrl, 'PUT', '/api/v1/institution', tokenTeacher, {
      tagline: 'Unauthorized change'
    });
    assert.strictEqual(forbiddenBrand.status, 403, 'Teacher must be blocked from editing school branding');

    const unsafeUrlAttempt = await apiReq(baseUrl, 'PUT', '/api/v1/institution', tokenAdmin, {
      tagline: 'Empowering Young Minds',
      principalName: 'Dr. Arvind Reddy',
      fontFamily: 'Plus Jakarta Sans',
      primaryColor: '#1e3a8a',
      logoUrl: 'javascript:alert(1)'
    });
    assert.strictEqual(unsafeUrlAttempt.status, 200);
    assert.strictEqual(unsafeUrlAttempt.data.institution.tagline, 'Empowering Young Minds');
    assert.strictEqual(unsafeUrlAttempt.data.institution.principalName, 'Dr. Arvind Reddy');
    assert.strictEqual(unsafeUrlAttempt.data.institution.primaryColor, '#1e3a8a');
    assert.notStrictEqual(unsafeUrlAttempt.data.institution.logoUrl, 'javascript:alert(1)');

    const brandGet = await apiReq(baseUrl, 'GET', '/api/v1/institution', tokenAdmin);
    assert.strictEqual(brandGet.status, 200);
    assert.strictEqual(brandGet.data.institution.fontFamily, 'Plus Jakarta Sans');
    record('CM-01', 'School Branding API, RBAC & URL Sanitization', true, 'Branding updated, persisted, Teacher rejected 403, unsafe javascript: URL blocked');

    // 2. Library Books & Circulations (Issue -> Decrement, Return -> Restore, Delete)
    const addBook = await apiReq(baseUrl, 'POST', '/api/v1/library/books', tokenAdmin, {
      title: 'Concepts of Physics Vol 1',
      author: 'H.C. Verma',
      isbn: `978-${runId}`,
      accessionNo: `ACC-${runId}`,
      category: 'Physics',
      shelfNo: 'PHY-B3',
      totalCopies: 3,
      availableCopies: 3
    });
    assert.strictEqual(addBook.status, 201);
    const bookId = addBook.data.book.id;

    const circId = `circ-${runId}`;
    const issueRes = await apiReq(baseUrl, 'POST', '/api/v1/library/circulations', tokenAdmin, {
      id: circId,
      bookId,
      bookTitle: 'Concepts of Physics Vol 1',
      accessionNo: `ACC-${runId}`,
      borrowerType: 'Student',
      borrowerId: stuAId,
      borrowerName: 'Aarav Sharma',
      classOrDept: 'Grade 8 - A',
      status: 'Issued'
    });
    assert.strictEqual(issueRes.status, 201);

    let booksCheck = await apiReq(baseUrl, 'GET', '/api/v1/library/books', tokenAdmin);
    let targetBook = booksCheck.data.books.find((b: any) => b.id === bookId);
    assert.strictEqual(Number(targetBook.available_copies), 2, 'Issuing book should decrement available_copies from 3 to 2');

    const returnRes = await apiReq(baseUrl, 'POST', '/api/v1/library/circulations', tokenAdmin, {
      id: circId,
      bookId,
      bookTitle: 'Concepts of Physics Vol 1',
      borrowerId: stuAId,
      borrowerName: 'Aarav Sharma',
      status: 'Returned',
      returnDate: '2026-12-10'
    });
    assert.strictEqual(returnRes.status, 201);

    booksCheck = await apiReq(baseUrl, 'GET', '/api/v1/library/books', tokenAdmin);
    targetBook = booksCheck.data.books.find((b: any) => b.id === bookId);
    assert.strictEqual(Number(targetBook.available_copies), 3, 'Returning book should restore available_copies back to 3');

    const delBook = await apiReq(baseUrl, 'DELETE', `/api/v1/library/books/${bookId}`, tokenAdmin);
    assert.strictEqual(delBook.status, 200);
    record('CM-02', 'Library Catalog & Circulation Issue/Return Flow', true, 'Book added (3 copies), issued (2 left), returned (3 restored), deleted');

    // 3. Exams Create + Bulk Marks Upload
    const examRes = await apiReq(baseUrl, 'POST', '/api/v1/exams', tokenAdmin, {
      name: 'Annual Final Examination 2026',
      academicYear: '2026-2027',
      startDate: '2026-12-15',
      endDate: '2026-12-22',
      status: 'Upcoming',
      applicableClasses: ['Grade 8']
    });
    assert.strictEqual(examRes.status, 201);
    const examId = examRes.data.exam.id;

    const bulkRes = await apiReq(baseUrl, 'POST', '/api/v1/exam-marks/bulk', tokenAdmin, {
      examId,
      records: [
        {
          studentId: stuAId,
          subjectId: 'Mathematics',
          marksObtained: 94,
          maxMarks: 100,
          grade: 'A+',
          teacherRemarks: 'Excellent problem solving'
        },
        {
          studentId: stuBId,
          subjectId: 'Mathematics',
          marksObtained: 88,
          maxMarks: 100,
          grade: 'A',
          teacherRemarks: 'Consistent work'
        }
      ]
    });
    assert.strictEqual(bulkRes.status, 200);
    assert.strictEqual(bulkRes.data.count, 2);

    const marksGet = await apiReq(baseUrl, 'GET', `/api/v1/exam-marks?examId=${encodeURIComponent(examId)}`, tokenAdmin);
    assert.strictEqual(marksGet.status, 200);
    assert.strictEqual(marksGet.data.marks.length, 2);
    record('CM-03', 'Exams Create & Bulk Marks Upload', true, 'Exam created and 2 student marks records saved & verified');

    // 4. Hall Tickets Batch Issuance, Cross-Student Isolation (403), Revoke
    const forbiddenTeacherIssue = await apiReq(baseUrl, 'POST', '/api/v1/hall-tickets', tokenTeacher, {
      examId,
      studentId: stuAId
    });
    assert.strictEqual(forbiddenTeacherIssue.status, 403, 'Teacher must not issue official hall tickets');

    const batchIssueRes = await apiReq(baseUrl, 'POST', '/api/v1/hall-tickets', tokenAdmin, {
      examId,
      examCenter: 'Block C Examination Hall',
      tickets: [
        {
          studentId: stuAId,
          hallTicketNo: `HT-A-${runId}`,
          seatNumber: 'C-101',
          examCenter: 'Block C Examination Hall',
          status: 'Generated'
        },
        {
          studentId: stuBId,
          hallTicketNo: `HT-B-${runId}`,
          seatNumber: 'C-102',
          examCenter: 'Block C Examination Hall',
          status: 'Generated'
        }
      ]
    });
    assert.strictEqual(batchIssueRes.status, 201);
    assert.strictEqual(batchIssueRes.data.tickets.length, 2);
    const ticketBId = batchIssueRes.data.tickets.find((t: any) => t.studentId === stuBId)?.id;
    assert.ok(ticketBId, 'Ticket B ID must be returned');

    // Student A isolation check: trying to fetch Student B's ticket must 403
    const crossStudentFetch = await apiReq(
      baseUrl,
      'GET',
      `/api/v1/hall-tickets?studentId=${encodeURIComponent(stuBId)}`,
      tokenStudentA
    );
    assert.strictEqual(crossStudentFetch.status, 403);
    assert.strictEqual(crossStudentFetch.data.code, 'FORBIDDEN_HALL_TICKET_ACCESS');

    // Student A own fetch succeeds with 1 ticket
    const ownTickets = await apiReq(baseUrl, 'GET', `/api/v1/hall-tickets?examId=${encodeURIComponent(examId)}`, tokenStudentA);
    assert.strictEqual(ownTickets.status, 200);
    assert.strictEqual(ownTickets.data.tickets.length, 1);
    assert.strictEqual(ownTickets.data.tickets[0].hallTicketNo, `HT-A-${runId}`);

    // Admin revokes Ticket B
    const revokeRes = await apiReq(baseUrl, 'DELETE', `/api/v1/hall-tickets/${ticketBId}`, tokenAdmin);
    assert.strictEqual(revokeRes.status, 200);
    record('CM-04', 'Hall Tickets Batch Issue, Isolation & Revoke', true, 'Issued 2 tickets, Teacher blocked 403, Student cross-access blocked 403, revoked 1 ticket');

    // 5. Portal Overview delivers Branding, Progress Report & Hall Tickets to Parent/Student
    const parentPortalRes = await apiReq(baseUrl, 'GET', '/api/v1/portal/my-overview', tokenParentA);
    assert.strictEqual(parentPortalRes.status, 200);
    assert.strictEqual(parentPortalRes.data.institution.tagline, 'Empowering Young Minds');
    assert.strictEqual(parentPortalRes.data.institution.principalName, 'Dr. Arvind Reddy');
    assert.strictEqual(parentPortalRes.data.progressReport.examMarks.length, 1);
    assert.strictEqual(parentPortalRes.data.progressReport.examMarks[0].marksObtained, 94);
    assert.strictEqual(parentPortalRes.data.hallTickets.length, 1);
    assert.strictEqual(parentPortalRes.data.hallTickets[0].hallTicketNo, `HT-A-${runId}`);
    assert.strictEqual(parentPortalRes.data.hallTickets[0].seatNumber, 'C-101');
    assert.strictEqual(parentPortalRes.data.hallTickets[0].examCenter, 'Block C Examination Hall');
    record('CM-05', 'Student/Parent Portal Overview Syncs Branding, Marks & Hall Tickets', true, 'Parent portal returned live branding, 94/100 mark, and Hall Ticket HT-A');

    console.log(`\nALL ${results.length} COMPLETE-MODULE E2E CHECKS PASSED.`);
  } finally {
    const current = db.getLocalState();
    const restored = JSON.parse(originalStateSnapshot);
    Object.keys(current).forEach((k) => delete current[k]);
    Object.assign(current, restored);
    db.saveLocalState();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runSuite().catch((err) => {
  console.error('E2E Test Suite Failed:', err);
  process.exit(1);
});
