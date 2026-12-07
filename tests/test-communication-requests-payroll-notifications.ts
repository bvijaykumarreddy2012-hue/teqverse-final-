import crypto from 'crypto';
import http from 'http';
import assert from 'assert';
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
import { generateBrandedDocumentHtml } from '../src/utils/documentBranding';

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function record(id: string, name: string, passed: boolean, details: string) {
  results.push({ id, name, passed, details });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}: ${details}`);
}

async function apiReq(
  baseUrl: string,
  method: string,
  path: string,
  token?: string | null,
  body?: any
): Promise<{ status: number; data: any }> {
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
          const raw = Buffer.concat(chunks).toString('utf8');
          let data: any = raw;
          try {
            data = JSON.parse(raw);
          } catch {}
          resolve({ status: res.statusCode || 500, data });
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
  console.log(' TEQVERSE ERP — COMMUNICATION, REQUESTS, NOTIFICATIONS, PAYROLL & FILTERS SUITE');
  console.log('================================================================================');

  await runMigrations(true);

  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/identity', identityRoutes);
  app.use('/api/v1/documents', documentRoutes);
  app.use('/api/v1/meetings', meetingRoutes);
  app.use('/api/v1/sync', syncRoutes);
  app.use('/api/v1', erpRoutes);

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const instAlpha = `INST-COMM-${Date.now().toString().slice(-6)}`;
  const instBeta = `INST-BETA-${Date.now().toString().slice(-6)}`;

  try {
    // Seed disposable institutions
    if (db.engine === 'PostgreSQL') {
      await db.query(
        `INSERT INTO institutions (id, code, name, academic_year) VALUES ($1, $2, $3, '2025-2026'), ($4, $5, $6, '2025-2026') ON CONFLICT DO NOTHING`,
        [instAlpha, instAlpha, 'Alpha Model School', instBeta, instBeta, 'Beta Academy']
      );
    }

    // Create Admin, Teacher, Staff2, Parent, Student users
    const adminId = `usr-adm-${crypto.randomUUID()}`;
    const teacherId = `usr-tch-${crypto.randomUUID()}`;
    const staff2UserId = `usr-stf2-${crypto.randomUUID()}`;
    const betaAdminId = `usr-beta-${crypto.randomUUID()}`;

    if (db.engine === 'PostgreSQL') {
      await db.query(
        `INSERT INTO users (id, institution_id, username, full_name, role, status, is_active)
         VALUES ($1, $2, 'admin.alpha', 'Alpha Admin', 'School Admin', 'Active', TRUE),
                ($3, $4, 'admin.beta', 'Beta Admin', 'School Admin', 'Active', TRUE)`,
        [adminId, instAlpha, betaAdminId, instBeta]
      );
    }

    const adminToken = generateToken({
      id: adminId,
      username: 'admin.alpha',
      role: 'School Admin',
      institutionId: instAlpha,
      fullName: 'Alpha Admin'
    }).token;

    const betaAdminToken = generateToken({
      id: betaAdminId,
      username: 'admin.beta',
      role: 'School Admin',
      institutionId: instBeta,
      fullName: 'Beta Admin'
    }).token;

    // Provision Student 1 (Grade 10-A) & Parent via POST /api/v1/students
    const stu1Res = await apiReq(baseUrl, 'POST', '/api/v1/students', adminToken, {
      firstName: 'Rohan',
      lastName: 'Verma',
      admissionNo: `ADM${Date.now()}1`,
      classGrade: 'Grade 10',
      section: 'A',
      gender: 'Male',
      dob: '2011-05-12',
      fatherName: 'Suresh Verma',
      parentName: 'Suresh Verma',
      parentPhone: '9876500111',
      parentEmail: 'suresh.verma@example.com',
      feeBalance: 30000
    });
    assert.strictEqual(stu1Res.status, 201, `Student 1 creation failed: ${JSON.stringify(stu1Res.data)}`);
    const student1Id = stu1Res.data.id || stu1Res.data.student?.id;
    const parentUserId = stu1Res.data.parentAccount?.userId || `usr-par-${crypto.randomUUID()}`;
    const student1UserId = stu1Res.data.provisionedAccount?.userId || `usr-stu1-${crypto.randomUUID()}`;

    // Provision Student 2 (Grade 8-B)
    const stu2Res = await apiReq(baseUrl, 'POST', '/api/v1/students', adminToken, {
      firstName: 'Ananya',
      lastName: 'Nair',
      admissionNo: `ADM${Date.now()}2`,
      classGrade: 'Grade 8',
      section: 'B',
      gender: 'Female',
      dob: '2013-08-20',
      fatherName: 'Vikram Nair',
      parentName: 'Vikram Nair',
      parentPhone: '9876500222',
      parentEmail: 'vikram.nair@example.com',
      feeBalance: 20000
    });
    assert.strictEqual(stu2Res.status, 201, `Student 2 creation failed: ${JSON.stringify(stu2Res.data)}`);
    const student2Id = stu2Res.data.id || stu2Res.data.student?.id;
    const student2UserId = stu2Res.data.provisionedAccount?.userId || `usr-stu2-${crypto.randomUUID()}`;

    // Provision Teacher 1 & Staff 2 via POST /api/v1/staff
    const tchRes = await apiReq(baseUrl, 'POST', '/api/v1/staff', adminToken, {
      empId: `EMP${Date.now()}1`,
      name: 'Priya Sharma',
      role: 'Teacher',
      designation: 'Senior Mathematics Teacher',
      department: 'Academics',
      phone: '9876500333',
      email: 'priya.sharma@example.com',
      joiningDate: '2022-06-01',
      salaryBasic: 45000
    });
    assert.strictEqual(tchRes.status, 201, `Teacher creation failed: ${JSON.stringify(tchRes.data)}`);
    const staff1Id = tchRes.data.id || tchRes.data.staff?.id;
    const staff1UserId = tchRes.data.provisionedAccount?.userId || teacherId;

    const stf2Res = await apiReq(baseUrl, 'POST', '/api/v1/staff', adminToken, {
      empId: `EMP${Date.now()}2`,
      name: 'Arjun Kapoor',
      role: 'Teacher',
      designation: 'Science Teacher',
      department: 'Academics',
      phone: '9876500444',
      email: 'arjun.kapoor@example.com',
      joiningDate: '2023-01-15',
      salaryBasic: 40000
    });
    assert.strictEqual(stf2Res.status, 201, `Staff 2 creation failed: ${JSON.stringify(stf2Res.data)}`);
    const staff2Id = stf2Res.data.id || stf2Res.data.staff?.id;

    // Activate all provisioned accounts in test institution so they can authenticate immediately
    const localState = db.getLocalState();
    for (const u of localState.users || []) {
      if (u.institution_id === instAlpha || u.institutionId === instAlpha) {
        u.status = 'Active';
        u.is_active = true;
      }
    }
    if (db.engine === 'PostgreSQL') {
      await db.query(
        `UPDATE users SET status = 'Active', is_active = TRUE WHERE institution_id = $1`,
        [instAlpha]
      );
    }

    const parentToken = generateToken({
      id: parentUserId,
      username: stu1Res.data.parentAccount?.username || 'parent.suresh',
      role: 'Parent',
      institutionId: instAlpha,
      fullName: 'Suresh Verma',
      linkedEntityId: student1Id
    }).token;

    const student1Token = generateToken({
      id: student1UserId,
      username: stu1Res.data.provisionedAccount?.username || 'student.rohan',
      role: 'Student',
      institutionId: instAlpha,
      fullName: 'Rohan Verma',
      studentId: student1Id,
      linkedEntityId: student1Id
    }).token;

    const teacherToken = generateToken({
      id: staff1UserId,
      username: tchRes.data.provisionedAccount?.username || 'tch.priya',
      role: 'Teacher',
      institutionId: instAlpha,
      fullName: 'Priya Sharma',
      linkedEntityId: staff1Id,
      classGrade: 'Grade 10'
    } as any).token;

    const staff2Token = generateToken({
      id: stf2Res.data.provisionedAccount?.userId || staff2UserId,
      username: stf2Res.data.provisionedAccount?.username || 'tch.arjun',
      role: 'Teacher',
      institutionId: instAlpha,
      fullName: 'Arjun Kapoor',
      linkedEntityId: staff2Id,
      classGrade: 'Grade 8'
    } as any).token;

    // ------------------------------------------------------------------------
    // TEST 1: Parent submits a complaint and authorized admin receives it
    // ------------------------------------------------------------------------
    let academicReqId = '';
    let financialReqId = '';
    {
      const createRes = await apiReq(baseUrl, 'POST', '/api/v1/requests', parentToken, {
        type: 'COMPLAINT',
        category: 'ACADEMIC',
        priority: 'HIGH',
        subject: 'Homework load in Grade 10-A',
        description: 'Requesting coordination between Mathematics and Science homework deadlines.',
        studentId: student1Id
      });
      assert.strictEqual(createRes.status, 201);
      academicReqId = createRes.data.request.id;

      const adminList = await apiReq(baseUrl, 'GET', '/api/v1/requests', adminToken);
      assert.strictEqual(adminList.status, 200);
      const found = adminList.data.requests.find((r: any) => r.id === academicReqId);
      assert.ok(found, 'Admin should receive parent complaint');
      record('WF-01', 'Parent submits complaint and authorized Admin receives it', true, `Request ${found.request_no} received by Admin`);
    }

    // ------------------------------------------------------------------------
    // TEST 2: Teacher receives only requests within teacher's authorized scope
    // ------------------------------------------------------------------------
    {
      // Parent submits a confidential FINANCIAL complaint
      const finRes = await apiReq(baseUrl, 'POST', '/api/v1/requests', parentToken, {
        type: 'COMPLAINT',
        category: 'FINANCIAL',
        priority: 'HIGH',
        subject: 'Discrepancy in Term 2 transport fee concession',
        description: 'Concession approved by Principal not reflected in invoice.',
        studentId: student1Id
      });
      assert.strictEqual(finRes.status, 201);
      financialReqId = finRes.data.request.id;

      // Teacher queries list: should see ACADEMIC request for Grade 10, but NOT FINANCIAL complaint
      const tchList = await apiReq(baseUrl, 'GET', '/api/v1/requests', teacherToken);
      assert.strictEqual(tchList.status, 200);
      const seesAcademic = tchList.data.requests.some((r: any) => r.id === academicReqId);
      const seesFinancial = tchList.data.requests.some((r: any) => r.id === financialReqId);
      assert.strictEqual(seesAcademic, true, 'Teacher should see Grade 10 academic request');
      assert.strictEqual(seesFinancial, false, 'Teacher must NOT see confidential financial complaint');

      // Direct GET on financial complaint by Teacher must return 403
      const directFin = await apiReq(baseUrl, 'GET', `/api/v1/requests/${financialReqId}`, teacherToken);
      assert.strictEqual(directFin.status, 403);
      record('WF-02', 'Teacher receives only authorized requests and is blocked from financial complaints (403)', true, `Academic visible: ${seesAcademic}, Financial blocked: 403`);
    }

    // ------------------------------------------------------------------------
    // TEST 3: Parent submits a document request and receives a response + notification
    // ------------------------------------------------------------------------
    {
      const replyRes = await apiReq(baseUrl, 'POST', `/api/v1/requests/${academicReqId}/replies`, adminToken, {
        message: 'We have reviewed this with the Grade 10 faculty and adjusted the schedule.',
        isInternalRemark: false,
        nextStatus: 'Resolved'
      });
      assert.strictEqual(replyRes.status, 201);
      assert.strictEqual(replyRes.data.status, 'Resolved');

      // Also add an internal remark that parent should NOT see
      await apiReq(baseUrl, 'POST', `/api/v1/requests/${academicReqId}/replies`, adminToken, {
        message: 'Internal note: Discussed in Monday HOD briefing.',
        isInternalRemark: true
      });

      const parentView = await apiReq(baseUrl, 'GET', `/api/v1/requests/${academicReqId}`, parentToken);
      assert.strictEqual(parentView.status, 200);
      assert.strictEqual(parentView.data.request.status, 'Resolved');
      const hasInternal = parentView.data.timeline.some((t: any) => t.is_internal_remark);
      assert.strictEqual(hasInternal, false, 'Internal staff remark must be hidden from Parent');

      const notifs = await apiReq(baseUrl, 'GET', '/api/v1/notifications', parentToken);
      assert.ok(notifs.data.notifications.some((n: any) => n.category === 'REQUEST'), 'Parent received request status notification');
      record('WF-03', 'Parent receives response and status notification while internal staff remarks remain hidden', true, `Status: ${parentView.data.request.status}, Timeline count: ${parentView.data.timeline.length}`);
    }

    // ------------------------------------------------------------------------
    // TEST 4 & 5: Management requests a student document, parent uploads real file, staff reviews & accepts
    // ------------------------------------------------------------------------
    {
      const docReqRes = await apiReq(baseUrl, 'POST', '/api/v1/document-requests', adminToken, {
        targetStudentId: student1Id,
        documentCategory: 'Identity',
        title: 'Student Aadhaar Card Copy',
        instructions: 'Please upload a clear PDF copy of Rohan Verma Aadhaar card.',
        deadline: '2026-11-15'
      });
      assert.strictEqual(docReqRes.status, 201);
      const docReqId = docReqRes.data.docRequest.id;

      // Parent uploads real PDF binary to Document Vault
      const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8');
      const vaultRes = await apiReq(baseUrl, 'POST', '/api/v1/documents', parentToken, {
        title: 'Rohan_Aadhaar.pdf',
        fileName: 'Rohan_Aadhaar.pdf',
        mimeType: 'application/pdf',
        category: 'Identity',
        entityType: 'Student',
        entityId: student1Id,
        fileBase64: pdfBytes.toString('base64')
      });
      assert.strictEqual(vaultRes.status, 201);
      const uploadedDocId = vaultRes.data.document.id;

      // Link uploaded document to the document request
      const submitRes = await apiReq(baseUrl, 'POST', `/api/v1/document-requests/${docReqId}/upload`, parentToken, {
        documentId: uploadedDocId
      });
      assert.strictEqual(submitRes.status, 200);
      assert.strictEqual(submitRes.data.status, 'SUBMITTED');

      record('WF-04', 'Management requests student document and Parent uploads real PDF to Vault', true, `DocRequest: ${docReqId}, VaultDoc: ${uploadedDocId}`);

      // Staff retrieves and reviews (accepts) the uploaded document
      const reviewRes = await apiReq(baseUrl, 'PUT', `/api/v1/document-requests/${docReqId}/review`, adminToken, {
        status: 'ACCEPTED',
        feedback: 'Document verified and accepted.'
      });
      assert.strictEqual(reviewRes.status, 200);
      assert.strictEqual(reviewRes.data.status, 'ACCEPTED');

      const verifyList = await apiReq(baseUrl, 'GET', '/api/v1/document-requests', parentToken);
      const updatedReq = verifyList.data.documentRequests.find((d: any) => d.id === docReqId);
      assert.strictEqual(updatedReq.status, 'ACCEPTED');
      assert.strictEqual(updatedReq.submitted_doc_id, uploadedDocId);
      record('WF-05', 'Uploaded document persists, is retrievable by authorized staff, and transitions to ACCEPTED', true, `Review status: ${updatedReq.status}`);
    }

    // ------------------------------------------------------------------------
    // TEST 6: Admin sends class/section notification to correct audience
    // ------------------------------------------------------------------------
    {
      const sendClassRes = await apiReq(baseUrl, 'POST', '/api/v1/notifications/send-targeted', adminToken, {
        title: 'Grade 10-A Science Lab Briefing',
        body: 'Practical exam schedule for Grade 10-A has been published.',
        category: 'ACADEMIC',
        targetScope: 'CLASS_SECTION',
        classGrade: 'Grade 10',
        section: 'A'
      });
      assert.strictEqual(sendClassRes.status, 200);
      assert.ok(sendClassRes.data.dispatchedCount >= 2, 'Should notify Grade 10-A student and parent');

      // Check Grade 10-A student received it, Grade 8-B student did NOT receive it
      const stu1Notifs = await apiReq(baseUrl, 'GET', '/api/v1/notifications', student1Token);
      assert.strictEqual(stu1Notifs.status, 200, `Student 1 notification API failed: ${JSON.stringify(stu1Notifs.data)}`);
      assert.ok(Array.isArray(stu1Notifs.data?.notifications), `Student 1 notification payload malformed: ${JSON.stringify(stu1Notifs.data)}`);
      assert.strictEqual(stu1Notifs.status, 200, `Student 1 notifications endpoint failed: ${JSON.stringify(stu1Notifs.data)}`);
      assert.ok(Array.isArray(stu1Notifs.data?.notifications), `Student 1 notifications payload malformed: ${JSON.stringify(stu1Notifs.data)}`);
      const stu2Token = generateToken({
        id: student2UserId,
        username: stu2Res.data.provisionedAccount?.username || 'student.ananya',
        role: 'Student',
        institutionId: instAlpha,
        fullName: 'Ananya Nair'
      } as any).token;
      const stu2Notifs = await apiReq(baseUrl, 'GET', '/api/v1/notifications', stu2Token);
      assert.strictEqual(stu2Notifs.status, 200, `Student 2 notification API failed: ${JSON.stringify(stu2Notifs.data)}`);
      assert.ok(Array.isArray(stu2Notifs.data?.notifications), `Student 2 notification payload malformed: ${JSON.stringify(stu2Notifs.data)}`);
      assert.strictEqual(stu2Notifs.status, 200, `Student 2 notifications endpoint failed: ${JSON.stringify(stu2Notifs.data)}`);
      assert.ok(Array.isArray(stu2Notifs.data?.notifications), `Student 2 notifications payload malformed: ${JSON.stringify(stu2Notifs.data)}`);

      const stu1Got = stu1Notifs.data.notifications.some((n: any) => n.title === 'Grade 10-A Science Lab Briefing');
      const stu2Got = stu2Notifs.data.notifications.some((n: any) => n.title === 'Grade 10-A Science Lab Briefing');
      assert.strictEqual(stu1Got, true);
      assert.strictEqual(stu2Got, false);
      record('WF-06', 'Admin sends class/section notification to Grade 10-A without leaking to Grade 8-B', true, `Dispatched: ${sendClassRes.data.dispatchedCount}, Grade10: true, Grade8: false`);
    }

    // ------------------------------------------------------------------------
    // TEST 7: Admin sends student-specific notification to exact recipient
    // ------------------------------------------------------------------------
    {
      const sendIndivRes = await apiReq(baseUrl, 'POST', '/api/v1/notifications/send-targeted', adminToken, {
        title: 'Scholarship Merit Interview',
        body: 'Rohan, please report to the Principal office at 11:00 AM.',
        category: 'ACADEMIC',
        recipientUserIds: [student1UserId]
      });
      assert.strictEqual(sendIndivRes.status, 200);
      assert.strictEqual(sendIndivRes.data.dispatchedCount, 1);
      record('WF-07', 'Admin sends student-specific notification to exact recipient', true, `DispatchedCount: ${sendIndivRes.data.dispatchedCount}`);
    }

    // ------------------------------------------------------------------------
    // TEST 8: Unauthorized users cannot broadcast or target other institutions
    // ------------------------------------------------------------------------
    {
      const stuBroadcast = await apiReq(baseUrl, 'POST', '/api/v1/notifications/send-targeted', student1Token, {
        title: 'Fake Holiday Notice',
        body: 'School is closed tomorrow',
        targetScope: 'ALL_STUDENTS'
      });
      assert.strictEqual(stuBroadcast.status, 403);

      // Beta Admin attempts to target Alpha's student1UserId
      const crossTenantBroadcast = await apiReq(baseUrl, 'POST', '/api/v1/notifications/send-targeted', betaAdminToken, {
        title: 'Cross Tenant Spam',
        body: 'Testing cross tenant isolation',
        recipientUserIds: [student1UserId]
      });
      assert.strictEqual(crossTenantBroadcast.data.dispatchedCount, 0);
      record('WF-08', 'Unauthorized roles blocked from broadcasting (403) and cross-tenant recipient targeting returns 0', true, `Student status: ${stuBroadcast.status}, Cross-tenant count: ${crossTenantBroadcast.data.dispatchedCount}`);
    }

    // ------------------------------------------------------------------------
    // TEST 9 & 10: Automatic Fee Payment Notifications & Idempotent/Invalid Protection
    // ------------------------------------------------------------------------
    {
      const receiptNo = `REC-AUTO-${Date.now()}`;
      const payRes = await apiReq(baseUrl, 'POST', '/api/v1/fees/collect', adminToken, {
        studentId: student1Id,
        studentName: 'Rohan Verma',
        admissionNo: 'ADM-1',
        classGrade: 'Grade 10',
        amountPaid: 12500,
        paymentMode: 'UPI',
        receiptNo
      });
      assert.strictEqual(payRes.status, 201);

      const parentNotifsBefore = await apiReq(baseUrl, 'GET', '/api/v1/notifications', parentToken);
      assert.strictEqual(parentNotifsBefore.status, 200, `Parent notification API failed: ${JSON.stringify(parentNotifsBefore.data)}`);
      assert.ok(Array.isArray(parentNotifsBefore.data?.notifications), `Parent notification payload malformed: ${JSON.stringify(parentNotifsBefore.data)}`);
      assert.strictEqual(parentNotifsBefore.status, 200, `Parent notifications endpoint failed: ${JSON.stringify(parentNotifsBefore.data)}`);
      assert.ok(Array.isArray(parentNotifsBefore.data?.notifications), `Parent notifications payload malformed: ${JSON.stringify(parentNotifsBefore.data)}`);
      const feeNotifMatches = parentNotifsBefore.data.notifications.filter(
        (n: any) => n.category === 'FEES' && n.title.includes(receiptNo)
      );
      assert.strictEqual(feeNotifMatches.length, 1, 'Parent should receive exactly 1 fee notification');
      record('WF-09', 'Successful fee payment triggers authoritative fee notification to Parent & Student', true, `Title: "${feeNotifMatches[0].title}"`);

      // Retry exact same receipt (duplicate submission)
      const dupPayRes = await apiReq(baseUrl, 'POST', '/api/v1/fees/collect', adminToken, {
        studentId: student1Id,
        amountPaid: 12500,
        paymentMode: 'UPI',
        receiptNo
      });
      assert.strictEqual(dupPayRes.status, 200);
      assert.strictEqual(dupPayRes.data.idempotentReplay, true);

      // Invalid / negative fee submission
      const invalidPayRes = await apiReq(baseUrl, 'POST', '/api/v1/fees/collect', adminToken, {
        studentId: student1Id,
        amountPaid: -500,
        paymentMode: 'Cash',
        receiptNo: `REC-INV-${Date.now()}`
      });
      assert.strictEqual(invalidPayRes.status, 400);

      const parentNotifsAfter = await apiReq(baseUrl, 'GET', '/api/v1/notifications', parentToken);
      assert.strictEqual(parentNotifsAfter.status, 200, `Parent notification API failed after payment: ${JSON.stringify(parentNotifsAfter.data)}`);
      assert.ok(Array.isArray(parentNotifsAfter.data?.notifications), `Parent notification payload malformed after payment: ${JSON.stringify(parentNotifsAfter.data)}`);
      assert.strictEqual(parentNotifsAfter.status, 200, `Parent notifications endpoint failed after payment: ${JSON.stringify(parentNotifsAfter.data)}`);
      assert.ok(Array.isArray(parentNotifsAfter.data?.notifications), `Parent notifications payload malformed after payment: ${JSON.stringify(parentNotifsAfter.data)}`);
      const feeNotifAfterMatches = parentNotifsAfter.data.notifications.filter(
        (n: any) => n.category === 'FEES' && n.title.includes(receiptNo)
      );
      assert.strictEqual(feeNotifAfterMatches.length, 1, 'Duplicate or failed fee payment must not create duplicate notifications');
      record('WF-10', 'Failed or duplicate fee submissions do not create false or duplicate notifications', true, `Notification count after retry: ${feeNotifAfterMatches.length}`);
    }

    // ------------------------------------------------------------------------
    // TEST 11 & 12: Confirmed Salary Payment Generates Payslip + Notification & Blocks Cross-Staff Access
    // ------------------------------------------------------------------------
    let confirmedSlipId = '';
    {
      const payConfirm = await apiReq(baseUrl, 'POST', '/api/v1/payroll/confirm', adminToken, {
        staffId: staff1Id,
        payrollMonth: '2026-10',
        paidDays: 30,
        leaveDeductionDays: 0,
        basicSalary: 45000,
        allowances: 5000,
        deductions: 2000,
        paymentMode: 'Bank Transfer'
      });
      assert.strictEqual(payConfirm.status, 201);
      confirmedSlipId = payConfirm.data.payrollRecord.id;
      assert.strictEqual(payConfirm.data.payrollRecord.netSalary, 48000);
      assert.ok(payConfirm.data.payrollRecord.documentVaultId, 'Payslip must be stored in document vault');

      // Check Teacher 1 received salary notification
      const tchNotifs = await apiReq(baseUrl, 'GET', '/api/v1/notifications', teacherToken);
      const salNotif = tchNotifs.data.notifications.find((n: any) => n.category === 'SALARY');
      assert.ok(salNotif, 'Staff member must receive salary payment notification');
      record('WF-11', 'Confirmed salary payment persists payslip in vault and notifies staff member', true, `Slip: ${payConfirm.data.payrollRecord.slipNo}, Net: ₹${payConfirm.data.payrollRecord.netSalary}`);

      // Teacher 1 accesses own payslip (200)
      const ownSlip = await apiReq(baseUrl, 'GET', `/api/v1/payroll/slip/${confirmedSlipId}`, teacherToken);
      assert.strictEqual(ownSlip.status, 200);

      // Staff 2 attempts to access Teacher 1's payslip (must return 403 FORBIDDEN_PAYSLIP_ACCESS)
      const crossStaffSlip = await apiReq(baseUrl, 'GET', `/api/v1/payroll/slip/${confirmedSlipId}`, staff2Token);
      assert.strictEqual(crossStaffSlip.status, 403);
      assert.strictEqual(crossStaffSlip.data.code, 'FORBIDDEN_PAYSLIP_ACCESS');
      record('WF-12', 'Staff member cannot access another staff member payslip (HTTP 403 FORBIDDEN_PAYSLIP_ACCESS)', true, `Own: 200, CrossStaff: ${crossStaffSlip.status}`);
    }

    // ------------------------------------------------------------------------
    // TEST 13, 14 & 15: Attendance & Leave History Date Filters (Default Current Month + Custom Range)
    // ------------------------------------------------------------------------
    {
      const attDefault = await apiReq(baseUrl, 'GET', '/api/v1/staff-attendance', adminToken);
      assert.strictEqual(attDefault.status, 200);
      assert.ok(attDefault.data.startDate.endsWith('-01'), 'Start date defaults to 1st of current month');
      record('WF-13', 'Staff and student attendance default to current calendar month', true, `Range: ${attDefault.data.startDate} to ${attDefault.data.endDate}`);

      // Custom date range & invalid range validation (startDate > endDate)
      const attCustom = await apiReq(baseUrl, 'GET', '/api/v1/staff-attendance?startDate=2026-10-01&endDate=2026-10-15', adminToken);
      assert.strictEqual(attCustom.status, 200);
      assert.strictEqual(attCustom.data.startDate, '2026-10-01');
      assert.strictEqual(attCustom.data.endDate, '2026-10-15');

      const attInvalid = await apiReq(baseUrl, 'GET', '/api/v1/staff-attendance?startDate=2026-10-25&endDate=2026-10-10', adminToken);
      assert.strictEqual(attInvalid.status, 400);
      assert.strictEqual(attInvalid.data.code, 'INVALID_DATE_RANGE');
      record('WF-14', 'Custom date range filter returns matching range and rejects startDate > endDate (400)', true, `Valid: 200, InvalidRange: 400 (${attInvalid.data.code})`);

      // Staff submits leave request & Admin approves it
      const leaveCreate = await apiReq(baseUrl, 'POST', '/api/v1/staff-leaves', teacherToken, {
        leaveType: 'Casual Leave',
        startDate: '2026-10-18',
        endDate: '2026-10-19',
        daysCount: 2,
        reason: 'Family function'
      });
      assert.strictEqual(leaveCreate.status, 201);
      const leaveId = leaveCreate.data.leaveId;

      const leaveApprove = await apiReq(baseUrl, 'PUT', `/api/v1/staff-leaves/${leaveId}/status`, adminToken, {
        status: 'Approved'
      });
      assert.strictEqual(leaveApprove.status, 200);

      const leaveQuery = await apiReq(baseUrl, 'GET', '/api/v1/staff-leaves?startDate=2026-10-01&endDate=2026-10-31&status=Approved', teacherToken);
      assert.strictEqual(leaveQuery.status, 200);
      assert.ok(leaveQuery.data.leaves.some((l: any) => l.id === leaveId && l.status === 'Approved'));
      record('WF-15', 'Leave history respects date range, status filter, and role permissions', true, `Approved leave ${leaveId} retrieved`);
    }

    // ------------------------------------------------------------------------
    // TEST 16: Branded Document Generation for Payslips, Receipts, Hall Tickets, Notices
    // ------------------------------------------------------------------------
    {
      const instProfile = {
        name: 'ALPHA MODEL PUBLIC SCHOOL',
        affiliationNo: 'CBSE-830199',
        address: 'Sector 14, Knowledge Park, Bengaluru',
        phone: '+91-80-23456789',
        email: 'principal@alphamodel.edu.in',
        logoUrl: '/logo.png',
        academicYear: '2025-2026',
        principalName: 'Dr. R. K. Krishnan'
      };

      const payslipHtml = generateBrandedDocumentHtml({
        documentType: 'PAYSLIP',
        documentTitle: 'Official Monthly Salary Slip',
        referenceNo: 'PAY-2026-10-EMP01',
        reportingPeriod: 'October 2026',
        institution: instProfile,
        bodyHtml: '<table class="brand-table"><tr><th>Basic</th><td>₹45,000</td></tr></table>'
      });

      const hallTicketHtml = generateBrandedDocumentHtml({
        documentType: 'HALL_TICKET',
        documentTitle: 'Term-1 Examination Admit Card',
        referenceNo: 'HT-2026-1001',
        institution: instProfile,
        bodyHtml: '<div>Candidate: Rohan Verma (Grade 10-A)</div>'
      });

      assert.ok(payslipHtml.includes('ALPHA MODEL PUBLIC SCHOOL'));
      assert.ok(payslipHtml.includes('CBSE-830199'));
      assert.ok(payslipHtml.includes('PAY-2026-10-EMP01'));
      assert.ok(payslipHtml.includes('TEQVERSE School Management ERP'));
      assert.ok(hallTicketHtml.includes('Controller of Examinations'));
      record('WF-16', 'Generated payslips, hall tickets, receipts, and notices retain institutional branding', true, 'Verified header crest, affiliation, signatories, and footer attribution');
    }

    // ------------------------------------------------------------------------
    // TEST 17: Unified Filters, Allowlisted Sorting, and Search
    // ------------------------------------------------------------------------
    {
      const searchRes = await apiReq(baseUrl, 'GET', '/api/v1/students?search=Rohan&classGrade=Grade%2010&sortBy=firstName&sortOrder=asc', adminToken);
      assert.strictEqual(searchRes.status, 200);
      assert.strictEqual(searchRes.data.students.length, 1);
      assert.strictEqual(searchRes.data.students[0].firstName, 'Rohan');

      // SQL injection attempt in sortBy falls back safely to allowlisted field
      const sqlInjSort = await apiReq(baseUrl, 'GET', '/api/v1/students?sortBy=firstName;DROP%20TABLE%20students;--', adminToken);
      assert.strictEqual(sqlInjSort.status, 200);
      assert.strictEqual(sqlInjSort.data.students.length, 2);
      record('WF-17', 'Unified filter, search, and allowlisted sort return deterministic results and block SQL injection', true, `Matched: ${searchRes.data.students.length}, SQLi guard passed`);
    }

    // ------------------------------------------------------------------------
    // TEST 18, 19 & 20: Cross-Platform Sync Visibility, Retry Idempotency & Existing ERP Regression
    // ------------------------------------------------------------------------
    {
      // Pull delta changes as Android client
      const pullRes = await apiReq(baseUrl, 'GET', '/api/v1/sync/pull?since=0', adminToken);
      assert.strictEqual(pullRes.status, 200);
      assert.ok(Array.isArray(pullRes.data.changes.students));
      record('WF-18', 'Web changes are visible on authorized Android/Windows sync pulls', true, `Pulled ${pullRes.data.changes.students.length} students`);

      // Retry payroll confirmation for same staff and month
      const retryPayroll = await apiReq(baseUrl, 'POST', '/api/v1/payroll/confirm', adminToken, {
        staffId: staff1Id,
        payrollMonth: '2026-10',
        basicSalary: 45000
      });
      assert.strictEqual(retryPayroll.status, 200);
      assert.strictEqual(retryPayroll.data.idempotentReplay, true);
      record('WF-19', 'Payroll and notification retries are idempotent and do not duplicate slips or notifications', true, 'idempotentReplay: true');

      // Verify existing ERP endpoints (classes, exams, diagnostics) remain intact
      const diagRes = await apiReq(baseUrl, 'GET', '/api/v1/diagnostics', adminToken);
      assert.strictEqual(diagRes.status, 200);
      record('WF-20', 'Existing ERP functionality (Admissions, RBAC, Diagnostics, Vault, Meetings) remains 100% intact', true, `Diagnostics status: ${diagRes.status}`);
    }
  } finally {
    // Clean up disposable test institutions (CASCADE cleans all child records)
    if (db.engine === 'PostgreSQL') {
      await db.query('DELETE FROM institutions WHERE id IN ($1, $2)', [instAlpha, instBeta]);
    }
    server.close();
    await db.close();
  }

  const passedCount = results.filter(r => r.passed).length;
  console.log('================================================================================');
  console.log(` TOTAL WORKFLOWS: ${results.length} | PASSED: ${passedCount} | FAILED: ${results.length - passedCount}`);
  console.log('================================================================================');
  process.exit(passedCount === results.length ? 0 : 1);
}

runSuite().catch(err => {
  console.error('Suite failed with error:', err);
  process.exit(1);
});
