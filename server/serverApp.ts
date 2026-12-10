import './utils/serverlessPolyfills';
import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import dotenv from 'dotenv';
import { db, closeMigrationDb } from './db/connection';
import authRoutes from './routes/authRoutes';
import publicRegistrationRoutes from './routes/publicRegistrationRoutes';
import licenseRoutes from './routes/licenseRoutes';
import syncRoutes from './routes/syncRoutes';
import erpRoutes from './routes/erpRoutes';
import feeLedgerRoutes from './routes/feeLedgerRoutes';
import payrollRoutes from './routes/payrollRoutes';
import ocrRoutes from './routes/ocrRoutes';
import identityRoutes from './routes/identityRoutes';
import downloadRoutes from './routes/downloadRoutes';
import vpnRoutes from './routes/vpnRoutes';
import whatsappRoutes from './routes/whatsappRoutes';
import documentRoutes from './routes/documentRoutes';
import meetingRoutes from './routes/meetingRoutes';
import learningRoutes from './routes/learningRoutes';
import maintenanceRoutes from './routes/maintenanceRoutes';
import aiSearchAgentRoutes from './routes/aiSearchAgentRoutes';
import portalRoutes from './routes/portalRoutes';
import { runMigrations } from './db/migrate';
import { APP_VERSION } from '../src/version';
import { evaluateAttendanceAlerts } from './services/attendanceAlertService';
import { evaluatePendingFeeReminders } from './services/pendingFeeReminderService';
import { authenticateToken } from './middleware/auth';
import licenseVerifier from './middleware/licenseVerifier';
import developerCrmRoutes, { runDueDeveloperBackups } from './routes/developerCrmRoutes';
import { ensureLicenseSchema } from './services/licenseAuthority';
import { ensureInstitutionRoles } from './services/institutionRoleBootstrap';
import { ensurePlatformDataProtectionSchema } from './services/platformDataProtection';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
const httpServer = http.createServer(app);

let developerBackupCyclePromise: Promise<void> | null = null;
let developerBackupSchedulerStopping = false;
let developerBackupInterval: NodeJS.Timeout | null = null;

// Bind the HTTP listener immediately for Hostinger's startup probe. API traffic
// remains gated until PostgreSQL schema and licensing initialization are ready.
let startupStatus: 'starting' | 'ready' | 'failed' =
  db.engine === 'PostgreSQL' && process.env.IS_TEST !== 'true' ? 'starting' : 'ready';
let startupDiagnosticCode: string =
  startupStatus === 'ready' ? 'READY' : 'INITIALIZING';
let startupMode: 'full_migration' | 'existing_schema_verified' | 'local' =
  db.engine === 'PostgreSQL' ? 'full_migration' : 'local';
let startupDurationMs: number | null = null;
let startupAttempts = 0;
let startupLastAttemptAt = 0;
let startupWarnings: string[] = [];
let activeStartupPromise: Promise<void> | null = null;

function classifySafeStartupErrorCode(err: any): string {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '').toUpperCase();
  if (msg.includes('migration_database_url')) return 'MIGRATION_URL_REQUIRED';
  if (msg.includes('jwt_secret')) return 'JWT_SECRET_MISSING';
  if (msg.includes('timeout') || code === 'ETIMEDOUT' || code === '57014') return 'DATABASE_CONNECT_TIMEOUT';
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === '08001' ||
    code === '08006' ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('getaddrinfo')
  ) {
    return 'DATABASE_UNREACHABLE';
  }
  if (code === '28P01' || code === '28000') return 'DATABASE_AUTH_FAILED';
  if (code === '42501') return 'DATABASE_PRIVILEGE_INSUFFICIENT';
  if (msg.includes('missing public tables') || msg.includes('schema bootstrap incomplete')) return 'SCHEMA_INCOMPLETE';
  return 'STARTUP_DEPENDENCY_ERROR';
}

export function __getStartupState() {
  return {
    status: startupStatus,
    code: startupDiagnosticCode,
    mode: startupMode,
    durationMs: startupDurationMs,
    attempts: startupAttempts,
    warnings: [...startupWarnings]
  };
}

export function __setStartupStateForTest(next: { status: 'starting' | 'ready' | 'failed'; code?: string }) {
  if (process.env.IS_TEST !== 'true') return;
  startupStatus = next.status;
  startupDiagnosticCode = next.code || (next.status === 'ready' ? 'READY' : next.status === 'starting' ? 'INITIALIZING' : 'STARTUP_DEPENDENCY_ERROR');
}

const getPort = (): number => {
  const portArgIdx = process.argv.indexOf('--port');
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const val = Number(process.argv[portArgIdx + 1]);
    if (!isNaN(val) && val > 0) return val;
  }
  const isProd =
    process.env.NODE_ENV === 'production' && process.env.FORCE_DEV !== 'true';
  const envPort = Number(process.env.PORT);

  // In production (Cloud Run, Container deployment), strictly honor process.env.PORT (e.g. 8080)
  if (isProd && envPort && !isNaN(envPort) && envPort > 0) {
    return envPort;
  }

  // In development, if not overridden via process.argv, default to 3000 for AI Studio dev runner
  if (!isProd && envPort && envPort !== 8080) {
    return envPort;
  }

  return 3000;
};

const PORT = getPort();
const isProduction =
  process.env.NODE_ENV === 'production' && process.env.FORCE_DEV !== 'true';

// Body Parser with generous limit for biometric templates & bulk batches
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Lightweight built-in gzip compression for API JSON payloads >= 1KB (zero external dependency)
app.use('/api', (req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding) || req.path.endsWith('/events')) {
    next();
    return;
  }
  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    try {
      if (res.headersSent) return origJson(body);
      const serialized = JSON.stringify(body);
      if (typeof serialized !== 'string' || serialized.length < 1024) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(serialized, 'utf-8'), { level: 6 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.vary('Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    } catch {
      return origJson(body);
    }
  }) as any;
  next();
});

// Explicit Trusted-Origin Allowlist for Credentialed CORS
const DEFAULT_TRUSTED_ORIGINS = [
  'https://upward-maroon-snake-73.hostingersite.com',
  'https://teqverse-school-management-software.vercel.app',
  'https://school-management-software-bice.vercel.app',
  'https://teqverse.in',
  'https://www.teqverse.in',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost'
];

function normalizeOriginCandidate(value: string | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'capacitor:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isTrustedOrigin(origin: string | undefined, req?: Request): boolean {
  if (!origin) return false;
  const normalizedOrigin = normalizeOriginCandidate(origin);
  if (!normalizedOrigin) return false;

  try {
    const parsedCheck = new URL(normalizedOrigin);
    if (parsedCheck.hostname.toLowerCase() === 'staging.teqverse.in') {
      return false;
    }
  } catch {
    return false;
  }

  const envList = [
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
    process.env.PUBLIC_APP_URL || '',
    process.env.PUBLIC_APP_ORIGIN || ''
  ]
    .map(o => normalizeOriginCandidate(o))
    .filter((o): o is string => Boolean(o));

  const allowlist = new Set([...DEFAULT_TRUSTED_ORIGINS, ...envList]);
  if (allowlist.has(normalizedOrigin)) {
    return true;
  }

  try {
    const parsedOrigin = new URL(normalizedOrigin);
    const originHost = parsedOrigin.host.toLowerCase();
    const originHostname = parsedOrigin.hostname.toLowerCase();

    // Allow verified HTTPS subdomains of teqverse.in (e.g. app.teqverse.in, portal.teqverse.in)
    if (
      parsedOrigin.protocol === 'https:' &&
      originHostname !== 'staging.teqverse.in' &&
      /^[a-z0-9-]+\.teqverse\.in$/i.test(originHostname)
    ) {
      return true;
    }

    // Always allow true same-origin requests behind reverse proxies (e.g. Hostinger preview or custom domain)
    if (req) {
      const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const forwardedProto = String(req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http'))
        .split(',')[0]
        .trim()
        .toLowerCase();

      if (forwardedHost && originHost === forwardedHost) {
        if (parsedOrigin.protocol === 'https:' || forwardedProto === 'http' || !isProduction) {
          return true;
        }
      }
    }
  } catch {
    return false;
  }

  return false;
}

// CORS & Security Headers
app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.vary('Origin');

  if (origin) {
    if (isTrustedOrigin(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else if (req.method === 'OPTIONS') {
      res.status(403).json({ error: 'CORS Origin Not Allowed', code: 'CORS_ORIGIN_FORBIDDEN' });
      return;
    }
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin, X-Institution-Id, X-Client-Version');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

// ==========================================
// 1. HEALTHCHECK ENDPOINT
// ==========================================
// Public, read-only MCP endpoint for agent discovery. No secrets or account data are exposed.
app.post('/api/mcp', (req: Request, res: Response) => {
  const message = req.body;
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    res.status(400).json({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC request' } });
    return;
  }
  const id = message.id;
  const respond = (result: unknown) => res.type('application/json').json({ jsonrpc: '2.0', id, result });
  const fail = (code: number, text: string) => res.type('application/json').json({ jsonrpc: '2.0', id, error: { code, message: text } });
  if (message.method === 'notifications/initialized' || message.method.startsWith('notifications/')) {
    res.status(202).end();
    return;
  }
  if (message.method === 'initialize') {
    respond({
      protocolVersion: message.params?.protocolVersion || '2025-06-18',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'teqverse-public-info', version: '1.0.0', title: 'TEQVERSE Public Information' }
    });
    return;
  }
  if (message.method === 'ping') { respond({}); return; }
  if (message.method === 'tools/list') {
    respond({ tools: [{
      name: 'get_public_site_info',
      description: 'Get public company and product contact information for TEQVERSE Technologies.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    }] });
    return;
  }
  if (message.method === 'tools/call') {
    if (message.params?.name !== 'get_public_site_info') { fail(-32602, 'Unknown tool'); return; }
    respond({
      content: [{ type: 'text', text: 'TEQVERSE Technologies develops school and institutional software. Product: TEQVERSE School Management ERP. Website: https://teqverse.in/. Email: hello@teqverse.in. Phone: +91 9676142165; +91 7702461336.' }],
      structuredContent: { organization: 'TEQVERSE Technologies', website: 'https://teqverse.in/', product: 'TEQVERSE School Management ERP', email: 'hello@teqverse.in', telephone: ['+91 9676142165', '+91 7702461336'] },
      isError: false
    });
    return;
  }
  fail(-32601, 'Method not found');
});

// Instant liveness probe for Hostinger / container orchestrators (zero DB round-trip).
app.get('/api/health/live', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'alive',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Readiness probe returning HTTP 200 only when startup and PostgreSQL are ready.
app.get('/api/health/ready', async (_req: Request, res: Response) => {
  if (startupStatus === 'failed' && db.engine === 'PostgreSQL' && Date.now() - startupLastAttemptAt >= 15000) {
    void triggerPostgreSQLInitialization();
  }
  const dbHealth = await db.checkHealth();
  const ready = startupStatus === 'ready' && dbHealth.status === 'healthy';
  res.status(ready ? 200 : 503).json({
    ready,
    status: ready ? 'ready' : startupStatus === 'starting' ? 'starting' : 'not_ready',
    startup: { status: startupStatus },
    diagnostics: {
      code: startupDiagnosticCode,
      mode: startupMode,
      initDurationMs: startupDurationMs,
      attempts: startupAttempts,
      warnings: startupWarnings
    },
    database: dbHealth,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health', async (req: Request, res: Response) => {
  if (startupStatus === 'failed' && db.engine === 'PostgreSQL' && Date.now() - startupLastAttemptAt >= 15000) {
    void triggerPostgreSQLInitialization();
  }
  const dbHealth = await db.checkHealth();
  const uptimeSeconds = Math.floor(process.uptime());

  res.json({
    status: startupStatus === 'ready' && dbHealth.status === 'healthy' ? 'healthy' : 'degraded',
    startup: { status: startupStatus },
    startupDiagnostics: {
      code: startupDiagnosticCode,
      mode: startupMode,
      initDurationMs: startupDurationMs,
      attempts: startupAttempts,
      warnings: startupWarnings
    },
    product: 'TEQVERSE School Management ERP — Authoritative Cloud API',
    version: APP_VERSION.versionName,
    versionCode: APP_VERSION.versionCode,
    apiCompatVersion: APP_VERSION.apiCompatVersion,
    schemaVersion: APP_VERSION.schemaVersion,
    sourceCommit: APP_VERSION.sourceCommit,
    buildTimestamp: APP_VERSION.buildTimestamp,
    releaseState: 'RELEASED',
    environment: process.env.NODE_ENV || 'development',
    serverUptimeSeconds: uptimeSeconds,
    timestamp: new Date().toISOString(),
    database: dbHealth,
    capabilities: [
      'MultiTenantIsolation',
      'IdempotentSyncEngine',
      'ImmutableFinancialLedger',
      'BiometricUsbHardware',
      'RbacSecurityEnforcement',
      'PrivateApkDistribution',
      'UnifiedCrossPlatformRelease',
      'PersistentDocumentVault',
      'RealTimeVirtualClassroom'
    ]
  });
});

// Keep the process live while migrations run, but do not allow application API
// requests to use a partially initialized database. Health and public MCP routes
// above remain available so hosting probes can observe startup state.
app.use('/api', (req: Request, res: Response, next: express.NextFunction) => {
  if (startupStatus !== 'ready') {
    // Self-heal automatically if a previous cold-start initialization failed due to a
    // transient Neon wake-up/network error and the retry cooldown has elapsed.
    if (startupStatus === 'failed' && db.engine === 'PostgreSQL' && process.env.IS_TEST !== 'true' && Date.now() - startupLastAttemptAt >= 15000) {
      void triggerPostgreSQLInitialization();
    }
    const starting = startupStatus === 'starting';
    res.setHeader('Retry-After', '5');
    if (req.method === 'GET' && req.path === '/auth/verify-email') {
      const token = String(req.query.token || '').replace(/[^a-fA-F0-9]/g, '').slice(0, 64);
      const retryUrl = token ? '/api/auth/verify-email?token=' + encodeURIComponent(token) : '/';
      const retryMeta = starting ? `<meta http-equiv="refresh" content="5;url=${retryUrl}">` : '';
      const retryMessage = starting
        ? 'Your verification link is safe. This page will retry automatically in 5 seconds. Please keep this page open.'
        : 'The service could not finish starting. Automatic retry is disabled. Please contact TEQVERSE support or try again after the service is repaired.';
      const retryAction = starting ? `<p><a href="${retryUrl}">Try again now</a></p>` : '';
      res.status(503).type('html').send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${retryMeta}<title>TEQVERSE email verification</title></head><body style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#172033"><h2>${starting ? 'TEQVERSE is starting' : 'Verification is temporarily unavailable'}</h2><p>${retryMessage}</p>${retryAction}</body></html>`);
      return;
    }
    res.status(503).json({
      error: starting ? 'Service is starting. Please retry shortly.' : 'Service initialization failed',
      code: starting ? 'SERVICE_STARTING' : 'SERVICE_INITIALIZATION_FAILED',
      diagnosticCode: startupDiagnosticCode,
      retryAfterSeconds: 5
    });
    return;
  }
  next();
});

// ==========================================
// 2. MOUNT API ROUTERS
// ==========================================
app.use('/api/license', licenseRoutes);
app.use('/api/developer-crm', developerCrmRoutes);
app.use('/api/auth', publicRegistrationRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/v1/auth', authRoutes);
// Every authenticated API namespace is centrally license-gated after the public auth routes.
// Signed document download/view URLs are self-authenticating: the document router
// verifies their short-lived HMAC signature. Do not reject them at the global
// bearer-token/license gate before that verification can run. All other /api/v1
// requests remain protected by the central authentication and license middleware.
app.use('/api/v1', (req, res, next) => {
  const isSignedDocumentRead =
    /^\/documents\/[^/]+\/(?:download|view)$/.test(req.path) &&
    typeof req.query.expires === 'string' &&
    typeof req.query.sig === 'string' &&
    req.query.expires.length > 0 &&
    req.query.sig.length > 0;

  if (isSignedDocumentRead) {
    next();
    return;
  }

  authenticateToken(req as any, res, () => licenseVerifier(req as any, res, next));
});
app.use('/api/v1/identity', identityRoutes);
app.use('/api/v1/sync', syncRoutes);
app.use('/api/v1/vpn', vpnRoutes);
app.use('/api/v1/whatsapp', whatsappRoutes);
app.use('/api/whatsapp', authenticateToken, licenseVerifier, whatsappRoutes);
app.use('/api/v1/documents', documentRoutes);
app.use('/api/v1/meetings', meetingRoutes);
app.use('/api/v1/learning', learningRoutes);
app.use('/api/v1/maintenance', maintenanceRoutes);
app.use('/api/v1/ai/search-agent', aiSearchAgentRoutes);
app.use('/api/ai/search-agent', authenticateToken, licenseVerifier, aiSearchAgentRoutes);
app.use('/api/v1/fees/ledger', feeLedgerRoutes);
app.use('/api/v1/fee-ledger', feeLedgerRoutes);
app.use('/api/v1/ocr', ocrRoutes);
app.use('/api/v1/payroll', payrollRoutes);
app.use('/api/v1/portal', portalRoutes);
app.use('/api/v1', erpRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/downloads', downloadRoutes);

// ==========================================
// 3. FULL-STACK FRONTEND MOUNTING
// ==========================================
let notificationSchedulersStarted = false;

function startNotificationSchedulers(): void {
  if (notificationSchedulersStarted) return;
  notificationSchedulersStarted = true;

  const runAttendanceCycle = () => evaluateAttendanceAlerts().then(result => {
    if (result.defaulters.length > 0) {
      console.log(`[Attendance Monitor] Evaluated ${result.defaulters.length} low-attendance scholars; issued ${result.newAlertsIssued} notifications.`);
    }
  }).catch(error => {
    console.warn('[Attendance Monitor] Evaluation failed:', error?.message || error);
  });

  const runFeeReminderCycle = () => evaluatePendingFeeReminders().then(result => {
    if (result.recipientsNotified > 0 || result.duplicatesSkipped > 0) {
      console.log(`[Fee Reminder Monitor] Cycle: ${JSON.stringify(result)}`);
    }
  }).catch(error => {
    console.warn('[Fee Reminder Monitor] Evaluation failed:', error?.message || error);
  });

  // Start only after database migrations and tenant-role initialization are ready.
  void runAttendanceCycle();
  void runFeeReminderCycle();

  const attendanceInterval = setInterval(() => { void runAttendanceCycle(); }, 30 * 60 * 1000);
  attendanceInterval.unref();
  const feeReminderInterval = setInterval(() => { void runFeeReminderCycle(); }, 24 * 60 * 60 * 1000);
  feeReminderInterval.unref();
}

async function startServer() {
  if (!isProduction) {
    // Development mode: Initialize Vite middleware asynchronously so port 3000 binds immediately
    const hmrEnabled =
      process.env.DISABLE_HMR !== 'true' &&
      !process.env.K_SERVICE &&
      process.env.CAPACITOR_DISABLE_HMR !== 'true';

    // Prevent unhandled socket errors when Capacitor or mobile WebViews drop WebSocket upgrades
    httpServer.on('upgrade', (_req, socket) => {
      socket.on('error', () => {
        // Ignore transient WebSocket upgrade/disconnect errors on mobile clients
      });
    });

    const vitePkg = 'vite';
    const viteReadyPromise = import(vitePkg).then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          cors: true,
          hmr: hmrEnabled
            ? {
                server: httpServer,
                overlay: false,
                timeout: 30000
              }
            : false
        },
        appType: 'spa'
      })
    );

    viteReadyPromise
      .then(() => {
        console.log(`[Server] Vite middleware mounted (HMR: ${hmrEnabled ? 'Enabled' : 'Disabled for cloud proxy compatibility'})`);
      })
      .catch((err: any) => {
        console.error('[Server] Vite initialization error:', err);
      });

    app.use(async (req: Request, res: Response, next: express.NextFunction) => {
      if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/downloads')) {
        return next();
      }
      try {
        const vite = await viteReadyPromise;
        vite.middlewares(req, res, async (err?: any) => {
          if (err) return next(err);
          try {
            const url = req.originalUrl;
            const indexPath = path.resolve(process.cwd(), 'index.html');
            let template = fs.readFileSync(indexPath, 'utf-8');
            template = await vite.transformIndexHtml(url, template);
            res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
          } catch (e: any) {
            vite.ssrFixStacktrace(e);
            next(e);
          }
        });
      } catch (e) {
        next(e);
      }
    });
  } else {
    // Production mode: serve static assets and explicit public agent resources.
    // Never turn unknown URLs into index.html: crawlers need truthful HTTP 404 responses.
    const distPath = path.join(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      const publicMarkdown = [
        '# TEQVERSE Technologies',
        '',
        '> TEQVERSE builds school management and institutional software. The TEQVERSE School Management ERP supports school administration workflows including students, attendance, fees, examinations, staff, communication and reporting.',
        '',
        '## Website',
        '- [Homepage](https://teqverse.in/)',
        '- [About TEQVERSE](https://teqverse.in/about.html)',
        '- [Contact TEQVERSE](https://teqverse.in/contact.html)',
        '- [Terms of Use](https://teqverse.in/terms.html)',
        '',
        '## Product',
        '- [TEQVERSE School Management ERP](https://teqverse.in/)',
        '',
        '## Contact',
        '- Email: hello@teqverse.in',
        '- Phone: +91 9676142165',
        '- Phone: +91 7702461336',
        ''
      ].join('\
');

      app.use((req: Request, res: Response, next: express.NextFunction) => {
        if (req.path === '/' ) {
          res.setHeader('Link', '</llms.txt>; rel="describedby", </index.md>; rel="alternate"; type="text/markdown"');
          if ((req.get('accept') || '').toLowerCase().includes('text/markdown')) {
            res.status(200).type('text/markdown; charset=utf-8').send(publicMarkdown);
            return;
          }
        }
        if (req.path === '/index.md') {
          res.status(200).type('text/markdown; charset=utf-8').send(publicMarkdown);
          return;
        }
        next();
      });

      app.get('/.well-known/mcp/server-card.json', (_req: Request, res: Response) => {
        res.type('application/json').json({
          '$schema': 'https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json',
          version: '1.0',
          serverInfo: {
            name: 'teqverse-public-info',
            title: 'TEQVERSE Public Information',
            version: '1.0.0',
            description: 'Read-only public information about TEQVERSE Technologies and its School Management ERP.',
            websiteUrl: 'https://teqverse.in/'
          },
          protocolVersion: '2025-06-18',
          description: 'Read-only public information about TEQVERSE Technologies and its School Management ERP.',
          transport: { type: 'streamable-http', endpoint: '/api/mcp' },
          capabilities: { tools: { listChanged: false } },
          authentication: { required: false, schemes: [] },
          tools: 'dynamic'
        });
      });
      // Keep the HTML shell and service-worker script revalidated so open tabs
      // cannot keep pointing at an obsolete hashed chunk after a deployment.
      // Fingerprinted Vite JS/CSS assets are safe to cache for their full lifetime.
      app.use((req: Request, res: Response, next: express.NextFunction) => {
        const requestPath = req.path;
        if (
          requestPath === '/' ||
          requestPath === '/index.html' ||
          requestPath === '/sw.js' ||
          requestPath === '/registerSW.js' ||
          requestPath === '/manifest.json' ||
          requestPath === '/manifest.webmanifest'
        ) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        } else if (
          requestPath.startsWith('/assets/') &&
          /-[A-Za-z0-9_-]{8,}\.(?:js|css)$/.test(requestPath)
        ) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
        next();
      });

      app.use(express.static(distPath, {
        index: false,
        extensions: ['html'],
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.json' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        }
      }));
      app.get('/', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
      app.use((req: Request, res: Response) => {
        res.status(404).type('text/plain; charset=utf-8').send('404 Not Found');
      });
      console.log('[Server] Serving production static assets from /dist with explicit 404 handling');
    } else {
      app.use((req: Request, res: Response) => {
        res.status(503).send('Production build not found. Run `npm run build` first.');
      });
    }
  }

  const listen = () => httpServer.listen(PORT, '0.0.0.0', () => {
    console.log('================================================================');
    console.log('  TEQVERSE School Management ERP — Authoritative Backend Service');
    console.log(`  Access URL:  http://localhost:${PORT}`);
    console.log(`  Healthcheck: http://localhost:${PORT}/api/health`);
    console.log(`  Database:    ${db.engine}`);
    console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log('================================================================');


  });

  // Hostinger requires the HTTP listener to bind during its startup window.
  // Start listening first; the /api readiness gate above returns 503 until the
  // database schema and license authority have completed initialization.
  listen();

  if (db.engine === 'PostgreSQL') {
    void triggerPostgreSQLInitialization();
  } else {
    startupDurationMs = 0;
    ensureInstitutionRoles()
      .then(result => {
        console.log(`[Role Bootstrap] Ensured tenant roles for ${result.institutions} institution(s); created ${result.rolesCreated} role(s).`);
        startNotificationSchedulers();
      })
      .catch(err => console.error('[Role Bootstrap] Local role initialization failed:', err?.message || err));
  }

  const gracefulShutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}. Starting graceful shutdown...`);
    developerBackupSchedulerStopping = true;
    if (developerBackupInterval) {
      clearInterval(developerBackupInterval);
      developerBackupInterval = null;
    }

    const forcedShutdown = setTimeout(() => {
      console.error('[Server] Forced shutdown timeout reached. Terminating process.');
      process.exit(1);
    }, 65000);
    forcedShutdown.unref();

    httpServer.close(async () => {
      console.log('[Server] HTTP server stopped accepting new connections.');
      try {
        const activeBackupCycle = developerBackupCyclePromise;
        if (activeBackupCycle) {
          console.log('[Developer Backup Scheduler] Waiting for the active tenant backup to finish before closing PostgreSQL.');
          let waitTimer: NodeJS.Timeout | undefined;
          const backupSettled = await Promise.race([
            activeBackupCycle.then(() => true),
            new Promise<boolean>(resolve => { waitTimer = setTimeout(() => resolve(false), 60000); })
          ]);
          if (waitTimer) clearTimeout(waitTimer);
          if (!backupSettled) {
            // Do not close the pool underneath an active backup. The hard
            // shutdown deadline will terminate this process after the grace period.
            console.error('[Developer Backup Scheduler] Active backup exceeded the shutdown grace period; leaving PostgreSQL pool open for process termination.');
            return;
          }
        }
        if (db && typeof db.close === 'function') {
          await db.close();
        }
        await closeMigrationDb();
      } catch (err: any) {
        console.error('[Server] Error while closing database pool:', err.message);
      } finally {
        clearTimeout(forcedShutdown);
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

function startBackgroundSchedulersAfterReady(): void {
  startNotificationSchedulers();
  // Scheduled tenant backups must not run inside the Hostinger web process:
  // its process manager may stop an idle listener while a long snapshot is active.
  // Run them through the dedicated one-shot worker (npm run backup:run) instead.
  // Inline scheduling remains available only as an explicit opt-in for deployments
  // that guarantee a continuously running process.
  if (process.env.TEQVERSE_ENABLE_INLINE_BACKUP_SCHEDULER === 'true') {
    developerBackupSchedulerStopping = false;
    const runDeveloperBackupCycle = async () => {
      if (developerBackupSchedulerStopping) return;
      if (developerBackupCyclePromise) {
        console.log('[Developer Backup Scheduler] Previous cycle is still running; this tick was skipped.');
        return;
      }
      const cycle = (async () => {
        try {
          const result = await runDueDeveloperBackups(() => !developerBackupSchedulerStopping);
          console.log(`[Developer Backup Scheduler] Cycle: ${JSON.stringify(result)}`);
          if (result.failed > 0) {
            console.error(`[Developer Backup Scheduler] ${result.failed} tenant backup(s) failed. Review storage connectivity and tenant backup logs.`);
          }
        } catch (backupError: any) {
          console.error('[Developer Backup Scheduler] Cycle failed:', backupError?.message || backupError);
        }
      })();
      developerBackupCyclePromise = cycle;
      try {
        await cycle;
      } finally {
        if (developerBackupCyclePromise === cycle) developerBackupCyclePromise = null;
      }
    };
    void runDeveloperBackupCycle();
    developerBackupInterval = setInterval(() => { void runDeveloperBackupCycle(); }, 5 * 60 * 1000);
    developerBackupInterval.unref();
    console.log('[Developer Backup Scheduler] Inline mode explicitly enabled.');
  } else {
    console.log('[Developer Backup Scheduler] Inline mode disabled; use the dedicated backup worker via Hostinger Cron Jobs.');
  }
}

async function triggerPostgreSQLInitialization(): Promise<void> {
  if (activeStartupPromise) return activeStartupPromise;
  const initStart = Date.now();
  startupStatus = 'starting';
  startupDiagnosticCode = 'INITIALIZING';
  startupLastAttemptAt = Date.now();

  activeStartupPromise = (async () => {
    let lastErr: any = null;
    const hasMigrationUrl = Boolean(String(process.env.MIGRATION_DATABASE_URL || '').trim());
    const isProdRuntime = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      startupAttempts += 1;
      try {
        const warmup = await db.warmPool();
        if (!warmup.ok) {
          const warmupErr: any = new Error(`Database warmup failed: ${warmup.error || 'connection unavailable'}`);
          if (warmup.code) warmupErr.code = warmup.code;
          throw warmupErr;
        }

        // Production runtime without privileged MIGRATION_DATABASE_URL:
        // Verify required runtime tables already exist via read-only lookup on DATABASE_URL
        // so already-migrated Hostinger deployments never fail with "Service initialization failed".
        if (isProdRuntime && !hasMigrationUrl) {
          const schemaCheck = await db.checkRuntimeSchemaReady();
          if (!schemaCheck.ready) {
            throw new Error(
              `MIGRATION_DATABASE_URL is required in production because required tables are missing: ${schemaCheck.missingTables.join(', ')}`
            );
          }
          startupMode = 'existing_schema_verified';
          startupWarnings = ['MIGRATION_DATABASE_URL_NOT_SET_USING_EXISTING_VERIFIED_SCHEMA'];
          startupDurationMs = Date.now() - initStart;
          startupStatus = 'ready';
          startupDiagnosticCode = 'READY_EXISTING_SCHEMA';
          console.log(`[Startup] Verified existing PostgreSQL schema in ${startupDurationMs}ms (runtime-only credentials).`);

          // Non-blocking background role bootstrap so login is never delayed
          void ensureInstitutionRoles()
            .then(roleBootstrap => {
              console.log(`[Role Bootstrap] Ensured tenant roles for ${roleBootstrap.institutions} institution(s); created ${roleBootstrap.rolesCreated} role(s).`);
            })
            .catch(err => {
              console.warn('[Role Bootstrap] Background role check warning:', err?.message || err);
            });
          startBackgroundSchedulersAfterReady();
          return;
        }

        // Standard migration + schema reconciliation path (privileged migration URL or dev/test)
        await runMigrations(true);
        const roleBootstrap = await ensureInstitutionRoles();
        console.log(`[Role Bootstrap] Ensured tenant roles for ${roleBootstrap.institutions} institution(s); created ${roleBootstrap.rolesCreated} role(s).`);
        await ensureLicenseSchema();
        try {
          await ensurePlatformDataProtectionSchema();
        } catch (protectionErr: any) {
          // If optional trigger reconciliation encounters a non-fatal privilege error on an
          // already-initialized schema, log a warning rather than blocking every school login.
          if (protectionErr?.code === '42501') {
            startupWarnings = [...startupWarnings, 'DATA_PROTECTION_TRIGGER_PRIVILEGE_WARNING'];
            console.warn('[Startup Warning] Platform data protection trigger reconciliation skipped due to role privilege:', protectionErr.message);
          } else {
            throw protectionErr;
          }
        }

        startupMode = 'full_migration';
        startupDurationMs = Date.now() - initStart;
        startupStatus = 'ready';
        startupDiagnosticCode = 'READY';
        console.log(`[Startup] Database schema and license authority are ready in ${startupDurationMs}ms.`);
        startBackgroundSchedulersAfterReady();
        return;
      } catch (err: any) {
        lastErr = err;
        startupDiagnosticCode = classifySafeStartupErrorCode(err);
        console.error(`[Startup Attempt ${attempt}/3 Failed] (${startupDiagnosticCode}):`, err?.message || err);
        if (attempt < 3) {
          await new Promise(resolve => setTimeout(resolve, attempt * 1500));
        }
      }
    }

    startupStatus = 'failed';
    startupDurationMs = Date.now() - initStart;
    startupDiagnosticCode = classifySafeStartupErrorCode(lastErr);
    console.error('[Startup Migration / License Schema Failure]:', lastErr?.message || lastErr);
    console.error(`[Startup] HTTP listener remains available; application APIs stay gated (${startupDiagnosticCode}) until recovery succeeds.`);
  })().finally(() => {
    activeStartupPromise = null;
  });

  return activeStartupPromise;
}

if (!process.env.VERCEL && !process.env.VERCEL_ENV && !process.env.AWS_LAMBDA_FUNCTION_NAME && !process.env.IS_SERVERLESS && !process.env.IS_TEST) {
  startServer().catch(err => {
    console.error('[Server Fatal Error]:', err);
    process.exit(1);
  });
}

export { app };
export default app;
