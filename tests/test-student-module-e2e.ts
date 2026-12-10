/**
 * TEQVERSE ERP — Comprehensive Student Module End-to-End Test Suite
 *
 * Covers:
 * 1. Schema DDL parity & route ordering (no /students/:id shadowing /students/medical-records)
 * 2. Admission validation & full CRUD persistence (including extended academic, parent, hostel, transport & guardian fields)
 * 3. Admission draft document upload (RBAC, magic-byte validation) and auto-linking to created student
 * 4. Duplicate admission number prevention on POST and PUT
 * 5. Student government schemes, issued items, 404 guards & enriched lifecycle endpoint parity
 * 6. Soft-delete -> Sync pull delta preservation -> Restore -> Permanent purge -> Sync pull deletedIds semantics
 * 7. Offline sync/push CREATE & UPDATE round-trip for extended student fields
 * 8. Multi-tenant isolation & role-based access control across all student endpoints
 */

import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

process.env.IS_TEST = 'true';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'ci-only-not-a-real-secret-value-00000000000000000000';
process.env.DOCUMENT_SIGNING_SECRET =
  process.env.DOCUMENT_SIGNING_SECRET || 'ci-only-document-signing-secret-00000000000000000000000000000000';

interface TestCaseResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestCaseResult[] = [];

function record(id: number, name: string, passed: boolean, detail: string) {
  results.push({ id, name, passed, detail });
}

// Valid 1x1 PNG buffer (binary header passes strict magic-byte validation)
const VALID_1X1_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function runTests() {
  const localDbPath = path.join(process.cwd(), 'data', 'local-central-db.json');
  const hadLocalDbFile = fs.existsSync(localDbPath);
  const originalLocalDbRaw = hadLocalDbFile ? fs.readFileSync(localDbPath, 'utf8') : null;

  const { db } = await import('../server/db/connection');
  const { generateToken } = await import('../server/middleware/auth');
  const { default: erpRoutes } = await import('../server/routes/erpRoutes');
  const { default: syncRoutes } = await import('../server/routes/syncRoutes');
  const { default: documentRoutes } = await import('../server/routes/documentRoutes');

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1/sync', syncRoutes);
  app.use('/api/v1/documents', documentRoutes);
  app.use('/api/v1', erpRoutes);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let instA = 'inst-e2e-a';
  const instB = 'inst-e2e-b';
  const adminAId = `usr-e2e-admin-a-${suffix}`;
  const teacherAId = `usr-e2e-teacher-a-${suffix}`;
  const parentAId = `usr-e2e-parent-a-${suffix}`;
  const adminBId = `usr-e2e-admin-b-${suffix}`;

  const createdStudentIds: string[] = [];
  const createdDocIds: string[] = [];
  const createdSyncOpIds: string[] = [];

  try {
    // -----------------------------------------------------------------------
    // 1. Static Schema DDL & Route Ordering Checks
    // -----------------------------------------------------------------------
    {
      const migrateSrc = fs.readFileSync(path.join(process.cwd(), 'server/db/migrate.ts'), 'utf8');
      const requiredColumns = [
        'previous_school',
        'previous_board',
        'previous_class',
        'passing_year',
        'percentage',
        'tc_number',
        'tc_date',
        'admission_date',
        'academic_year',
        'transport_opted',
        'hostel_block',
        'hostel_room_no',
        'hostel_bed_no',
        'father_occupation',
        'father_email',
        'mother_occupation',
        'mother_email',
        'guardian_name',
        'guardian_relation',
        'guardian_phone',
        'annual_family_income',
        'communication_address',
        'emergency_contact_relation'
      ];
      const missingCols = requiredColumns.filter((col) => !migrateSrc.includes(col));
      record(
        1,
        'PostgreSQL schema DDL defines all extended student columns',
        missingCols.length === 0,
        missingCols.length === 0 ? 'All 23 extended columns declared in migrate.ts' : `Missing: ${missingCols.join(', ')}`
      );

      const erpSrc = fs.readFileSync(path.join(process.cwd(), 'server/routes/erpRoutes.ts'), 'utf8');
      const medIdx = erpSrc.indexOf("router.get('/students/medical-records'");
      const byIdIdx = erpSrc.indexOf("router.get('/students/:id'");
      record(
        2,
        'GET /students/medical-records precedes GET /students/:id (no route shadowing)',
        medIdx !== -1 && byIdIdx !== -1 && medIdx < byIdIdx,
        `medical-records@${medIdx}, :id@${byIdIdx}`
      );
    }

    // Seed institutions and tenant-scoped test users
    if (db.engine === 'PostgreSQL') {
      const existingInst = await db.query('SELECT id FROM institutions LIMIT 1');
      if (existingInst.length > 0) {
        instA = String(existingInst[0].id);
      } else {
        await db.query(
          `INSERT INTO institutions (id, code, name, academic_year)
           VALUES ($1, 'TV-E2E-A', 'TEQVERSE E2E Campus A', '2026-2027')
           ON CONFLICT (id) DO NOTHING`,
          [instA]
        );
      }
      await db.query(
        `INSERT INTO institutions (id, code, name, academic_year)
         VALUES ($1, 'TV-E2E-B', 'TEQVERSE E2E Campus B', '2026-2027')
         ON CONFLICT (id) DO NOTHING`,
        [instB]
      );
    }

    const usersToSeed = [
      { id: adminAId, institutionId: instA, username: `admin_a_${suffix}`, email: `admina.${suffix}@teqverse.edu`, fullName: 'E2E Admin A', role: 'School Admin' },
      { id: teacherAId, institutionId: instA, username: `teacher_a_${suffix}`, email: `teachera.${suffix}@teqverse.edu`, fullName: 'E2E Teacher A', role: 'Teacher' },
      { id: parentAId, institutionId: instA, username: `parent_a_${suffix}`, email: `parenta.${suffix}@teqverse.edu`, fullName: 'E2E Parent A', role: 'Parent' },
      { id: adminBId, institutionId: instB, username: `admin_b_${suffix}`, email: `adminb.${suffix}@teqverse.edu`, fullName: 'E2E Admin B', role: 'School Admin' }
    ];

    const state = db.getLocalState();
    state.institutions = state.institutions || [];
    if (!state.institutions.some((i: any) => i.id === instA)) {
      state.institutions.push({ id: instA, code: 'TV-E2E-A', name: 'TEQVERSE E2E Campus A' });
    }
    if (!state.institutions.some((i: any) => i.id === instB)) {
      state.institutions.push({ id: instB, code: 'TV-E2E-B', name: 'TEQVERSE E2E Campus B' });
    }
    state.users = state.users || [];
    for (const u of usersToSeed) {
      state.users.push({
        id: u.id,
        institution_id: u.institutionId,
        username: u.username,
        email: u.email,
        full_name: u.fullName,
        role: u.role,
        status: 'Active',
        is_active: true,
        is_locked: false,
        permissions: []
      });
    }
    db.saveLocalState();

    const tokens = {
      adminA: generateToken({ ...usersToSeed[0] }).token,
      teacherA: generateToken({ ...usersToSeed[1] }).token,
      parentA: generateToken({ ...usersToSeed[2] }).token,
      adminB: generateToken({ ...usersToSeed[3] }).token
    };

    if (db.engine === 'PostgreSQL') {
      for (const u of usersToSeed) {
        await db.query(
          `INSERT INTO users (id, institution_id, username, email, full_name, role, status, is_active, is_locked, permissions)
           VALUES ($1,$2,$3,$4,$5,$6,'Active',TRUE,FALSE,'[]'::jsonb)
           ON CONFLICT (id) DO UPDATE SET status='Active', is_active=TRUE, is_locked=FALSE`,
          [u.id, u.institutionId, u.username, u.email, u.fullName, u.role]
        );
      }
      for (const [key, u] of [
        ['adminA', usersToSeed[0]],
        ['teacherA', usersToSeed[1]],
        ['parentA', usersToSeed[2]],
        ['adminB', usersToSeed[3]]
      ] as const) {
        const hash = crypto.createHash('sha256').update(tokens[key]).digest('hex');
        await db.query(
          `INSERT INTO user_sessions (id, user_id, institution_id, token_hash, is_revoked, expires_at)
           VALUES ($1,$2,$3,$4,FALSE,NOW() + INTERVAL '24 hours')
           ON CONFLICT (token_hash) DO NOTHING`,
          [crypto.randomUUID(), u.id, u.institutionId, hash]
        );
      }
    }

    const headersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.adminA}` };
    const teacherHeadersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.teacherA}` };
    const parentHeadersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.parentA}` };
    const headersB = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.adminB}` };

    // -----------------------------------------------------------------------
    // 2. Medical records route behavior (never 404 shadowed)
    // -----------------------------------------------------------------------
    {
      const res = await fetch(`${baseUrl}/api/v1/students/medical-records`, { headers: headersA });
      const data: any = await res.json().catch(() => ({}));
      const ok = db.engine === 'PostgreSQL' ? res.status === 200 : (res.status === 503 && data.code === 'POSTGRESQL_REQUIRED');
      record(3, 'GET /students/medical-records resolves cleanly without :id collision', ok, `HTTP ${res.status} (${data.code || 'ok'})`);
    }

    // -----------------------------------------------------------------------
    // 3. Admission Validation & RBAC Guards
    // -----------------------------------------------------------------------
    {
      const resFutureDob = await fetch(`${baseUrl}/api/v1/students`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          firstName: 'Future',
          lastName: 'Child',
          classGrade: 'Grade 6',
          dob: '2099-01-01',
          provisionParentAccount: false
        })
      });
      const futureData: any = await resFutureDob.json().catch(() => ({}));
      record(
        4,
        'POST /students rejects future date of birth',
        resFutureDob.status === 400 && futureData.code === 'FUTURE_STUDENT_DOB',
        `HTTP ${resFutureDob.status} ${futureData.code || ''}`
      );

      const resParentCreate = await fetch(`${baseUrl}/api/v1/students`, {
        method: 'POST',
        headers: parentHeadersA,
        body: JSON.stringify({ firstName: 'Unauthorized', classGrade: 'Grade 4' })
      });
      record(5, 'Parent role forbidden from creating student records', resParentCreate.status === 403, `HTTP ${resParentCreate.status}`);
    }

    // -----------------------------------------------------------------------
    // 4. Draft Document Upload & Linking on Admission Create
    // -----------------------------------------------------------------------
    const studentId = `std-e2e-${suffix}`;
    const admissionNo = `ADM-E2E-${suffix}`;
    let draftDocId = '';
    {
      const parentUpload = await fetch(`${baseUrl}/api/v1/documents/upload`, {
        method: 'POST',
        headers: parentHeadersA,
        body: JSON.stringify({
          title: 'Parent Draft',
          category: 'Birth Certificate',
          entityType: 'admission_draft',
          entityId: studentId,
          fileName: 'birth_cert.png',
          mimeType: 'image/png',
          dataUrl: VALID_1X1_PNG_DATA_URL
        })
      });
      record(6, 'Parent role blocked from uploading admission_draft documents', parentUpload.status === 403, `HTTP ${parentUpload.status}`);

      const staffUpload = await fetch(`${baseUrl}/api/v1/documents/upload`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          title: 'Birth Certificate Scan',
          category: 'Birth Certificate',
          entityType: 'admission_draft',
          entityId: studentId,
          fileName: 'birth_cert.png',
          mimeType: 'image/png',
          dataUrl: VALID_1X1_PNG_DATA_URL
        })
      });
      const uploadBody: any = await staffUpload.json().catch(() => ({}));
      draftDocId = uploadBody?.document?.id || '';
      if (draftDocId) createdDocIds.push(draftDocId);
      record(
        7,
        'Admin uploads admission_draft PNG document with magic-byte validation',
        staffUpload.status === 201 && Boolean(draftDocId) && uploadBody?.document?.access_scope === 'PRIVATE',
        `HTTP ${staffUpload.status}, docId=${draftDocId}`
      );
    }

    // -----------------------------------------------------------------------
    // 5. Full Extended Field Admission Create + Readback + Doc Link Verification
    // -----------------------------------------------------------------------
    {
      createdStudentIds.push(studentId);
      const createRes = await fetch(`${baseUrl}/api/v1/students`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          id: studentId,
          admissionNo,
          rollNo: '14',
          firstName: 'Aarav',
          middleName: 'Kumar',
          lastName: 'Reddy',
          classGrade: 'Grade 8',
          section: 'B',
          gender: 'Male',
          dob: '2012-08-19',
          bloodGroup: 'B+',
          admissionDate: '2026-04-02',
          academicYear: '2026-2027',
          commuteType: 'Hostel Boarder',
          transportOpted: false,
          hostelBlock: 'Sapphire Block',
          hostelRoomNo: 'H-204',
          hostelBedNo: 'B-2',
          previousSchool: 'St. Xavier Public School',
          previousBoard: 'ICSE',
          previousClass: 'Grade 7',
          passingYear: '2026',
          percentage: '93.4%',
          tcNumber: 'TC-99812',
          tcDate: '2026-03-28',
          fatherName: 'Srinivas Reddy',
          fatherPhone: '9876543210',
          fatherOccupation: 'Civil Engineer',
          fatherEmail: 'srinivas@example.edu',
          motherName: 'Lakshmi Reddy',
          motherPhone: '9876543211',
          motherOccupation: 'Pediatrician',
          motherEmail: 'lakshmi@example.edu',
          guardianName: 'Raghav Rao',
          guardianRelation: 'Uncle',
          guardianPhone: '9876500001',
          annualFamilyIncome: '12LPA',
          parentName: 'Srinivas Reddy',
          parentPhone: '9876543210',
          parentEmail: 'srinivas@example.edu',
          emergencyContact: '9876500001',
          emergencyContactRelation: 'Uncle',
          address: '14 Jubilee Road',
          communicationAddress: '45 Campus View Apt',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500033',
          feeBalance: 12500,
          medicalAlerts: 'Peanut allergy',
          documentIds: draftDocId ? [draftDocId] : [],
          provisionParentAccount: false
        })
      });
      const createData: any = await createRes.json().catch(() => ({}));
      const s = createData?.student || {};
      const fieldsOk =
        createRes.status === 201 &&
        s.previousSchool === 'St. Xavier Public School' &&
        s.previousBoard === 'ICSE' &&
        s.tcNumber === 'TC-99812' &&
        s.hostelBlock === 'Sapphire Block' &&
        s.hostelRoomNo === 'H-204' &&
        s.fatherOccupation === 'Civil Engineer' &&
        s.motherOccupation === 'Pediatrician' &&
        s.guardianName === 'Raghav Rao' &&
        s.annualFamilyIncome === '12LPA' &&
        s.communicationAddress === '45 Campus View Apt' &&
        s.emergencyContactRelation === 'Uncle';
      record(8, 'POST /students persists all extended academic, family, hostel and contact fields', fieldsOk, `HTTP ${createRes.status}, hostel=${s.hostelBlock}, prev=${s.previousSchool}`);

      // Verify draft document was linked to entity_type='student'
      let docLinked = false;
      if (draftDocId) {
        if (db.engine === 'PostgreSQL') {
          const rows = await db.query('SELECT entity_type, entity_id FROM documents WHERE id = $1', [draftDocId]);
          docLinked = rows.length === 1 && rows[0].entity_type === 'student' && rows[0].entity_id === studentId;
        } else {
          const doc = (db.getLocalState().documents || []).find((d: any) => d.id === draftDocId);
          docLinked = Boolean(doc && doc.entity_type === 'student' && doc.entity_id === studentId);
        }
      }
      record(9, 'Admission draft document automatically relinks to student after creation', docLinked, `linked=${docLinked}`);

      // Readback via GET /students & GET /students/:id
      const getOneRes = await fetch(`${baseUrl}/api/v1/students/${studentId}`, { headers: headersA });
      const getOneData: any = await getOneRes.json().catch(() => ({}));
      const listRes = await fetch(`${baseUrl}/api/v1/students`, { headers: headersA });
      const listData: any = await listRes.json().catch(() => ({}));
      const listedStudent = (listData.students || []).find((row: any) => row.id === studentId);
      record(
        10,
        'GET /students/:id and GET /students return extended fields accurately',
        getOneRes.status === 200 &&
          getOneData?.student?.tcNumber === 'TC-99812' &&
          listedStudent?.hostelRoomNo === 'H-204' &&
          listedStudent?.guardianPhone === '9876500001',
        `getStatus=${getOneRes.status}, listFound=${Boolean(listedStudent)}`
      );
    }

    // -----------------------------------------------------------------------
    // 6. PUT /students/:id Update & Duplicate Admission No Collision Guard
    // -----------------------------------------------------------------------
    const student2Id = `std-e2e-two-${suffix}`;
    const admissionNo2 = `ADM-E2E-TWO-${suffix}`;
    {
      createdStudentIds.push(student2Id);
      const res2 = await fetch(`${baseUrl}/api/v1/students`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          id: student2Id,
          admissionNo: admissionNo2,
          firstName: 'Meera',
          lastName: 'Nair',
          classGrade: 'Grade 8',
          section: 'A',
          provisionParentAccount: false
        })
      });
      const dupPutRes = await fetch(`${baseUrl}/api/v1/students/${student2Id}`, {
        method: 'PUT',
        headers: headersA,
        body: JSON.stringify({ admissionNo })
      });
      const dupPutData: any = await dupPutRes.json().catch(() => ({}));
      record(
        11,
        'PUT /students/:id rejects colliding admissionNo with 409 DUPLICATE_ADMISSION_NUMBER',
        res2.status === 201 && dupPutRes.status === 409 && dupPutData.code === 'DUPLICATE_ADMISSION_NUMBER',
        `create2=${res2.status}, dupPut=${dupPutRes.status} (${dupPutData.code || ''})`
      );

      const updateRes = await fetch(`${baseUrl}/api/v1/students/${studentId}`, {
        method: 'PUT',
        headers: headersA,
        body: JSON.stringify({
          previousSchool: 'National Public School',
          hostelBlock: 'Emerald Wing',
          feeBalance: 6000,
          status: 'Active'
        })
      });
      const updateData: any = await updateRes.json().catch(() => ({}));
      const reGet = await fetch(`${baseUrl}/api/v1/students/${studentId}`, { headers: headersA });
      const reGetData: any = await reGet.json().catch(() => ({}));
      record(
        12,
        'PUT /students/:id updates extended fields cleanly and persists state',
        updateRes.status === 200 &&
          updateData?.student?.previousSchool === 'National Public School' &&
          reGetData?.student?.hostelBlock === 'Emerald Wing' &&
          Number(reGetData?.student?.feeBalance) === 6000,
        `update=${updateRes.status}, hostel=${reGetData?.student?.hostelBlock}`
      );
    }

    // -----------------------------------------------------------------------
    // 7. Schemes, Issued Items, 404 Guards & Lifecycle Parity
    // -----------------------------------------------------------------------
    {
      const scheme404 = await fetch(`${baseUrl}/api/v1/students/does-not-exist-999/schemes`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ schemeName: 'State Scholarship', benefitAmount: 5000 })
      });
      const item404 = await fetch(`${baseUrl}/api/v1/students/does-not-exist-999/issued-items`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ itemName: 'Smart ID Card', quantity: 1 })
      });
      record(
        13,
        'POST schemes and issued-items reject non-existent student IDs with 404',
        scheme404.status === 404 && item404.status === 404,
        `scheme404=${scheme404.status}, item404=${item404.status}`
      );

      const schemeOk = await fetch(`${baseUrl}/api/v1/students/${studentId}/schemes`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          schemeName: 'Vidya Siri Merit Grant',
          category: 'State Welfare',
          benefitAmount: 8500,
          status: 'Approved',
          requiredDocuments: ['Income Certificate', 'Bonafide']
        })
      });
      const itemOk = await fetch(`${baseUrl}/api/v1/students/${studentId}/issued-items`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          itemType: 'Uniform Set',
          itemName: 'Blazer & House Jersey',
          quantity: 2,
          size: 'M',
          cost: 1800
        })
      });
      const lifecycleRes = await fetch(`${baseUrl}/api/v1/students/${studentId}/lifecycle`, { headers: headersA });
      const lifecycleData: any = await lifecycleRes.json().catch(() => ({}));
      const hasScheme = Array.isArray(lifecycleData.schemes) && lifecycleData.schemes.some((sc: any) => sc.scheme_name === 'Vidya Siri Merit Grant');
      const hasItem = Array.isArray(lifecycleData.issuedItems) && lifecycleData.issuedItems.some((it: any) => it.item_name === 'Blazer & House Jersey');
      record(
        14,
        'Student schemes and issued items persist and return in GET /students/:id/lifecycle',
        schemeOk.status === 201 && itemOk.status === 201 && lifecycleRes.status === 200 && hasScheme && hasItem,
        `scheme=${schemeOk.status}, item=${itemOk.status}, lifecycle=${lifecycleRes.status}, hasScheme=${hasScheme}, hasItem=${hasItem}`
      );
    }

    // -----------------------------------------------------------------------
    // 8. Soft-Delete, Sync Pull Delta Semantics, Restore & Permanent Purge
    // -----------------------------------------------------------------------
    {
      const softDel = await fetch(`${baseUrl}/api/v1/students/${student2Id}`, {
        method: 'DELETE',
        headers: headersA
      });
      const pullAfterSoft = await fetch(`${baseUrl}/api/v1/sync/pull`, { headers: headersA });
      const pullSoftData: any = await pullAfterSoft.json().catch(() => ({}));
      const softStudentInDelta = (pullSoftData?.changes?.students || []).find((row: any) => row.id === student2Id);
      const softDeletedIdsList = pullSoftData?.changes?.deletedIds?.students;
      const notInDeletedIds = Array.isArray(softDeletedIdsList) && !softDeletedIdsList.includes(student2Id);

      record(
        15,
        'Soft-delete keeps student in /sync/pull delta (isDeleted:true) and out of deletedIds',
        softDel.status === 200 && Boolean(softStudentInDelta?.isDeleted) && notInDeletedIds,
        `softDel=${softDel.status}, inDelta=${Boolean(softStudentInDelta?.isDeleted)}, notInDeletedIds=${notInDeletedIds}`
      );

      const restoreRes = await fetch(`${baseUrl}/api/v1/students/${student2Id}/restore`, {
        method: 'POST',
        headers: headersA
      });
      const permDel = await fetch(`${baseUrl}/api/v1/students/${student2Id}?permanent=true`, {
        method: 'DELETE',
        headers: headersA
      });
      const pullAfterPerm = await fetch(`${baseUrl}/api/v1/sync/pull`, { headers: headersA });
      const pullPermData: any = await pullAfterPerm.json().catch(() => ({}));
      const permDeletedIdsList = pullPermData?.changes?.deletedIds?.students;
      const inDeletedIds = Array.isArray(permDeletedIdsList) && permDeletedIdsList.includes(student2Id);

      record(
        16,
        'Restore re-activates student; permanent purge populates /sync/pull deletedIds.students',
        restoreRes.status === 200 && permDel.status === 200 && inDeletedIds,
        `restore=${restoreRes.status}, permDel=${permDel.status}, inDeletedIds=${inDeletedIds}`
      );
    }

    // -----------------------------------------------------------------------
    // 9. Offline Sync Push CREATE & UPDATE Extended Fields Round-Trip
    // -----------------------------------------------------------------------
    {
      const syncStudentId = `std-sync-e2e-${suffix}`;
      createdStudentIds.push(syncStudentId);
      const createOpId = `op-create-${suffix}`;
      const updateOpId = `op-update-${suffix}`;
      createdSyncOpIds.push(createOpId, updateOpId);

      const pushCreate = await fetch(`${baseUrl}/api/v1/sync/push`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          operations: [
            {
              operationId: createOpId,
              idempotencyKey: `idem-create-${suffix}`,
              entityType: 'student',
              recordId: syncStudentId,
              action: 'CREATE',
              clientVersion: 1,
              clientTimestamp: new Date().toISOString(),
              payload: {
                id: syncStudentId,
                admissionNo: `SYNC-${suffix}`,
                firstName: 'Karthik',
                lastName: 'Varma',
                classGrade: 'Grade 9',
                section: 'A',
                gender: 'Male',
                previousSchool: 'Synced Convent School',
                hostelBlock: 'Cedar Wing',
                hostelRoomNo: 'C-101',
                fatherOccupation: 'Architect'
              }
            }
          ]
        })
      });

      const pushUpdate = await fetch(`${baseUrl}/api/v1/sync/push`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          operations: [
            {
              operationId: updateOpId,
              idempotencyKey: `idem-update-${suffix}`,
              entityType: 'student',
              recordId: syncStudentId,
              action: 'UPDATE',
              clientVersion: 1,
              clientTimestamp: new Date().toISOString(),
              payload: {
                previousSchool: 'Updated Synced Academy',
                tcNumber: 'TC-SYNC-55'
              }
            }
          ]
        })
      });

      const getSynced = await fetch(`${baseUrl}/api/v1/students/${syncStudentId}`, { headers: headersA });
      const getSyncedData: any = await getSynced.json().catch(() => ({}));
      const st = getSyncedData?.student || {};
      record(
        17,
        'Sync /push CREATE and UPDATE persist extended student fields end-to-end',
        pushCreate.status === 200 &&
          pushUpdate.status === 200 &&
          getSynced.status === 200 &&
          st.previousSchool === 'Updated Synced Academy' &&
          st.tcNumber === 'TC-SYNC-55' &&
          st.hostelBlock === 'Cedar Wing',
        `pushCreate=${pushCreate.status}, pushUpdate=${pushUpdate.status}, prev=${st.previousSchool}, tc=${st.tcNumber}`
      );
    }

    // -----------------------------------------------------------------------
    // 10. Multi-Tenant Cross-School Isolation & Unauthorized Role Checks
    // -----------------------------------------------------------------------
    {
      const crossGet = await fetch(`${baseUrl}/api/v1/students/${studentId}`, { headers: headersB });
      const crossPut = await fetch(`${baseUrl}/api/v1/students/${studentId}`, {
        method: 'PUT',
        headers: headersB,
        body: JSON.stringify({ firstName: 'Hijacked' })
      });
      const crossDel = await fetch(`${baseUrl}/api/v1/students/${studentId}`, {
        method: 'DELETE',
        headers: headersB
      });
      const crossScheme = await fetch(`${baseUrl}/api/v1/students/${studentId}/schemes`, {
        method: 'POST',
        headers: headersB,
        body: JSON.stringify({ schemeName: 'Cross Tenant Grant' })
      });
      const crossLifecycle = await fetch(`${baseUrl}/api/v1/students/${studentId}/lifecycle`, { headers: headersB });
      const parentPut = await fetch(`${baseUrl}/api/v1/students/${studentId}`, {
        method: 'PUT',
        headers: parentHeadersA,
        body: JSON.stringify({ status: 'Alumni' })
      });
      const teacherPut = await fetch(`${baseUrl}/api/v1/students/${studentId}`, {
        method: 'PUT',
        headers: teacherHeadersA,
        body: JSON.stringify({ status: 'Alumni' })
      });
      const teacherScheme = await fetch(`${baseUrl}/api/v1/students/${studentId}/schemes`, {
        method: 'POST',
        headers: teacherHeadersA,
        body: JSON.stringify({ schemeName: 'Unauthorized Teacher Grant' })
      });

      const blockedAll =
        (crossGet.status === 403 || crossGet.status === 404) &&
        (crossPut.status === 403 || crossPut.status === 404) &&
        (crossDel.status === 403 || crossDel.status === 404) &&
        (crossScheme.status === 403 || crossScheme.status === 404) &&
        (crossLifecycle.status === 403 || crossLifecycle.status === 404) &&
        parentPut.status === 403 &&
        teacherPut.status === 403 &&
        teacherScheme.status === 403;

      record(
        18,
        'Cross-tenant access & unauthorized role mutations blocked across student endpoints',
        blockedAll,
        `cross=[${crossGet.status},${crossPut.status},${crossDel.status},${crossScheme.status},${crossLifecycle.status}], parentPut=${parentPut.status}, teacher=[${teacherPut.status},${teacherScheme.status}]`
      );
    }
  } finally {
    // Clean up PostgreSQL test records if running against PostgreSQL
    if (db.engine === 'PostgreSQL') {
      try {
        for (const sid of createdStudentIds) {
          await db.query('DELETE FROM student_schemes WHERE student_id = $1', [sid]);
          await db.query('DELETE FROM student_issued_items WHERE student_id = $1', [sid]);
          await db.query('DELETE FROM students WHERE id = $1', [sid]);
        }
        for (const docId of createdDocIds) {
          await db.query('DELETE FROM documents WHERE id = $1', [docId]);
        }
        for (const opId of createdSyncOpIds) {
          await db.query('DELETE FROM sync_operations_log WHERE operation_id = $1', [opId]);
        }
        for (const uid of [adminAId, teacherAId, parentAId, adminBId]) {
          await db.query('DELETE FROM user_sessions WHERE user_id = $1', [uid]);
          await db.query('DELETE FROM users WHERE id = $1', [uid]);
        }
      } catch (cleanupErr: any) {
        console.warn('[Student E2E Test Cleanup Warning]:', cleanupErr?.message || cleanupErr);
      }
    }

    // Remove any local vault test files generated by document upload test
    const localVaultDir = process.env.LOCAL_VAULT_PATH || path.join(process.cwd(), 'data', 'document-vault');
    if (createdDocIds.length > 0 && fs.existsSync(localVaultDir)) {
      for (const file of fs.readdirSync(localVaultDir)) {
        if (createdDocIds.some((id) => file.startsWith(id))) {
          try {
            fs.unlinkSync(path.join(localVaultDir, file));
          } catch {}
        }
      }
    }

    // Restore original local-central-db.json snapshot so workspace state remains completely clean
    if (hadLocalDbFile && originalLocalDbRaw !== null) {
      fs.writeFileSync(localDbPath, originalLocalDbRaw, 'utf8');
    } else if (!hadLocalDbFile && fs.existsSync(localDbPath)) {
      try {
        fs.unlinkSync(localDbPath);
      } catch {}
    }

    server.close();
  }

  console.log('\n========================================================================');
  console.log('  TEQVERSE ERP — STUDENT MODULE E2E VERIFICATION SUITE');
  console.log('========================================================================');
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) passedCount++;
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] #${r.id} ${r.name} -> ${r.detail}`);
  }
  console.log('------------------------------------------------------------------------');
  console.log(`Total: ${results.length} | Passed: ${passedCount} | Failed: ${results.length - passedCount}`);
  console.log('========================================================================\n');

  if (passedCount !== results.length) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Student E2E test suite fatal error:', err);
  process.exit(1);
});
