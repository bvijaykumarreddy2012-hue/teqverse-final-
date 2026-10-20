const { app } = require('../server/serverApp');
const { db } = require('../server/db/connection');
const { runMigrations } = require('../server/db/migrate');

let migrationPromise: Promise<void> | null = null;

module.exports = async function handler(req: any, res: any) {
  if (db.engine === 'PostgreSQL' && !migrationPromise) {
    migrationPromise = runMigrations(false).catch((err: any) => {
      console.warn('[Vercel Serverless Migration Warning]:', err.message);
    });
  }
  if (migrationPromise) {
    await migrationPromise;
  }

  if (req.url && !req.url.startsWith('/api/') && req.url !== '/api') {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }

  return app(req, res);
};
