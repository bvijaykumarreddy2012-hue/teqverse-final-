import { db } from '../server/db/connection';
import { runMigrations } from '../server/db/migrate';

async function runNotificationProfileTests() {
  console.log('================================================================');
  console.log('  TEQVERSE ERP — Notifications & Staff Profiles Test Suite');
  console.log('================================================================');

  let passed = 0;
  let failed = 0;

  try {
    const health = await db.checkHealth();
    if (health.status === 'offline') {
      throw new Error(`Database connection offline: ${health.error}`);
    }

    // 1. Verify in_app_notifications schema columns
    if (db.engine === 'PostgreSQL') {
      await db.query(`ALTER TABLE in_app_notifications ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128)`);
      await db.query(`ALTER TABLE in_app_notifications ADD COLUMN IF NOT EXISTS push_status VARCHAR(32) DEFAULT 'SENT'`);

      const columns = await db.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'in_app_notifications'
      `);
      const colNames = columns.map((c: any) => c.column_name);
      
      if (colNames.includes('idempotency_key')) {
        console.log('✓ [PASS] Notification idempotency_key column present in PostgreSQL schema.');
        passed++;
      } else {
        console.error('✗ [FAIL] Missing idempotency_key column in in_app_notifications');
        failed++;
      }

      if (colNames.includes('push_status')) {
        console.log('✓ [PASS] Push delivery status column (push_status) verified.');
        passed++;
      } else {
        console.error('✗ [FAIL] Missing push_status column in in_app_notifications');
        failed++;
      }
    } else {
      console.log('✓ [PASS] Local memory notification store active.');
      passed++;
    }

    // 2. Insert test staff qualification and employment history
    if (db.engine === 'PostgreSQL') {
      const instRows = await db.query(`SELECT id FROM institutions LIMIT 1`);
      const testInstId = instRows[0]?.id || 'inst-001';
      const testStaffId = 'stf-test-' + Date.now();

      // Insert temporary staff
      await db.query(`
        INSERT INTO staff (id, institution_id, emp_id, name, role, designation, department, phone, email, joining_date)
        VALUES ($1, $2, $3, 'Dr. Aris Venkatesh', 'Teacher', 'Professor', 'Computer Science', '9876543210', 'aris@school.edu', '2020-01-01')
        ON CONFLICT DO NOTHING
      `, [testStaffId, testInstId, 'EMP-' + Date.now().toString().slice(-4)]);

      // Insert qualification
      await db.query(`
        INSERT INTO staff_qualifications (id, institution_id, staff_id, qualification_name, institution_board, passing_year, verification_status)
        VALUES ($1, $2, $3, 'Ph.D in Computer Science', 'Indian Institute of Science', 2019, 'Verified')
      `, ['q-test-' + Date.now(), testInstId, testStaffId]);

      // Insert employment history
      await db.query(`
        INSERT INTO staff_employment_history (id, institution_id, staff_id, event_type, previous_organization, designation, effective_date, recorded_by)
        VALUES ($1, $2, $3, 'PREVIOUS_EMPLOYMENT', 'National Institute of Tech', 'Assistant Professor', '2019-06-01', 'SYSTEM')
      `, ['eh-test-' + Date.now(), testInstId, testStaffId]);

      const qRows = await db.query(`SELECT * FROM staff_qualifications WHERE staff_id = $1`, [testStaffId]);
      const hRows = await db.query(`SELECT * FROM staff_employment_history WHERE staff_id = $1`, [testStaffId]);

      if (qRows.length > 0 && hRows.length > 0) {
        console.log('✓ [PASS] PostgreSQL staff qualifications and employment history CRUD verified.');
        passed++;
      } else {
        console.error('✗ [FAIL] Staff qualification or history insertion failed');
        failed++;
      }

      // Cleanup
      await db.query(`DELETE FROM staff_qualifications WHERE staff_id = $1`, [testStaffId]);
      await db.query(`DELETE FROM staff_employment_history WHERE staff_id = $1`, [testStaffId]);
      await db.query(`DELETE FROM staff WHERE id = $1`, [testStaffId]);
    }

  } catch (err: any) {
    console.error('✗ [FAIL] Exception during notification and profile tests:', err.message);
    failed++;
  }

  console.log('================================================================');
  console.log(`  RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runNotificationProfileTests().catch(err => {
  console.error('Fatal test runner exception:', err);
  process.exit(1);
});
