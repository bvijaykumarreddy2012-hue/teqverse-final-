import { Pool } from 'pg';
import dotenv from 'dotenv';
import { db } from '../server/db/connection';

// Load environment variables (.env / system env)
dotenv.config();

function maskConnectionString(str: string): string {
  if (!str) return '';
  try {
    return str
      .replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@.+?)([\s'"?)]|$)/gi, '$1********$3$4')
      .replace(/([?&;]password=)([^&;\s'"]+)/gi, '$1********')
      .replace(/(password\s*[:=]\s*['"]?)([^'"\s,;]+)/gi, '$1********');
  } catch {
    return '***[MASKED]***';
  }
}

async function verifyDatabaseConnection() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — PostgreSQL Database Connection & Engine Verifier');
  console.log('========================================================================\n');

  let hasErrors = false;

  // 1. Verify DATABASE_URL presence in environment
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('  ✗ [FAIL] DATABASE_URL environment variable is MISSING or EMPTY.');
    console.error('         Please set DATABASE_URL in your hosting dashboard or .env file.');
    process.exit(1);
  }

  if (!dbUrl.startsWith('postgres://') && !dbUrl.startsWith('postgresql://')) {
    console.error(`  ✗ [FAIL] DATABASE_URL is not a valid PostgreSQL connection string.`);
    console.error(`         Current prefix: ${dbUrl.substring(0, 15)}... (expected postgres:// or postgresql://)`);
    process.exit(1);
  }

  const masked = maskConnectionString(dbUrl);
  console.log(`  ✓ [PASS] DATABASE_URL provided: ${masked}`);

  // 2. Direct PostgreSQL connection test via pg.Pool
  const useSsl =
    process.env.DB_SSL === 'true' ||
    dbUrl.includes('sslmode=require') ||
    dbUrl.includes('neon.tech') ||
    dbUrl.includes('amazonaws.com') ||
    dbUrl.includes('supabase.co');

  const testPool = new Pool({
    connectionString: dbUrl,
    connectionTimeoutMillis: 10000,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined
  });

  const startTime = Date.now();
  let client;

  try {
    client = await testPool.connect();
    const latencyMs = Date.now() - startTime;
    console.log(`  ✓ [PASS] Direct PostgreSQL connection established (Latency: ${latencyMs}ms)`);

    // Run safe read-only metadata query
    const res = await client.query(`
      SELECT 
        NOW() as current_server_time,
        version() as pg_version,
        current_database() as database_name,
        current_user as database_user;
    `);

    const row = res.rows[0];
    console.log(`  ✓ [PASS] PostgreSQL query succeeded:`);
    console.log(`         - Database: ${row.database_name}`);
    console.log(`         - User:     ${row.database_user}`);
    console.log(`         - Server:   ${row.pg_version.split(',')[0]}`);
    console.log(`         - Clock:    ${row.current_server_time.toISOString()}`);

    // Check core ERP schema tables
    const tableCheck = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);

    const existingTables = tableCheck.rows.map((r: any) => r.table_name);
    console.log(`\n  Database Schema Verification:`);
    console.log(`  - Total public tables found: ${existingTables.length}`);

    const expectedCoreTables = [
      'institutions',
      'students',
      'staff',
      'classes',
      'exams',
      'exam_marks',
      'fee_payments',
      'sync_operations_log',
      'sync_conflicts'
    ];

    const missingTables = expectedCoreTables.filter(t => !existingTables.includes(t));
    if (missingTables.length === 0) {
      console.log(`  ✓ [PASS] All core TEQVERSE ERP tables verified in PostgreSQL.`);
    } else {
      console.warn(`  ! [WARN] Some expected tables are not yet created in PostgreSQL: ${missingTables.join(', ')}`);
      console.warn(`         Run \`npm run db:migrate\` to apply latest database schemas.`);
    }

  } catch (err: any) {
    hasErrors = true;
    const sanitizedError = maskConnectionString(err?.message || 'Unknown PostgreSQL error');
    console.error(`  ✗ [FAIL] Direct PostgreSQL connection error: ${sanitizedError}`);
    if (err.code) {
      console.error(`         PostgreSQL Error Code: ${err.code}`);
    }
  } finally {
    if (client) client.release();
    await testPool.end();
  }

  // 3. Application Database Adapter Verification
  console.log(`\n  Application Database Adapter Verification:`);
  console.log(`  - Configured Adapter Engine: '${db.engine}'`);

  if (db.engine === 'PostgreSQL') {
    console.log(`  ✓ [PASS] Application runtime is actively bound to PostgreSQL.`);
    console.log(`  ✓ [PASS] Local JSON persistence fallback is NOT active.`);
  } else {
    hasErrors = true;
    console.error(`  ✗ [FAIL] CRITICAL: Application runtime fell back to '${db.engine}'!`);
    console.error(`         The application is storing data locally instead of PostgreSQL.`);
    console.error(`         Ensure DATABASE_URL is accessible and valid.`);
  }

  // 4. Production Fail-Safe Assurance
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_FALLBACK === 'true') {
    console.warn(`  ! [WARN] ALLOW_LOCAL_FALLBACK is set to 'true' in production.`);
    console.warn(`         Recommendation: Remove ALLOW_LOCAL_FALLBACK in production to enforce strict PostgreSQL durability.`);
  }

  console.log('\n========================================================================');
  if (!hasErrors) {
    console.log('  VERIFICATION RESULT: ALL POSTGRESQL CHECKS PASSED (100% SUCCESS)');
    console.log('  The application will use the authoritative cloud database.');
    console.log('========================================================================\n');
    process.exit(0);
  } else {
    console.error('  VERIFICATION RESULT: DATABASE CHECKS FAILED');
    console.error('  Please review the errors above before deploying.');
    console.error('========================================================================\n');
    process.exit(1);
  }
}

verifyDatabaseConnection().catch((err: any) => {
  console.error('[Unhandled Verifier Error]:', err);
  process.exit(1);
});
