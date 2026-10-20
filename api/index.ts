import { db } from '../server/db/connection';
import { runMigrations } from '../server/db/migrate';

let appPromise: Promise<any> | null = null;
let migrationPromise: Promise<void> | null = null;

async function getApp() {
  if (!appPromise) {
    process.env.IS_SERVERLESS = 'true';
    process.env.VERCEL = '1';
    appPromise = import('../server/serverApp.ts').then(m => m.default || m.app);
  }
  return appPromise;
}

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

  const app = await getApp();
  return app(req, res);
}
