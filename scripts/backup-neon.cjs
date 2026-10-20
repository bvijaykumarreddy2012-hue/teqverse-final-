const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function createBackup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(process.cwd(), 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  // 1. Backup local-central-db.json
  const localDbPath = path.join(process.cwd(), 'data', 'local-central-db.json');
  const localBackupPath = path.join(backupDir, `local-central-db-${timestamp}.json`);
  if (fs.existsSync(localDbPath)) {
    fs.copyFileSync(localDbPath, localBackupPath);
    console.log(`[Backup] Local JSON store backed up to: ${localBackupPath}`);
  }

  // 2. Backup Neon PostgreSQL
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl || !dbUrl.startsWith('postgres')) {
    console.error('[Backup] DATABASE_URL missing or invalid.');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false }
  });

  const client = await pool.connect();
  const dumpData = {
    metadata: {
      timestamp: new Date().toISOString(),
      source: 'Neon PostgreSQL',
      endpoint: dbUrl.split('@')[1] ? dbUrl.split('@')[1].split('/')[0] : 'remote'
    },
    tables: {}
  };

  try {
    const tableRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);

    const tableNames = tableRes.rows.map(r => r.table_name);
    console.log(`[Backup] Found ${tableNames.length} tables in PostgreSQL public schema.`);

    for (const tableName of tableNames) {
      try {
        const rowsRes = await client.query(`SELECT * FROM "${tableName}"`);
        dumpData.tables[tableName] = {
          count: rowsRes.rows.length,
          rows: rowsRes.rows
        };
        console.log(`  - ${tableName}: ${rowsRes.rows.length} rows`);
      } catch (err) {
        console.warn(`  ! ${tableName}: Error reading rows: ${err.message}`);
        dumpData.tables[tableName] = { error: err.message, rows: [] };
      }
    }

    const pgBackupPath = path.join(backupDir, `neon-backup-${timestamp}.json`);
    fs.writeFileSync(pgBackupPath, JSON.stringify(dumpData, null, 2), 'utf-8');
    console.log(`[Backup] Complete Neon PostgreSQL snapshot written to: ${pgBackupPath}`);
    console.log(`[Backup] Total tables backed up: ${Object.keys(dumpData.tables).length}`);
  } finally {
    client.release();
    await pool.end();
  }
}

createBackup().catch(err => {
  console.error('[Backup Error]:', err);
  process.exit(1);
});
