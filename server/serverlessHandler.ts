process.env.IS_SERVERLESS = 'true';
process.env.VERCEL = '1';

import app from './serverApp';
import { db } from './db/connection';
import { runMigrations } from './db/migrate';

let migrationPromise: Promise<void> | null = null;

export default async function handler(req: any, res: any) {
  // Safe serverless migration guard: only runs if explicitly opted in via env var to prevent concurrent race conditions
  if (process.env.RUN_MIGRATIONS_ON_STARTUP === 'true' && db.engine === 'PostgreSQL' && !migrationPromise) {
    migrationPromise = runMigrations(false).catch((err: any) => {
      console.warn('[Vercel Serverless Migration Warning]:', err.message);
    });
  }
  if (migrationPromise) {
    await migrationPromise;
  }

  // Normalize request URL for Express routing in serverless proxy without duplicating /api prefix
  if (req.url && !req.url.startsWith('/api/') && req.url !== '/api') {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }

  return app(req, res);
}
