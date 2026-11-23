import './utils/serverlessPolyfills';
import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { db } from './db/connection';
import authRoutes from './routes/authRoutes';
import licenseRoutes from './routes/licenseRoutes';
import syncRoutes from './routes/syncRoutes';
import erpRoutes from './routes/erpRoutes';
import identityRoutes from './routes/identityRoutes';
import downloadRoutes from './routes/downloadRoutes';
import vpnRoutes from './routes/vpnRoutes';
import whatsappRoutes from './routes/whatsappRoutes';
import documentRoutes from './routes/documentRoutes';
import meetingRoutes from './routes/meetingRoutes';
import ocrRoutes from './routes/ocrRoutes';
import aiSearchAgentRoutes from './routes/aiSearchAgentRoutes';
import { runMigrations } from './db/migrate';
import { APP_VERSION } from '../src/version';
import { evaluateAttendanceAlerts } from './services/attendanceAlertService';
import { authenticateToken } from './middleware/auth';
import licenseVerifier from './middleware/licenseVerifier';
import { ensureLicenseSchema } from './services/licenseAuthority';

dotenv.config();

const app = express();
const httpServer = http.createServer(app);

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

// Explicit Trusted-Origin Allowlist for Credentialed CORS
const DEFAULT_TRUSTED_ORIGINS = [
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

function isTrustedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
  const allowlist = new Set([...DEFAULT_TRUSTED_ORIGINS, ...envOrigins]);
  return allowlist.has(origin);
}

// CORS & Security Headers
app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');

  if (origin) {
    if (isTrustedOrigin(origin)) {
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

app.get('/api/health', async (req: Request, res: Response) => {
  const dbHealth = await db.checkHealth();
  const uptimeSeconds = Math.floor(process.uptime());

  res.json({
    status: dbHealth.status === 'healthy' ? 'healthy' : 'degraded',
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

// ==========================================
// 2. MOUNT API ROUTERS
// ==========================================
app.use('/api/license', licenseRoutes);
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
app.use('/api/v1/ocr', ocrRoutes);
app.use('/api/v1/ai/search-agent', aiSearchAgentRoutes);
app.use('/api/ai/search-agent', authenticateToken, licenseVerifier, aiSearchAgentRoutes);
app.use('/api/v1', erpRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/downloads', downloadRoutes);

// ==========================================
// 3. FULL-STACK FRONTEND MOUNTING
// ==========================================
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
      ].join('\\n');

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
      app.use(express.static(distPath, { index: false, extensions: ['html'] }));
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log('================================================================');
    console.log('  TEQVERSE School Management ERP — Authoritative Backend Service');
    console.log(`  Access URL:  http://localhost:${PORT}`);
    console.log(`  Healthcheck: http://localhost:${PORT}/api/health`);
    console.log(`  Database:    ${db.engine}`);
    console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log('================================================================');

    if (db.engine === 'PostgreSQL') {
      runMigrations(true).then(async () => {
        await ensureLicenseSchema();
      }).catch((err: any) => {
        console.warn('[Startup Migration / License Schema Warning]:', err.message);
      });
    }

    // Start background attendance deficit check (alerts admin for scholars under 75% threshold)
    setTimeout(() => {
      evaluateAttendanceAlerts().then(res => {
        if (res.defaulters.length > 0) {
          console.log(`[Attendance Monitor] Alert: ${res.defaulters.length} scholars found with <75% attendance. Issued ${res.newAlertsIssued} notifications.`);
        }
      }).catch(err => {
        console.warn('[Attendance Monitor] Initial check error:', err.message);
      });
    }, 10000).unref();

    // Recurring background evaluation every 30 minutes
    const monitorInterval = setInterval(() => {
      evaluateAttendanceAlerts().catch(err => {
        console.warn('[Attendance Monitor] Periodic check error:', err.message);
      });
    }, 30 * 60 * 1000);
    monitorInterval.unref();
  });

  const gracefulShutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}. Starting graceful shutdown...`);
    httpServer.close(async () => {
      console.log('[Server] HTTP server stopped accepting new connections.');
      try {
        if (db && typeof db.close === 'function') {
          await db.close();
        }
      } catch (err: any) {
        console.error('[Server] Error while closing database pool:', err.message);
      }
      process.exit(0);
    });

    setTimeout(() => {
      console.error('[Server] Forced shutdown timeout reached. Terminating process.');
      process.exit(1);
    }, 8000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

if (!process.env.VERCEL && !process.env.VERCEL_ENV && !process.env.AWS_LAMBDA_FUNCTION_NAME && !process.env.IS_SERVERLESS && !process.env.IS_TEST) {
  startServer().catch(err => {
    console.error('[Server Fatal Error]:', err);
    process.exit(1);
  });
}

export { app };
export default app;
