/**
 * TEQVERSE ERP — Authoritative Neon PostgreSQL Persistence & Sync Integration Test
 * Validates real PostgreSQL CRUD for Classes, Exams, Exam Marks, Sync mutations,
 * idempotency retries, error propagation, and tenant isolation against Neon.
 */

import { db } from '../server/db/connection';
import crypto from 'crypto';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  durationMs: number;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<void>) {
  const start = Date.now();
  try {
    await fn();
    results.push({ name, passed: true, durationMs: Date.now() - start });
    console.log(`  ✓ [PASS] ${name} (${Date.now() - start}ms)`);
  } catch (err: any) {
    results.push({ name, passed: false, error: err.message, durationMs: Date.now() - start });
    console.error(`  ✗ [FAIL] ${name}: ${err.message}`);
  }
}

async function main() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — Neon PostgreSQL Authoritative Persistence Test Suite');
  console.log('========================================================================\n');

  const testInstId = `inst-test-${Date.now()}`;
  const testStudentId = `stu-test-${Date.now()}`;
  const testExamId = `exam-test-${Date.now()}`;
  const testClassId = `cls-test-${Date.now()}`;
  const testStaffId = `stf-test-${Date.now()}`;

  try {
    // 1. Database Health & Engine Verification
    await runTest('Neon PostgreSQL Engine & Connectivity', async () => {
      if (db.engine !== 'PostgreSQL') {
        throw new Error(`Expected engine to be 'PostgreSQL', got '${db.engine}'`);
      }
      const health = await db.checkHealth();
      if (health.status !== 'healthy') {
        throw new Error(`Neon health status degraded or offline: ${JSON.stringify(health)}`);
      }
      console.log(`    Neon Latency: ${health.latencyMs}ms, Connections: ${health.connectionCount}`);
    });

    // Setup Test Institution
    await runTest('Setup Test Institution in Neon', async () => {
      await db.query(`
        INSERT INTO institutions (
          id, code, name, affiliation_no, board, academic_year, email, phone,
          address, city, state, country, logo_url, primary_color, settings, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
      `, [
        testInstId, `CODE-${Date.now()}`, 'Test Persistence Academy', 'CBSE-TEST', 'CBSE', '2026-2027',
        'test@teqverse.in', '+91 99999 00000', 'Test Campus', 'Bengaluru', 'Karnataka', 'India',
        '/logo.png', '#0ea5e9', '{}'
      ]);
      const res = await db.query('SELECT id, name FROM institutions WHERE id = $1', [testInstId]);
      if (res.length === 0) throw new Error('Failed to find test institution in Neon PostgreSQL');
    });

    // 2. Classes PostgreSQL CRUD
    await runTest('Classes — Real Neon INSERT and Verification', async () => {
      await db.query(`
        INSERT INTO classes (id, institution_id, name, grade_level, room_number, sections, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      `, [testClassId, testInstId, 'Grade 10 - Alpha', 10, 'Room 101', JSON.stringify(['A', 'B'])]);

      const rows = await db.query('SELECT * FROM classes WHERE id = $1 AND institution_id = $2', [testClassId, testInstId]);
      if (rows.length !== 1) throw new Error(`Expected 1 class row in Neon, found ${rows.length}`);
      if (rows[0].name !== 'Grade 10 - Alpha') throw new Error(`Class name mismatch: ${rows[0].name}`);
    });

    await runTest('Classes — Unique Constraint Enforcement (uk_class_name_institution)', async () => {
      let threw = false;
      try {
        await db.query(`
          INSERT INTO classes (id, institution_id, name, grade_level, room_number, sections, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
        `, [`cls-duplicate-${Date.now()}`, testInstId, 'Grade 10 - Alpha', 10, 'Room 102', JSON.stringify(['C'])]);
      } catch (err: any) {
        threw = true;
        if (!err.message.includes('unique') && !err.message.includes('duplicate key') && err.code !== '23505') {
          throw new Error(`Expected unique violation error, got: ${err.message}`);
        }
      }
      if (!threw) throw new Error('Expected duplicate class name insertion to fail unique constraint');
    });

    await runTest('Classes — UPDATE in Neon', async () => {
      await db.query(`
        UPDATE classes SET room_number = $1, updated_at = NOW() WHERE id = $2 AND institution_id = $3
      `, ['Room 105-Updated', testClassId, testInstId]);
      const rows = await db.query('SELECT room_number FROM classes WHERE id = $1', [testClassId]);
      if (rows[0].room_number !== 'Room 105-Updated') throw new Error(`Class update failed: ${rows[0].room_number}`);
    });

    // 3. Students CRUD & Tenant Isolation
    await runTest('Students — INSERT and Multi-Tenant Query', async () => {
      await db.query(`
        INSERT INTO students (
          id, institution_id, admission_no, roll_no, first_name, last_name,
          class_grade, section, gender, dob, parent_phone, fee_balance, version, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1, NOW(), NOW())
      `, [
        testStudentId, testInstId, `ADM-${Date.now()}`, '01', 'Arjun', 'Reddy',
        '10', 'A', 'Male', '2010-06-15', '+91 98765 43210', 25000.00
      ]);

      const rows = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2', [testStudentId, testInstId]);
      if (rows.length !== 1) throw new Error('Student not persisted to Neon');

      // Verify tenant isolation: querying with different institution returns empty
      const wrongInstRows = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2', [testStudentId, 'inst-other-tenant']);
      if (wrongInstRows.length !== 0) throw new Error('Tenant isolation breach: student returned for wrong institution');
    });

    // 4. Exams & Exam Marks CRUD
    await runTest('Exams — Real Neon INSERT and Verification', async () => {
      await db.query(`
        INSERT INTO exams (id, institution_id, name, academic_year, start_date, end_date, status, applicable_classes, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
      `, [
        testExamId, testInstId, 'Annual Board Exam 2026', '2026-2027',
        '2026-03-01', '2026-03-20', 'Upcoming', JSON.stringify(['Grade 10'])
      ]);

      const rows = await db.query('SELECT * FROM exams WHERE id = $1 AND institution_id = $2', [testExamId, testInstId]);
      if (rows.length !== 1) throw new Error('Exam not persisted to Neon');
    });

    await runTest('Exam Marks — Foreign Key Integrity & INSERT', async () => {
      const markId = `mark-test-${Date.now()}`;
      await db.query(`
        INSERT INTO exam_marks (
          id, institution_id, exam_id, student_id, subject_id,
          marks_obtained, max_marks, grade, teacher_remarks, approved_by, version, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, NOW(), NOW())
      `, [
        markId, testInstId, testExamId, testStudentId, 'PHYSICS-101',
        92.50, 100.00, 'A+', 'Exceptional understanding', 'Teacher Sharma'
      ]);

      const rows = await db.query('SELECT * FROM exam_marks WHERE id = $1 AND institution_id = $2', [markId, testInstId]);
      if (rows.length !== 1) throw new Error('Exam mark not persisted to Neon');
      if (Number(rows[0].marks_obtained) !== 92.5) throw new Error(`Marks obtained mismatch: ${rows[0].marks_obtained}`);
    });

    await runTest('Exam Marks — Foreign Key Violation on Non-Existent Student', async () => {
      let threw = false;
      try {
        await db.query(`
          INSERT INTO exam_marks (
            id, institution_id, exam_id, student_id, subject_id,
            marks_obtained, max_marks, grade, teacher_remarks, approved_by, version, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, NOW(), NOW())
        `, [
          `mark-orphan-${Date.now()}`, testInstId, testExamId, 'stu-non-existent-id', 'PHYSICS-101',
          80, 100, 'A', 'Remark', 'Teacher'
        ]);
      } catch (err: any) {
        threw = true;
        if (err.code !== '23503' && !err.message.includes('foreign key')) {
          throw new Error(`Expected foreign key error code 23503, got: ${err.message}`);
        }
      }
      if (!threw) throw new Error('Expected invalid student foreign key to be rejected by Neon');
    });

    // 5. Transaction Safety & Atomic Balance Updates (Fee Payment)
    await runTest('Fees & Transactions — Atomic Payment & Balance Decrement', async () => {
      const paymentId = `pay-test-${Date.now()}`;
      const receiptNo = `REC-TEST-${Date.now()}`;
      const amountPaid = 5000.00;

      await db.withTransaction(async (client: any) => {
        await client.query(`
          INSERT INTO fee_payments (
            id, institution_id, receipt_no, student_id, student_name, admission_no,
            class_grade, amount_paid, payment_mode, payment_date, transaction_ref,
            fee_heads_breakdown, collected_by, is_cancelled, version, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
        `, [
          paymentId, testInstId, receiptNo, testStudentId, 'Arjun Reddy', 'ADM-TEST',
          '10', amountPaid, 'UPI', new Date().toISOString().split('T')[0], 'TXN-999',
          '[]', 'Cashier Vijay', false, 1
        ]);

        await client.query(`
          UPDATE students SET fee_balance = GREATEST(0, fee_balance - $1), updated_at = NOW()
          WHERE id = $2 AND institution_id = $3
        `, [amountPaid, testStudentId, testInstId]);
      });

      const studentRes = await db.query('SELECT fee_balance FROM students WHERE id = $1', [testStudentId]);
      if (Number(studentRes[0].fee_balance) !== 20000.00) {
        throw new Error(`Expected updated fee balance 20000, got ${studentRes[0].fee_balance}`);
      }
    });

    // 6. Offline Sync Mutations — Staff, Class, Exam Marks, Idempotency
    await runTest('Offline Sync — Staff Mutation Branch & Idempotency', async () => {
      const opId = `op-sync-staff-${Date.now()}`;
      const idempKey = `idemp-sync-staff-${Date.now()}`;

      // Simulate sync mutation execution
      await db.query(`
        INSERT INTO staff (
          id, institution_id, emp_id, name, role, designation, department,
          phone, email, qualification, joining_date, salary_basic, status,
          version, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 1, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
      `, [
        testStaffId, testInstId, `EMP-${Date.now().toString().slice(-6)}`, 'Prof. Meera Sen', 'Teacher',
        'Senior Mathematics Lecturer', 'Mathematics', '+91 98888 77777', 'meera@teqverse.in',
        'M.Sc., B.Ed.', '2023-06-01', 55000.00, 'Active'
      ]);

      await db.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'staff', $4, 'CREATE', 'usr-admin', NOW(), NOW(), 1, 1, 'COMMITTED', '{}')
      `, [opId, testInstId, idempKey, testStaffId]);

      // Verify idempotency lookup
      const check = await db.query(
        'SELECT server_version FROM sync_operations_log WHERE idempotency_key = $1',
        [idempKey]
      );
      if (check.length !== 1) throw new Error('Sync operation not logged to sync_operations_log in Neon');

      // Verify retry does not duplicate
      const duplicateRes = await db.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'staff', $4, 'CREATE', 'usr-admin', NOW(), NOW(), 1, 1, 'COMMITTED', '{}')
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING operation_id
      `, [`op-retry-${Date.now()}`, testInstId, idempKey, testStaffId]);

      if (duplicateRes.length !== 0) throw new Error('Duplicate idempotency key was not suppressed by Neon');
    });

    // 7. Sync Conflicts Quarantine & Adjudication
    await runTest('Sync Conflicts — Quarantine & Resolution Status', async () => {
      const conflictId = `conflict-test-${Date.now()}`;
      const conflictOpId = `op-conf-${Date.now()}`;

      // Insert stub operation
      await db.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'student', $4, 'UPDATE', 'usr-admin', NOW(), NOW(), 1, 1, 'CONFLICT', '{}')
      `, [conflictOpId, testInstId, `idemp-conflict-${Date.now()}`, testStudentId]);

      // Insert quarantined conflict
      await db.query(`
        INSERT INTO sync_conflicts (
          id, institution_id, operation_id, entity_type, record_id,
          local_version, server_version, conflict_reason, resolution_status, created_at
        ) VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'PENDING', NOW())
      `, [
        conflictId, testInstId, conflictOpId, testStudentId,
        JSON.stringify({ first_name: 'Arjun Updated Locally' }),
        JSON.stringify({ first_name: 'Arjun Cloud Server' }),
        'Version Mismatch: Server record is version 2, client expected version 1.'
      ]);

      // Adjudicate resolution
      await db.query(`
        UPDATE sync_conflicts
        SET resolution_status = 'RESOLVED_SERVER', resolved_by = 'usr-admin', resolved_at = NOW()
        WHERE id = $1 AND institution_id = $2
      `, [conflictId, testInstId]);

      const resolved = await db.query('SELECT resolution_status FROM sync_conflicts WHERE id = $1', [conflictId]);
      if (resolved[0].resolution_status !== 'RESOLVED_SERVER') {
        throw new Error(`Conflict resolution status mismatch: ${resolved[0].resolution_status}`);
      }
    });

  } finally {
    // Teardown test institution and cascading records
    console.log('\n--- Cleaning up synthetic test artifacts from Neon ---');
    try {
      await db.query('DELETE FROM institutions WHERE id = $1', [testInstId]);
      console.log('  ✓ Cleaned up test institution and cascaded records.');
    } catch (cleanErr: any) {
      console.warn('  ! Cleanup warning:', cleanErr.message);
    }
  }

  console.log('\n========================================================================');
  console.log('  TEST EXECUTION SUMMARY');
  console.log('========================================================================');
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) passedCount++;
    console.log(`  ${r.passed ? '✓' : '✗'} ${r.name.padEnd(60)}: ${r.passed ? 'PASSED' : 'FAILED'} (${r.durationMs}ms)`);
    if (r.error) console.log(`      Error: ${r.error}`);
  }
  console.log(`\n  Total: ${results.length} | Passed: ${passedCount} | Failed: ${results.length - passedCount}`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch(err => {
  console.error('[Fatal Test Suite Error]:', err);
  process.exit(1);
});
