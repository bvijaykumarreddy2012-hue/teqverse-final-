import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Hostinger startup readiness contract failed: ${message}`);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationSource = fs.readFileSync(path.join(root, 'server/db/migrate.ts'), 'utf8');
const serverSource = fs.readFileSync(path.join(root, 'server/serverApp.ts'), 'utf8');
const loginSource = fs.readFileSync(path.join(root, 'src/components/LoginPage.tsx'), 'utf8');

assert(
  migrationSource.includes('Legacy bootstrap checksum differs') &&
    !migrationSource.includes('throw new Error(`Migration checksum mismatch'),
  'an evolved legacy bootstrap checksum must warn instead of terminating startup'
);
assert(
  migrationSource.includes('await verifyRequiredSchema(query)'),
  'schema verification must remain mandatory after idempotent reconciliation'
);
assert(
  serverSource.indexOf('listen();\n\n  if (db.engine') > 0 &&
    serverSource.indexOf('listen();\n\n  if (db.engine') < serverSource.indexOf('runMigrations(true)'),
  'the HTTP listener must bind before PostgreSQL migrations begin'
);
assert(
  serverSource.includes("app.use('/api',") &&
    serverSource.includes('SERVICE_STARTING') &&
    serverSource.includes('SERVICE_INITIALIZATION_FAILED'),
  'API traffic must remain gated until startup initialization succeeds'
);
assert(
  serverSource.includes("startup: { status: startupStatus }"),
  'the public health endpoint must report startup readiness'
);

const registrationSource = fs.readFileSync(path.join(root, 'server/routes/publicRegistrationRoutes.ts'), 'utf8');
assert(
  serverSource.includes("res.setHeader('Retry-After', '5')") &&
    serverSource.includes("req.path === '/auth/verify-email'") &&
    serverSource.includes('Your verification link is safe. This page will retry automatically'),
  'email verification requests during cold start must receive a safe retry page and Retry-After header'
);
assert(
  registrationSource.includes("router.get('/verify-email'") &&
    registrationSource.includes("router.post('/verify-email'") &&
    registrationSource.includes('Confirm email and activate account'),
  'GET verification links must display a confirmation step and only an explicit POST may activate the account'
);
assert(
  registrationSource.includes("WHERE activation_token=$1") &&
    registrationSource.includes('activation_expires_at > CURRENT_TIMESTAMP') &&
    registrationSource.includes('activation_token=NULL'),
  'email activation must remain token-bound, expiry-bound, and single-use'
);

assert(
  migrationSource.indexOf("pg_advisory_xact_lock(hashtext($1))") <
    migrationSource.indexOf("CREATE TABLE IF NOT EXISTS schema_migrations"),
  'the migration advisory lock must be acquired before any schema DDL to avoid cross-instance lock-order deadlocks'
);
const licenseSource = fs.readFileSync(path.join(root, 'server/services/licenseAuthority.ts'), 'utf8');
const connectionSource = fs.readFileSync(path.join(root, 'server/db/connection.ts'), 'utf8');
const protectionSource = fs.readFileSync(path.join(root, 'server/services/platformDataProtection.ts'), 'utf8');
assert(
  connectionSource.includes('MIGRATION_DATABASE_URL is required in production') &&
    connectionSource.includes('new DatabaseAdapter(migrationUrl, true)') &&
    connectionSource.includes('migrationDatabase = migrationUrl ? new DatabaseAdapter(migrationUrl, true) : db'),
  'production migrations must use a separate privileged URL and never silently reuse the runtime URL'
);
assert(
  migrationSource.includes('getMigrationDb()') &&
    migrationSource.includes('migrationDb.withTransaction') &&
    protectionSource.includes('getMigrationDb()') &&
    protectionSource.includes('migrationDb.query('),
  'all startup schema DDL must execute through the migration database adapter'
);

assert(
  licenseSource.includes("migrationDb.withTransaction(async (client)") &&
    licenseSource.indexOf("pg_advisory_xact_lock(hashtext($1))") <
      licenseSource.indexOf("CREATE TABLE IF NOT EXISTS teqverse_global_license_keys"),
  'license schema DDL must use the privileged migration connection and be serialized before creating licensing objects'
);

assert(
  migrationSource.includes("if (schemaBootstrapPromise) return schemaBootstrapPromise") &&
    migrationSource.includes("err?.code !== '40P01'") &&
    migrationSource.includes("attempt <= 3"),
  'concurrent migration callers must share one promise and PostgreSQL deadlocks must receive bounded whole-transaction retries'
);
assert(
  !migrationSource.includes("if (force || !existing[0]?.institutions_tbl") &&
    !migrationSource.includes("DROP POLICY IF EXISTS teqverse_tenant_isolation"),
  'existing production schemas and tenant policies must not be fully dropped/recreated on every startup'
);

assert(
  serverSource.includes("import developerCrmRoutes, { runDueDeveloperBackups }") &&
    serverSource.includes("TEQVERSE_ENABLE_INLINE_BACKUP_SCHEDULER === 'true'") &&
    serverSource.includes('Inline mode disabled; use the dedicated backup worker') &&
    serverSource.includes('Waiting for the active tenant backup'),
  'Hostinger web startup must not launch long-running backup cycles unless inline scheduling is explicitly enabled'
);
const backupWorkerSource = fs.readFileSync(path.join(root, 'scripts/run-developer-backups.ts'), 'utf8');
assert(
  backupWorkerSource.includes('pg_try_advisory_xact_lock(hashtext($1))') &&
    backupWorkerSource.includes('runDueDeveloperBackups()') &&
    backupWorkerSource.includes('await db.close()') &&
    backupWorkerSource.includes("db.engine !== 'PostgreSQL'"),
  'the one-shot backup worker must require PostgreSQL, serialize runs with a transaction advisory lock, and close its pool'
);

assert(
  loginSource.includes("apiRes?.code === 'SERVICE_STARTING'") &&
    loginSource.includes("health.data?.startup?.status === 'ready'") &&
    loginSource.includes("health.data?.database?.status === 'healthy'") &&
    loginSource.includes('maxReadinessChecks = 50'),
  'login must wait briefly for Hostinger cold-start readiness and retry only after PostgreSQL and startup are healthy'
);
assert(
  loginSource.includes('Your credentials have not been rejected.'),
  'a cold-start readiness response must not be presented as invalid credentials'
);

assert(
  migrationSource.includes('COLUMN_PATCH_STATEMENTS.join') &&
    migrationSource.includes('multi-statement simple query'),
  'idempotent schema patches must be sent as one intact PostgreSQL batch to reduce startup round trips'
);
const roleBootstrapSource = fs.readFileSync(path.join(root, 'server/services/institutionRoleBootstrap.ts'), 'utf8');
assert(
  roleBootstrapSource.includes('tuples.join') &&
    roleBootstrapSource.includes('rolesCreated = inserted.length'),
  'PostgreSQL tenant role defaults must be inserted in bulk rather than one request per role'
);

console.log('PASS: Hostinger listener binds immediately, APIs remain readiness-gated, and legacy bootstrap checksum drift is reconciled safely.');
