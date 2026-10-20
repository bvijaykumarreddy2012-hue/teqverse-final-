import fs from 'fs';
import path from 'path';
import { db } from './connection';

export async function runMigrations(force = false): Promise<void> {
  if (db.engine !== 'PostgreSQL') {
    return;
  }

  try {
    const migrationPath = path.join(process.cwd(), 'server', 'db', 'migrations', '005_centralized_identity.sql');
    if (fs.existsSync(migrationPath)) {
      const sql = fs.readFileSync(migrationPath, 'utf-8');
      await db.query(sql);
      if (force) {
        console.log('[Migrations] Executed 005_centralized_identity.sql on PostgreSQL');
      }
    }
  } catch (err: any) {
    console.warn('[Migrations] Non-fatal migration warning:', err.message);
  }
}
