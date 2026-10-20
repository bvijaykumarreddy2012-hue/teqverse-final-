/**
 * TEQVERSE ERP — Authoritative Neon PostgreSQL Persistence Test Suite
 * Tests real PostgreSQL CRUD persistence, transaction integrity, idempotency,
 * foreign-key enforcement, tenant isolation, and error handling.
 */

import { db } from '../server/db/connection';
import crypto from 'crypto';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  latencyMs: number;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<void>) {
  const start = Date.now();
  process.stdout.write(`  ▶ ${name}... `);
  try {
    await fn();
    const latencyMs = Date.now() - start;
    results.push({ name, passed: true, latencyMs });
    console.log(`\x1b[32mPASSED\x1b[0m (${latencyMs}ms)`);
  } catch (err: any) {
    const latencyMs = Date.now() - start;
    results.push({ name, passed: false, error: err.message, latencyMs });
    console.log(`\x1b[31mFAILED\x1b[0m (${latencyMs}ms) -> ${err.message}`);
  }
}

async function runPersistenceSuite() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — Authoritative Neon PostgreSQL Persistence Test Suite');
  console.log('========================================================================\n');

  const testTenantA = `inst-test-${crypto.randomUUID().slice(0, 8)}`;
  const testTenantB = `inst-test-${crypto.randomUUID().slice(0, 8)}`;

  try {
    // 1. Engine & Health Verification
    await runTest('1. Real Neon PostgreSQL Connectivity & Engine Verification', async () => {
      if (db.engine !== 'PostgreSQL') {
        throw new Error(`Expected db.engine to be 'PostgreSQL', got '${db.engine}'`);
      }
      const health = await db.checkHealth();
      if (health.status !== 'healthy') {
        throw new Error(`Health status is ${health.status}: ${health.error}`);
      }
      const versionRes = await db.query('SELECT version()');
      if (!versionRes || versionRes.length === 0 || !versionRes[0].version.includes('PostgreSQL')) {
        throw new Error('Database version query did not return PostgreSQL header');
      }
    });

    // 2. Setup Test Tenants
    await runTest('2. Seed Isolated Test Tenants in PostgreSQL', async () => {
      await db.query(`
        INSERT INTO institutions (id, code, name, affiliation_no, board, academic_year, country)
        VALUES
          ($1, $2, 'Test Academy Alpha', 'AFF-TEST-001', 'CBSE', '2025-2026', 'India'),
          ($3, $4, 'Test Academy Beta', 'AFF-TEST-002', 'CBSE', '2025-2026', 'India')
        ON CONFLICT (id) DO NOTHING
      `, [
        testTenantA, `CODE-${testTenantA.slice(-6)}`,
        testTenantB, `CODE-${testTenantB.slice(-6)}`
      ]);

      const check = await db.query('SELECT id FROM institutions WHERE id IN ($1, $2)', [testTenantA, testTenantB]);
      if (check.length !== 2) throw new Error(`Expected 2 institutions, found ${check.length}`);
    });

    // 3. Classes CRUD & Tenant Isolation
    const testClassId = `cls-${crypto.randomUUID()}`;
    await runTest('3. Classes Real PostgreSQL CRUD & Tenant Isolation', async () => {
      // Create
      await db.query(`
        INSERT INTO classes (id, institution_id, name, grade_level, room_number, sections)
        VALUES ($1, $2, 'Grade 11 Test', 11, 'Room 101', '["A", "B"]'::jsonb)
      `, [testClassId, testTenantA]);

      // Read & Verify Persistence
      const rows = await db.query('SELECT * FROM classes WHERE id = $1 AND institution_id = $2', [testClassId, testTenantA]);
      if (rows.length !== 1 || rows[0].name !== 'Grade 11 Test') {
        throw new Error('Class was not persisted accurately in PostgreSQL');
      }

      // Verify Tenant Isolation: Tenant B must not see Tenant A's class
      const tenantBRows = await db.query('SELECT * FROM classes WHERE id = $1 AND institution_id = $2', [testClassId, testTenantB]);
      if (tenantBRows.length !== 0) {
        throw new Error('Tenant isolation breach: Tenant B queried Tenant A class');
      }

      // Update
      await db.query('UPDATE classes SET room_number = $1, updated_at = NOW() WHERE id = $2', ['Room 102-Updated', testClassId]);
      const updated = await db.query('SELECT room_number FROM classes WHERE id = $1', [testClassId]);
      if (updated[0].room_number !== 'Room 102-Updated') {
        throw new Error('Class update did not persist in PostgreSQL');
      }
    });

    // 4. Exams & Exam Marks Referential Integrity
    const testExamId = `exam-${crypto.randomUUID()}`;
    const testStudentId = `stu-${crypto.randomUUID()}`;
    const testMarkId = `emk-${crypto.randomUUID()}`;

    await runTest('4. Exams & Exam Marks Persistence with Referential Integrity', async () => {
      // Insert Student first for FK
      await db.query(`
        INSERT INTO students (
          id, institution_id, admission_no, roll_no, first_name, last_name,
          class_grade, section, gender, dob, parent_phone, fee_balance
        ) VALUES ($1, $2, $3, '01', 'Rohit', 'Sharma', '11', 'A', 'Male', '2010-04-30', '+91 99999 11111', 5000.00)
      `, [testStudentId, testTenantA, `ADM-${testStudentId.slice(-6)}`]);

      // Insert Exam
      await db.query(`
        INSERT INTO exams (id, institution_id, name, academic_year, start_date, end_date, status, applicable_classes)
        VALUES ($1, $2, 'Term 1 Finals', '2025-2026', '2026-10-01', '2026-10-15', 'Active', '["11"]'::jsonb)
      `, [testExamId, testTenantA]);

      // Insert Exam Mark
      await db.query(`
        INSERT INTO exam_marks (
          id, institution_id, exam_id, student_id, subject_id, marks_obtained, max_marks, grade, approved_by
        ) VALUES ($1, $2, $3, $4, 'Physics', 92.50, 100.00, 'A+', 'Principal Test')
      `, [testMarkId, testTenantA, testExamId, testStudentId]);

      // Verify Persistence
      const marks = await db.query('SELECT * FROM exam_marks WHERE id = $1 AND institution_id = $2', [testMarkId, testTenantA]);
      if (marks.length !== 1 || Number(marks[0].marks_obtained) !== 92.5) {
        throw new Error('Exam mark was not stored or read accurately from PostgreSQL');
      }
    });

    // 5. Foreign Key Constraint Enforcement
    await runTest('5. Foreign Key Violation Rejection (Negative Test)', async () => {
      const fakeExamId = `exam-non-existent-${crypto.randomUUID()}`;
      let caught = false;
      try {
        await db.query(`
          INSERT INTO exam_marks (
            id, institution_id, exam_id, student_id, subject_id, marks_obtained, max_marks, grade
          ) VALUES ($1, $2, $3, $4, 'Physics', 85.00, 100.00, 'A')
        `, [`emk-fake-${crypto.randomUUID()}`, testTenantA, fakeExamId, testStudentId]);
      } catch (err: any) {
        caught = true;
        if (!err.message.includes('violates foreign key constraint') && !err.message.includes('foreign key')) {
          throw new Error(`Expected foreign key constraint error, got: ${err.message}`);
        }
      }
      if (!caught) {
        throw new Error('Database failed to enforce foreign key constraint for invalid exam_id');
      }
    });

    // 6. Transaction Atomicity & Rollback Integrity
    await runTest('6. Transaction Atomicity & Rollback on Error', async () => {
      const canidateStudentId = `stu-rollback-${crypto.randomUUID()}`;
      let rolledBack = false;

      try {
        await db.query('BEGIN');
        await db.query(`
          INSERT INTO students (
            id, institution_id, admission_no, roll_no, first_name, last_name,
            class_grade, section, gender, dob, parent_phone, fee_balance
          ) VALUES ($1, $2, $3, '99', 'Ghost', 'Record', '11', 'A', 'Male', '2010-01-01', '+91 00000 00000', 0)
        `, [canidateStudentId, testTenantA, `ADM-RB-${canidateStudentId.slice(-6)}`]);

        // Deliberate duplicate primary key failure
        await db.query(`
          INSERT INTO students (id, institution_id, admission_no, roll_no, first_name, last_name, class_grade, section, gender, dob, parent_phone)
          VALUES ($1, $2, 'ADM-FAIL', '99', 'Ghost2', 'Record2', '11', 'A', 'Male', '2010-01-01', '+91 00000 00000')
        `, [canidateStudentId, testTenantA]); // Duplicate ID

        await db.query('COMMIT');
      } catch (e) {
        await db.query('ROLLBACK');
        rolledBack = true;
      }

      if (!rolledBack) {
        throw new Error('Transaction was expected to fail and trigger ROLLBACK');
      }

      // Verify that candidate student was NOT committed
      const check = await db.query('SELECT id FROM students WHERE id = $1', [canidateStudentId]);
      if (check.length > 0) {
        throw new Error('Transaction rollback failed: uncommitted student found in database');
      }
    });

    // 7. Idempotent Offline Sync Operations & Replay Safety
    await runTest('7. Offline Sync Push Idempotency & Operation Deduplication', async () => {
      const opId = `op-sync-test-${crypto.randomUUID()}`;
      const idempKey = `idemp-${opId}`;
      const staffId = `stf-sync-${crypto.randomUUID()}`;

      // First Push: Insert staff record and record in sync_operations_log
      await db.query(`
        INSERT INTO staff (
          id, institution_id, emp_id, name, role, designation, department,
          phone, email, joining_date, salary_basic, status
        ) VALUES ($1, $2, $3, 'Priya Nair', 'Teacher', 'PGT Physics', 'Science', '+91 98888 22222', 'priya@test.in', '2021-06-01', 45000, 'Active')
      `, [staffId, testTenantA, `EMP-${staffId.slice(-6)}`]);

      await db.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'staff', $4, 'CREATE', 'test-actor', NOW(), NOW(), 1, 1, 'COMMITTED', '{}'::jsonb)
      `, [opId, testTenantA, idempKey, staffId]);

      // Replay / Duplicate Push Check: Query by idempotencyKey
      const existing = await db.query(
        'SELECT server_version, status FROM sync_operations_log WHERE idempotency_key = $1',
        [idempKey]
      );

      if (existing.length !== 1 || existing[0].status !== 'COMMITTED') {
        throw new Error('Idempotency log entry was not found or has incorrect status');
      }

      // Verify that ON CONFLICT DO NOTHING does not duplicate or throw
      await db.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'staff', $4, 'CREATE', 'test-actor', NOW(), NOW(), 1, 1, 'COMMITTED', '{}'::jsonb)
        ON CONFLICT (idempotency_key) DO NOTHING
      `, [`op-duplicate-${crypto.randomUUID()}`, testTenantA, idempKey, staffId]);

      const countAfter = await db.query('SELECT count(*) as cnt FROM sync_operations_log WHERE idempotency_key = $1', [idempKey]);
      if (parseInt(countAfter[0].cnt, 10) !== 1) {
        throw new Error('Idempotency conflict check failed: duplicate operation was recorded');
      }
    });

    // 8. Financial Immutability & Balance Adjustment
    await runTest('8. Financial Fee Collection & Student Balance Integrity', async () => {
      const paymentId = `pay-${crypto.randomUUID()}`;
      const receiptNo = `REC-TEST-${Date.now()}`;
      const amount = 2500.00;

      // Get initial student fee balance
      const initialStudent = await db.query('SELECT fee_balance FROM students WHERE id = $1', [testStudentId]);
      const initialBalance = Number(initialStudent[0].fee_balance);

      // Collect Fee Payment
      await db.query(`
        INSERT INTO fee_payments (
          id, institution_id, receipt_no, student_id, student_name, admission_no,
          class_grade, amount_paid, payment_mode, payment_date, transaction_ref, collected_by
        ) VALUES ($1, $2, $3, $4, 'Rohit Sharma', 'ADM-001', '11', $5, 'UPI', CURRENT_DATE, 'UPI-REF-123', 'Accountant Test')
      `, [paymentId, testTenantA, receiptNo, testStudentId, amount]);

      // Decrement Balance
      await db.query(`
        UPDATE students SET fee_balance = GREATEST(0, fee_balance - $1), updated_at = NOW()
        WHERE id = $2 AND institution_id = $3
      `, [amount, testStudentId, testTenantA]);

      // Verify Payment record exists
      const paymentCheck = await db.query('SELECT * FROM fee_payments WHERE id = $1', [paymentId]);
      if (paymentCheck.length !== 1 || Number(paymentCheck[0].amount_paid) !== amount) {
        throw new Error('Fee payment was not recorded accurately in PostgreSQL');
      }

      // Verify updated balance
      const updatedStudent = await db.query('SELECT fee_balance FROM students WHERE id = $1', [testStudentId]);
      const expectedBalance = Math.max(0, initialBalance - amount);
      if (Number(updatedStudent[0].fee_balance) !== expectedBalance) {
        throw new Error(`Student fee balance mismatch: expected ${expectedBalance}, got ${updatedStudent[0].fee_balance}`);
      }
    });

    // 9. Sync Conflict Quarantine Persistence
    await runTest('9. Sync Conflict Quarantine in PostgreSQL', async () => {
      const conflictOpId = `op-conflict-${crypto.randomUUID()}`;
      await db.query(`
        INSERT INTO sync_operations_log (
          operation_id, institution_id, idempotency_key, entity_type, record_id, action,
          actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
        ) VALUES ($1, $2, $3, 'student', $4, 'UPDATE', 'test-actor', NOW(), NOW(), 1, 1, 'CONFLICT', '{}'::jsonb)
      `, [conflictOpId, testTenantA, `idemp-${conflictOpId}`, testStudentId]);

      const conflictId = `conflict-${crypto.randomUUID()}`;
      await db.query(`
        INSERT INTO sync_conflicts (
          id, institution_id, operation_id, entity_type, record_id,
          local_version, server_version, conflict_reason, resolution_status, created_at
        ) VALUES ($1, $2, $3, 'student', $4, '{"fee_balance": 100}'::jsonb, '{"fee_balance": 200}'::jsonb, $5, 'PENDING', NOW())
      `, [conflictId, testTenantA, conflictOpId, testStudentId, 'Optimistic lock version mismatch']);

      const conflicts = await db.query('SELECT * FROM sync_conflicts WHERE id = $1', [conflictId]);
      if (conflicts.length !== 1 || conflicts[0].resolution_status !== 'PENDING') {
        throw new Error('Sync conflict record was not persisted to PostgreSQL');
      }
    });

  } finally {
    // Teardown Test Data
    console.log('\n  Cleaning up test fixtures from PostgreSQL...');
    try {
      await db.query('DELETE FROM institutions WHERE id IN ($1, $2)', [testTenantA, testTenantB]);
      console.log('  ✓ Cleaned up test fixtures successfully.\n');
    } catch (cleanErr: any) {
      console.warn('  ⚠️ Teardown cleanup warning:', cleanErr.message);
    }
  }

  // Final Summary
  const passedCount = results.filter(r => r.passed).length;
  const failedCount = results.filter(r => !r.passed).length;

  console.log('========================================================================');
  console.log(`  TEST RESULTS: ${passedCount} PASSED, ${failedCount} FAILED (TOTAL: ${results.length})`);
  console.log('========================================================================');

  if (failedCount > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runPersistenceSuite().catch(e => {
  console.error('[Persistence Suite Fatal Error]:', e);
  process.exit(1);
});
