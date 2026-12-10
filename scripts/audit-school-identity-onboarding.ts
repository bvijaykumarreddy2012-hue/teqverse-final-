#!/usr/bin/env tsx
/**
 * TEQVERSE ERP — Read-Only Existing School & Account Onboarding Audit Tool
 *
 * Strictly READ-ONLY:
 *  - Uses `BEGIN TRANSACTION READ ONLY` when querying PostgreSQL.
 *  - Never modifies users, passwords, hashes, salts, usernames, IDs, or institution rows.
 *  - Never prints plaintext passwords, password hashes, salts, full Aadhaar numbers, or HMAC secrets.
 *
 * Usage:
 *   npm run audit:identity-onboarding               # Audits live PostgreSQL (requires DATABASE_URL)
 *   npm run audit:identity-onboarding -- --local    # Audits local fallback snapshot (dev/testing only)
 */

import dotenv from 'dotenv';
import pg from 'pg';
import { db } from '../server/db/connection';
import { buildSchoolOnboardingAuditReport } from '../server/services/identityProvisioningService';

dotenv.config();

const useLocal = process.argv.includes('--local');

async function runReadOnlyPostgresAudit(): Promise<void> {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    console.error(
      'ERROR: DATABASE_URL is not set. Refusing to connect to an unknown database.\n' +
        'Set DATABASE_URL to audit PostgreSQL (read-only), or pass --local for local snapshot diagnostics.'
    );
    process.exit(1);
  }

  const parsed = new URL(databaseUrl);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false }
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN TRANSACTION READ ONLY');

    const [instRes, usersRes, studentsRes, staffRes, gpRes, sgRes] = await Promise.all([
      client.query('SELECT id, name, code FROM institutions ORDER BY id ASC').catch(() => ({ rows: [] })),
      client.query(
        `SELECT id, public_id, institution_id, username, email, phone, full_name, role, status,
                linked_entity_type, linked_entity_id, student_id, linked_student_ids, activation_channel,
                (password_hash IS NOT NULL AND password_hash <> '') AS password_hash,
                (password_salt IS NOT NULL AND password_salt <> '') AS password_salt
         FROM users`
      ),
      client.query(
        `SELECT id, public_id, institution_id, admission_no, first_name, last_name, class_grade,
                dob, parent_name, parent_phone, father_name, father_phone, aadhaar_hmac, provisioning_status
         FROM students
         WHERE COALESCE(is_deleted, FALSE) = FALSE`
      ),
      client.query(
        `SELECT id, public_id, institution_id, emp_id, name, role, phone, department, designation, aadhaar_hmac, provisioning_status
         FROM staff`
      ),
      client.query('SELECT id, institution_id, linked_user_id, full_name, phone, email FROM guardian_profiles').catch(() => ({ rows: [] })),
      client.query('SELECT id, institution_id, student_id, guardian_id, relationship, is_primary FROM student_guardians').catch(() => ({ rows: [] }))
    ]);

    await client.query('COMMIT');

    const institutionIds = instRes.rows.length > 0
      ? instRes.rows.map((i: any) => i.id)
      : Array.from(new Set([
          ...usersRes.rows.map((u: any) => u.institution_id),
          ...studentsRes.rows.map((s: any) => s.institution_id),
          ...staffRes.rows.map((st: any) => st.institution_id)
        ].filter(Boolean)));

    const reports = institutionIds.map((instId: string) => {
      const instObj = instRes.rows.find((i: any) => String(i.id) === String(instId)) || { id: instId };
      return buildSchoolOnboardingAuditReport({
        scope: 'INSTITUTION',
        institutions: [instObj],
        students: studentsRes.rows.filter((s: any) => String(s.institution_id) === String(instId)),
        staff: staffRes.rows.filter((st: any) => String(st.institution_id) === String(instId)),
        users: usersRes.rows.filter((u: any) => String(u.institution_id) === String(instId)),
        guardianProfiles: gpRes.rows.filter((g: any) => String(g.institution_id) === String(instId))
      });
    });

    const output = {
      readOnly: true,
      engine: 'PostgreSQL',
      host: parsed.hostname,
      database: parsed.pathname.replace(/^\//, ''),
      auditedInstitutions: reports.length,
      generatedAt: new Date().toISOString(),
      reports
    };

    console.log(JSON.stringify(output, null, 2));
  } finally {
    client.release();
    await pool.end();
  }
}

async function runLocalAudit(): Promise<void> {
  const state = db.getLocalState();
  const institutionIds = Array.from(
    new Set([
      ...(state.institutions || []).map((i: any) => i.id),
      ...(state.users || []).map((u: any) => u.institution_id || u.institutionId),
      ...(state.students || []).map((s: any) => s.institution_id || s.institutionId),
      ...(state.staff || []).map((st: any) => st.institution_id || st.institutionId)
    ].filter(Boolean))
  );

  const reports = institutionIds.map((instId: string) => {
    const instObj = (state.institutions || []).find((i: any) => String(i.id) === String(instId)) || { id: instId };
    return buildSchoolOnboardingAuditReport({
      scope: 'INSTITUTION',
      institutions: [instObj],
      students: (state.students || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(instId)),
      staff: (state.staff || []).filter((st: any) => String(st.institution_id || st.institutionId) === String(instId)),
      users: (state.users || []).filter((u: any) => String(u.institution_id || u.institutionId) === String(instId)),
      guardianProfiles: (state.guardian_profiles || []).filter((g: any) => String(g.institution_id || g.institutionId) === String(instId))
    });
  });

  console.log(
    JSON.stringify(
      {
        readOnly: true,
        engine: 'LocalSnapshot',
        auditedInstitutions: reports.length,
        generatedAt: new Date().toISOString(),
        reports
      },
      null,
      2
    )
  );
}

(useLocal ? runLocalAudit() : runReadOnlyPostgresAudit()).catch((err) => {
  console.error('Audit failed:', err?.message || err);
  process.exit(1);
});
