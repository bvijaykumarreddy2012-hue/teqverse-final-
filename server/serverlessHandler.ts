import './utils/serverlessPolyfills';

process.env.IS_SERVERLESS = 'true';
process.env.VERCEL = '1';

import app from './serverApp';
import { db } from './db/connection';
import { runMigrations } from './db/migrate';
import { ensureDefaultInstitutionAndAdmin } from './routes/authRoutes';

let bootstrapPromise: Promise<void> | null = null;

export default async function handler(req: any, res: any) {
  const isHealthCheck = req.url === '/api/health' || req.url === '/health';

  // Ensure PostgreSQL schema and default root institution/admin exist on serverless cold start
  if (db.engine === 'PostgreSQL' && !bootstrapPromise) {
    bootstrapPromise = (async () => {
      // Schema migrations are required in every environment, even when production
      // admin/demo-account seeding is intentionally disabled.
      await runMigrations(false);
      await ensureDefaultInstitutionAndAdmin(false);
    })().catch((err: any) => {
      bootstrapPromise = null;
      console.warn('[Vercel Serverless Bootstrap Warning]:', err.message);
      throw err;
    });
  }
  if (bootstrapPromise) {
    await bootstrapPromise;
  }

  // 1. Resolve true request path from Vercel routing headers if rewritten to /api
  const vercelMatchedPath = req.headers?.['x-matched-path'] || req.headers?.['x-vercel-matched-path'];
  if (vercelMatchedPath && (req.url === '/api' || req.url === '/api/')) {
    const queryIndex = req.url.indexOf('?');
    const queryString = queryIndex !== -1 ? req.url.slice(queryIndex) : '';
    req.url = `${vercelMatchedPath}${queryString}`;
  }

  // 2. Normalize request URL for Express routing in serverless proxy without duplicating /api prefix
  if (req.url && !req.url.startsWith('/api/') && req.url !== '/api') {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }

  return app(req, res);
}
