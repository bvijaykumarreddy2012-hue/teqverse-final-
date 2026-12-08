import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { db } from '../server/db/connection';
import { runMigrations } from '../server/db/migrate';
import { ensureLicenseSchema, ensurePlatformDataProtectionSchema as _unused, hashActivationKey, activateInstitutionLicense, getOrCreateInstitutionTrial } from '../server/services/licenseAuthority';
import { ensurePlatformDataProtectionSchema } from '../server/services/platformDataProtection';

async function main() {
  if (db.engine !== 'PostgreSQL') {
    throw new Error('Platform data-protection E2E requires DATABASE_URL pointing to disposable PostgreSQL.');
  }
  if (process.env.CI !== 'true' && process.env.TEQVERSE_ALLOW_DISPOSABLE_DB_E2E !== 'true') {
    throw new Error('Refusing to run destructive-fixture E2E outside CI unless TEQVERSE_ALLOW_DISPOSABLE_DB_E2E=true.');
  }

  await runMigrations(true);
  await ensureLicenseSchema();
  await ensurePlatformDataProtectionSchema();

  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const institutionId = `e2e-protect-${suffix}`;
  const licenseKeyId = `e2e-key-${suffix}`;
  const activationKey = `TEQVERSE-E2E-${suffix}-ACTIVATE`;
  const studentId = `e2e-student-${suffix}`;
  const staffId = `e2e-staff-${suffix}`;
  const userId = `e2e-user-${suffix}`;
  const documentId = `e2e-doc-${suffix}`;
  const payload = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x00, 0xff, 0x10]);

  await db.withTransaction(async client => {
    await client.query(
      'INSERT INTO institutions (id, code, name) VALUES ($1, $1, $2)',
      [institutionId, `Disposable E2E ${suffix}`]
    );
    await client.query(
      `INSERT INTO users (id, institution_id, username, full_name, role, password_hash)
       VALUES ($1, $2, $3, $4, 'School Admin', 'e2e-not-a-real-password-hash')`,
      [userId, institutionId, `e2e.${suffix}`, 'Disposable E2E Admin']
    );
    await client.query(
      `INSERT INTO students (id, institution_id, admission_no, first_name, last_name, class_grade, gender)
       VALUES ($1, $2, $3, 'E2E', 'Student', '1', 'Other')`,
      [studentId, institutionId, `ADM-${suffix}`]
    );
    await client.query(
      `INSERT INTO staff (id, institution_id, emp_id, name, role, designation, department, phone, email, joining_date)
       VALUES ($1, $2, $3, 'E2E Staff', 'Teacher', 'Teacher', 'Academics', '9000000000', $4, CURRENT_DATE)`,
      [staffId, institutionId, `EMP-${suffix}`, `e2e-${suffix}@example.invalid`]
    );
    await client.query(
      `INSERT INTO documents
       (id, institution_id, owner_type, owner_id, category, title, original_filename, mime_type, extension,
        size_bytes, sha256_checksum, object_key, uploaded_by, uploaded_by_name, uploaded_by_role)
       VALUES ($1, $2, 'STUDENT', $3, 'E2E', 'E2E binary document', 'e2e.pdf', 'application/pdf', '.pdf',
        $4, $5, $6, $7, 'Disposable E2E Admin', 'School Admin')`,
      [documentId, institutionId, studentId, payload.length, crypto.createHash('sha256').update(payload).digest('hex'),
        `e2e/${suffix}/document.pdf`, userId]
    );
    await client.query(
      `INSERT INTO teqverse_global_license_keys (id, plan, key_hash, duration_days, status, created_by)
       VALUES ($1, 'PRO', $2, 365, 'ACTIVE', 'e2e-test')`,
      [licenseKeyId, hashActivationKey(activationKey)]
    );
    await client.query(
      `UPDATE teqverse_institution_licenses
          SET status = 'EXPIRED', expires_at = NOW() - INTERVAL '1 day', is_evaluation = TRUE
        WHERE institution_id = $1`,
      [institutionId]
    );
  });

  const before = await db.query(
    `SELECT
       (SELECT COUNT(*)::int FROM institutions WHERE id = $1) AS institutions,
       (SELECT COUNT(*)::int FROM users WHERE institution_id = $1) AS users,
       (SELECT COUNT(*)::int FROM students WHERE institution_id = $1) AS students,
       (SELECT COUNT(*)::int FROM staff WHERE institution_id = $1) AS staff,
       (SELECT COUNT(*)::int FROM documents WHERE institution_id = $1) AS documents`,
    [institutionId]
  );
  assert.deepEqual(before[0], { institutions: 1, users: 1, students: 1, staff: 1, documents: 1 });

  const expired = await getOrCreateInstitutionTrial(institutionId);
  assert.equal(expired.status, 'EXPIRED', 'Expired demo must remain present and marked expired');

  const activated = await activateInstitutionLicense(institutionId, activationKey);
  assert.equal(activated.institution_id, institutionId, 'Paid activation must retain the same institution identity');
  assert.equal(activated.status, 'ACTIVE');
  assert.equal(activated.plan, 'PRO');
  assert.equal(activated.is_evaluation, false);

  const after = await db.query(
    `SELECT
       (SELECT COUNT(*)::int FROM institutions WHERE id = $1) AS institutions,
       (SELECT COUNT(*)::int FROM users WHERE institution_id = $1) AS users,
       (SELECT COUNT(*)::int FROM students WHERE institution_id = $1) AS students,
       (SELECT COUNT(*)::int FROM staff WHERE institution_id = $1) AS staff,
       (SELECT COUNT(*)::int FROM documents WHERE institution_id = $1) AS documents`,
    [institutionId]
  );
  assert.deepEqual(after[0], before[0], 'Paid conversion must not remove or duplicate tenant records');

  const doc = await db.query(
    'SELECT sha256_checksum, size_bytes, object_key FROM documents WHERE id = $1 AND institution_id = $2',
    [documentId, institutionId]
  );
  assert.equal(doc[0]?.sha256_checksum, crypto.createHash('sha256').update(payload).digest('hex'));
  assert.equal(Number(doc[0]?.size_bytes), payload.length);
  assert.equal(doc[0]?.object_key, `e2e/${suffix}/document.pdf`);

  const journal = await db.query(
    `SELECT COUNT(*)::int AS count FROM teqverse_data_change_events
      WHERE institution_id = $1 AND table_name IN ('institutions','users','students','staff','documents','teqverse_institution_licenses')`,
    [institutionId]
  );
  assert.ok(Number(journal[0]?.count) >= 5, 'Transactional journal must capture institution and tenant record writes');

  await assert.rejects(
    db.query('DELETE FROM institutions WHERE id = $1', [institutionId]),
    /Institution hard deletion is disabled|hard deletion/i,
    'Institution DELETE must be blocked'
  );
  await assert.rejects(
    db.query('TRUNCATE TABLE institutions'),
    /TRUNCATE is disabled|truncate/i,
    'Institution TRUNCATE must be blocked'
  );

  console.log('PASS: PostgreSQL demo-expiry → paid activation retained institution, users, students, staff, and document metadata.');
  console.log('PASS: transactional change journal recorded tenant/platform mutations.');
  console.log('PASS: institution DELETE and TRUNCATE were rejected.');
  console.log('NOTE: disposable E2E fixture rows intentionally remain until the CI PostgreSQL service is destroyed.');
}

main().catch(error => {
  console.error('FAIL: PostgreSQL platform data-protection E2E', error);
  process.exitCode = 1;
});
