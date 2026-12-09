import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

async function main(): Promise<void> {
  const connectionSource = fs.readFileSync(path.join(process.cwd(), 'server', 'db', 'connection.ts'), 'utf8');
  assert.match(connectionSource, /ssl:\s*useSsl\s*\?\s*\{\s*rejectUnauthorized:\s*true\s*\}/, 'Cloud PostgreSQL connections must verify TLS certificates instead of accepting untrusted certificates');

  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;
  const previousDatabaseUrl = process.env.DATABASE_URL;
  const previousAllowLocalFallback = process.env.ALLOW_LOCAL_FALLBACK;
  const previousMigrationDatabaseUrl = process.env.MIGRATION_DATABASE_URL;

  try {
    process.env.NODE_ENV = 'production';
    process.env.VERCEL = '1';
    delete process.env.DATABASE_URL;
    delete process.env.ALLOW_LOCAL_FALLBACK;
    delete process.env.MIGRATION_DATABASE_URL;

    let startupError: unknown;
    try {
      await import('../server/db/connection');
    } catch (error) {
      startupError = error;
    }

    assert.ok(startupError instanceof Error, 'Production must fail startup when DATABASE_URL is missing.');
    assert.match(
      startupError.message,
      /DATABASE_URL must be a valid PostgreSQL connection string in production/,
      'Startup must explain that production requires PostgreSQL.'
    );

    assert.match(connectionSource, /MIGRATION_DATABASE_URL is required in production/, 'Production schema startup must fail closed without a dedicated migration credential.');
    assert.match(connectionSource, /migrationDatabase = migrationUrl \? new DatabaseAdapter\(migrationUrl, true\) : db/, 'Only non-production environments may reuse DATABASE_URL for migrations.');
    console.log('[PASS] Production database startup fails closed without DATABASE_URL and migration startup requires MIGRATION_DATABASE_URL.');
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
    if (previousAllowLocalFallback === undefined) delete process.env.ALLOW_LOCAL_FALLBACK;
    else process.env.ALLOW_LOCAL_FALLBACK = previousAllowLocalFallback;
    if (previousMigrationDatabaseUrl === undefined) delete process.env.MIGRATION_DATABASE_URL;
    else process.env.MIGRATION_DATABASE_URL = previousMigrationDatabaseUrl;
  }
}

main().catch(error => {
  console.error('[FAIL] Production database fail-closed test:', error);
  process.exitCode = 1;
});
