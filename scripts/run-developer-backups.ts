import dotenv from 'dotenv';
dotenv.config();

import { db } from '../server/db/connection';
import { runDueDeveloperBackups } from '../server/routes/developerCrmRoutes';

const BACKUP_LOCK_KEY = 'teqverse:developer-backup-scheduler:v1';

async function main(): Promise<void> {
  if (db.engine !== 'PostgreSQL') {
    throw new Error('Scheduled backups require the authoritative PostgreSQL database.');
  }
  if (!(process.env.TEQVERSE_BACKUP_ENCRYPTION_KEY || process.env.JWT_SECRET)) {
    throw new Error('Scheduled backups require TEQVERSE_BACKUP_ENCRYPTION_KEY or JWT_SECRET.');
  }

  await db.withTransaction(async (client: any) => {
    const lock = await client.query(
      'SELECT pg_try_advisory_xact_lock(hashtext($1)) AS acquired',
      [BACKUP_LOCK_KEY]
    );
    if (lock.rows?.[0]?.acquired !== true) {
      console.log('[Developer Backup Worker] Another worker holds the scheduler lock; this run is skipped.');
      return;
    }

    console.log('[Developer Backup Worker] Starting one-shot scheduled backup cycle.');
    const result = await runDueDeveloperBackups();
    console.log(`[Developer Backup Worker] Completed: ${JSON.stringify(result)}`);
    if (result.failed > 0) {
      throw new Error(`${result.failed} scheduled backup operation(s) failed; inspect tenant backup logs.`);
    }
  });
}

main()
  .catch((error: any) => {
    console.error('[Developer Backup Worker] Failed:', error?.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await db.close();
    } catch (error: any) {
      console.error('[Developer Backup Worker] Database shutdown failed:', error?.message || error);
      process.exitCode = 1;
    }
  });
