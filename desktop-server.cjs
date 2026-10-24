const http = require('http');
const path = require('path');
const fs = require('fs');

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.join(__dirname, 'dist');
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.apk': 'application/vnd.android.package-archive',
  '.exe': 'application/octet-stream',
  '.zip': 'application/zip'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // Global CORS preflight support
  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    res.end();
    return;
  }

  if (urlPath === '/api/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      status: 'healthy',
      server: 'running',
      product: 'TEQVERSE School Management ERP — Standalone Desktop Server',
      version: '1.0.1',
      environment: 'desktop-offline-capable',
      timestamp: new Date().toISOString(),
      database: {
        status: 'unverified_local_offline_mode',
        engine: 'LocalOutbox/LocalStorage',
        note: 'Authoritative PostgreSQL database status requires active cloud API connection'
      }
    }));
    return;
  }

  // Truthful sync status for standalone desktop server
  if (urlPath === '/api/sync/status' || urlPath === '/api/v1/sync/status') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      online: false,
      cloudReachable: false,
      mode: 'local-offline',
      syncEngine: 'LocalOutbox',
      status: 'OFFLINE_STANDALONE',
      engine: 'LocalStorage/IndexedDB',
      authoritativeCloudSyncEnabled: false,
      totalCommittedOperations: 0,
      pendingConflictsCount: 0,
      note: 'Local desktop standalone server operating offline. Authoritative synchronization requires active cloud backend connection.',
      serverTime: new Date().toISOString()
    }));
    return;
  }

  if (urlPath === '/api/v1/sync/push' || urlPath === '/api/sync/push') {
    res.writeHead(503, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      error: 'Standalone desktop server is operating offline. Outbox mutations must remain pending until connected to authoritative cloud backend.',
      code: 'STANDALONE_OFFLINE_MODE',
      committed: 0,
      rejected: 0,
      conflicts: []
    }));
    return;
  }

  if (urlPath === '/api/v1/sync/pull' || urlPath === '/api/sync/pull') {
    res.writeHead(503, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      error: 'Standalone desktop server cannot pull cloud deltas offline.',
      code: 'STANDALONE_OFFLINE_MODE',
      changes: []
    }));
    return;
  }

  if (urlPath === '/api/vpn/status') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      status: 'INACTIVE',
      tunnel: 'NONE',
      note: 'No VPN tunnel configured in local standalone mode'
    }));
    return;
  }

  if (urlPath === '/api/local/state') {
    const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Local');
    const teqverseDir = path.join(localAppData, 'TEQVERSE');
    const localDbPath = path.join(teqverseDir, 'local-erp-db.json');

    if (req.method === 'GET') {
      try {
        if (fs.existsSync(localDbPath)) {
          const raw = fs.readFileSync(localDbPath, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(raw);
          return;
        }
      } catch (e) {
        // Fallback
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(JSON.stringify({ initialized: false, students: [], timestamp: new Date().toISOString() }));
      return;
    }

    if (req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        try {
          if (!fs.existsSync(teqverseDir)) {
            fs.mkdirSync(teqverseDir, { recursive: true });
          }
          fs.writeFileSync(localDbPath, body, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(JSON.stringify({ success: true, engine: 'LocalJSON' }));
        } catch (err) {
          res.writeHead(500, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(JSON.stringify({ error: 'Failed to write local state', code: 'DISK_WRITE_FAILED' }));
        }
      });
      return;
    }
  }

  // Intercept any unhandled /api/* routes so they do not fall back to serving index.html
  if (urlPath.startsWith('/api/')) {
    res.writeHead(404, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      error: 'Endpoint not implemented on standalone local desktop server',
      code: 'DESKTOP_ENDPOINT_NOT_FOUND',
      path: urlPath
    }));
    return;
  }

  const safeRelPath = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.(\/|\\|$))+/, '');
  const candidatePaths = [
    path.join(DIST_DIR, safeRelPath),
    path.join(PUBLIC_DIR, safeRelPath)
  ];

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff'
      });
      fs.createReadStream(candidate).pipe(res);
      return;
    }
  }

  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(indexHtml).pipe(res);
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html>
<html>
  <head>
    <title>TEQVERSE School Management ERP</title>
    <style>
      body { font-family: sans-serif; background: #0b1329; color: #fff; padding: 40px; text-align: center; }
      h1 { color: #38bdf8; font-size: 28px; }
      p { font-size: 16px; color: #94a3b8; }
      code { background: #1e293b; padding: 4px 8px; border-radius: 4px; color: #f59e0b; }
    </style>
  </head>
  <body>
    <h1>TEQVERSE School Management ERP</h1>
    <p>Please compile the production build first by running: <code>npm run build</code> or <code>BUILD_CLIENT.cmd</code></p>
    <p>Then restart this server or launch the desktop application.</p>
  </body>
</html>`);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('================================================================');
  console.log('  TEQVERSE School Management ERP - Standalone Desktop Server');
  console.log('  Official Website: https://teqverse.in');
  console.log(`  Local Access: http://localhost:${PORT}`);
  console.log('================================================================');
});
