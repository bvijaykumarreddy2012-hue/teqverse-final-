import crypto from 'crypto';
import { db, getMigrationDb } from '../db/connection';

export type TeqversePlan = 'BASIC' | 'PRO' | 'PREMIUM' | 'ENTERPRISE';

let schemaPromise: Promise<void> | null = null;

export async function ensureLicenseSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const hasMigrationUrl = Boolean(String(process.env.MIGRATION_DATABASE_URL || '').trim());
      const isProdRuntime = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

      // When running in production without privileged migration credentials (e.g. Hostinger
      // runtime-only app role), verify the license tables already exist via read-only lookup
      // instead of throwing MIGRATION_DATABASE_URL errors on runtime requests.
      if (isProdRuntime && !hasMigrationUrl && db.engine === 'PostgreSQL') {
        const rows = await db.query(
          `SELECT to_regclass('public.teqverse_global_license_keys') AS keys_tbl,
                  to_regclass('public.teqverse_institution_licenses') AS licenses_tbl`
        );
        if (rows[0]?.keys_tbl && rows[0]?.licenses_tbl) {
          return;
        }
      }

      const migrationDb = getMigrationDb();
      if (migrationDb.engine !== 'PostgreSQL') throw new Error('Central licensing requires the authoritative PostgreSQL database.');
      await migrationDb.withTransaction(async (client) => {
        // Serialize license DDL across concurrently starting app instances.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['teqverse_license_schema']);
      await client.query(`
        CREATE TABLE IF NOT EXISTS teqverse_global_license_keys (
          id VARCHAR(64) PRIMARY KEY,
          plan VARCHAR(24) NOT NULL CHECK (plan IN ('BASIC','PRO','PREMIUM','ENTERPRISE')),
          key_hash CHAR(64) NOT NULL UNIQUE,
          duration_days INTEGER NOT NULL DEFAULT 365 CHECK (duration_days >= 0),
          status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
          activation_count BIGINT NOT NULL DEFAULT 0,
          created_by VARCHAR(64) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          revoked_at TIMESTAMPTZ
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS teqverse_institution_licenses (
          institution_id VARCHAR(64) PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
          license_id VARCHAR(64) NOT NULL UNIQUE,
          plan VARCHAR(24) NOT NULL CHECK (plan IN ('BASIC','PRO','PREMIUM','ENTERPRISE')),
          status VARCHAR(16) NOT NULL CHECK (status IN ('TRIAL','ACTIVE','EXPIRED','SUSPENDED','REVOKED')),
          issued_at TIMESTAMPTZ NOT NULL,
          expires_at TIMESTAMPTZ,
          is_evaluation BOOLEAN NOT NULL DEFAULT FALSE,
          source_key_id VARCHAR(64) REFERENCES teqverse_global_license_keys(id),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query('CREATE INDEX IF NOT EXISTS idx_teqverse_licenses_status_expiry ON teqverse_institution_licenses(status, expires_at)');
      // Automatically create the 7-day trial in the same transaction boundary as a new institution insert.
      await client.query(`
        CREATE OR REPLACE FUNCTION teqverse_start_institution_trial() RETURNS trigger AS $$
        BEGIN
          INSERT INTO teqverse_institution_licenses
            (institution_id, license_id, plan, status, issued_at, expires_at, is_evaluation)
          VALUES (
            NEW.id,
            'TV-TRIAL-' || md5(NEW.id || clock_timestamp()::text || random()::text),
            'ENTERPRISE',
            'TRIAL',
            NOW(),
            NOW() + INTERVAL '7 days',
            TRUE
          )
          ON CONFLICT (institution_id) DO NOTHING;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
      `);
      await client.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_teqverse_institution_trial') THEN
            CREATE TRIGGER trg_teqverse_institution_trial
            AFTER INSERT ON institutions
            FOR EACH ROW EXECUTE FUNCTION teqverse_start_institution_trial();
          END IF;
        END;
        $$
      `);
      console.log('[Licensing] Central PostgreSQL license schema ready');
      });
    })().catch(err => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise!;
}

export function hashActivationKey(key: string): string {
  return crypto.createHash('sha256').update(key.trim().toUpperCase(), 'utf8').digest('hex');
}

export async function getOrCreateInstitutionTrial(institutionId: string): Promise<any> {
  await ensureLicenseSchema();
  const load = () => db.query(
    `SELECT l.*, i.name AS institution_name
       FROM teqverse_institution_licenses l
       JOIN institutions i ON i.id = l.institution_id
      WHERE l.institution_id = $1 LIMIT 1`,
    [institutionId]
  );
  let rows = await load();
  if (!rows.length) {
    const institution = await db.query('SELECT id, name FROM institutions WHERE id = $1 LIMIT 1', [institutionId]);
    if (!institution.length) throw new Error('Institution was not found.');
    const trialId = `TV-TRIAL-${crypto.randomUUID()}`;
    await db.query(
      `INSERT INTO teqverse_institution_licenses
        (institution_id, license_id, plan, status, issued_at, expires_at, is_evaluation)
       VALUES ($1, $2, 'ENTERPRISE', 'TRIAL', NOW(), NOW() + INTERVAL '7 days', TRUE)
       ON CONFLICT (institution_id) DO NOTHING`,
      [institutionId, trialId]
    );
    rows = await load();
  }
  const lic = rows[0];
  if (!lic) throw new Error('Institution license could not be initialized.');
  if ((lic.status === 'ACTIVE' || lic.status === 'TRIAL') && lic.expires_at && new Date(lic.expires_at).getTime() <= Date.now()) {
    await db.query(
      `UPDATE teqverse_institution_licenses SET status = 'EXPIRED', updated_at = NOW()
        WHERE institution_id = $1 AND status IN ('ACTIVE','TRIAL') AND expires_at <= NOW()`,
      [institutionId]
    );
    lic.status = 'EXPIRED';
  }
  return lic;
}

export function serializeInstitutionLicense(row: any): any {
  const expiry = row.expires_at ? new Date(row.expires_at) : null;
  const daysRemaining = expiry ? Math.max(0, Math.ceil((expiry.getTime() - Date.now()) / 86400000)) : 365000;
  const status = row.status === 'TRIAL' ? (daysRemaining > 0 ? 'Trial' : 'Expired')
    : row.status === 'ACTIVE' ? (daysRemaining > 0 ? 'Active' : 'Expired')
    : row.status === 'SUSPENDED' || row.status === 'REVOKED' ? 'Suspended' : 'Expired';
  return {
    institutionId: row.institution_id,
    schoolName: row.institution_name || 'Registered Institution',
    licenseHolder: row.institution_name || 'Registered Institution',
    plan: row.plan,
    studentLimit: row.plan === 'BASIC' ? 300 : row.plan === 'PRO' ? 750 : row.plan === 'PREMIUM' ? 1500 : 50000,
    adminLimit: row.plan === 'ENTERPRISE' ? 999 : 50,
    staffLimit: row.plan === 'ENTERPRISE' ? 9999 : 500,
    machineId: '',
    expiryDate: expiry ? expiry.toISOString() : '',
    status,
    licenseId: row.license_id,
    issuedDate: new Date(row.issued_at).toISOString(),
    isEvaluation: Boolean(row.is_evaluation),
    daysRemaining,
    product: 'TEQVERSE School Management ERP',
    version: '1.1.3',
    serverVerifiedAt: new Date().toISOString()
  };
}

/**
 * Convert an existing trial/expired institution to a paid license in place.
 * The institution row and all tenant-owned records remain untouched; the
 * institution_id primary key on the license row is the stable tenant identity.
 */
export async function activateInstitutionLicense(institutionId: string, activationKey: string): Promise<any> {
  await ensureLicenseSchema();
  const clean = String(activationKey || '').trim();
  if (clean.length < 12 || clean.length > 256) throw new Error('Enter a valid TEQVERSE activation key.');
  const keyHash = hashActivationKey(clean);
  const keys = await db.query(
    `SELECT id, plan, duration_days FROM teqverse_global_license_keys
      WHERE key_hash = $1 AND status = 'ACTIVE' LIMIT 1`,
    [keyHash]
  );
  if (!keys.length) throw new Error('Invalid or revoked activation key. Contact TEQVERSE support.');
  const key = keys[0];
  const institutions = await db.query('SELECT id, name FROM institutions WHERE id = $1 LIMIT 1', [institutionId]);
  if (!institutions.length) throw new Error('Institution was not found.');
  const currentRows = await db.query(
    'SELECT status, expires_at FROM teqverse_institution_licenses WHERE institution_id = $1 LIMIT 1',
    [institutionId]
  );
  if (currentRows[0]?.status === 'SUSPENDED' || currentRows[0]?.status === 'REVOKED') {
    throw new Error('This institution license is suspended or revoked. Contact TEQVERSE platform support.');
  }
  const currentExpiry = currentRows[0]?.expires_at ? new Date(currentRows[0].expires_at) : null;
  const startAt = currentExpiry && currentExpiry.getTime() > Date.now() ? currentExpiry : new Date();
  const expiresAt = Number(key.duration_days) === 0
    ? null
    : new Date(startAt.getTime() + Number(key.duration_days) * 86400000);
  const licenseId = `TV-LIC-${crypto.randomUUID()}`;
  await db.query(
    `INSERT INTO teqverse_institution_licenses
      (institution_id, license_id, plan, status, issued_at, expires_at, is_evaluation, source_key_id, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', NOW(), $4, FALSE, $5, NOW())
     ON CONFLICT (institution_id) DO UPDATE SET
       license_id = EXCLUDED.license_id,
       plan = EXCLUDED.plan,
       status = 'ACTIVE',
       issued_at = NOW(),
       expires_at = EXCLUDED.expires_at,
       is_evaluation = FALSE,
       source_key_id = EXCLUDED.source_key_id,
       updated_at = NOW()`,
    [institutionId, licenseId, key.plan, expiresAt ? expiresAt.toISOString() : null, key.id]
  );
  await db.query('UPDATE teqverse_global_license_keys SET activation_count = activation_count + 1 WHERE id = $1', [key.id]);
  return getOrCreateInstitutionTrial(institutionId);
}

export type LicenseCapacityKind = 'students' | 'staff' | 'admins';

export async function checkInstitutionCapacity(
  institutionId: string,
  kind: LicenseCapacityKind,
  increment = 1
): Promise<{ allowed: boolean; current: number; limit: number; remaining: number }> {
  if (db.engine !== 'PostgreSQL') {
    throw new Error('License capacity enforcement requires PostgreSQL.');
  }
  const license = await getOrCreateInstitutionTrial(institutionId);
  const entitlement = serializeInstitutionLicense(license);
  const limit = kind === 'students' ? Number(entitlement.studentLimit)
    : kind === 'staff' ? Number(entitlement.staffLimit)
    : Number(entitlement.adminLimit);
  const table = kind === 'students' ? 'students' : 'staff';
  const rows = kind === 'admins'
    ? await db.query(
        "SELECT COUNT(*)::int AS count FROM users WHERE institution_id = $1 AND role IN ('Admin','School Admin','Principal','Vice Principal')",
        [institutionId]
      )
    : await db.query(
        `SELECT COUNT(*)::int AS count FROM ${table} WHERE institution_id = $1 AND COALESCE(status, 'Active') <> 'Deleted'`,
        [institutionId]
      );
  const current = Number(rows[0]?.count || 0);
  return { allowed: current + increment <= limit, current, limit, remaining: Math.max(0, limit - current) };
}

export function isLicensePlatformAdmin(user: { id: string; role: string; institutionId?: string }): boolean {
  const configured = String(process.env.TEQVERSE_LICENSE_ADMIN_USER_IDS || '')
    .split(',').map(v => v.trim()).filter(Boolean);
  const allowedIds = new Set(['usr-root-admin', ...configured]);
  const platformInstitutionId = String(process.env.TEQVERSE_LICENSE_ADMIN_INSTITUTION_ID || 'inst-teqverse-main');
  return user.role === 'Super Admin' && (allowedIds.has(user.id) || user.institutionId === platformInstitutionId);
}
