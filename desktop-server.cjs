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

  if (urlPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      status: 'healthy',
      product: 'TEQVERSE School Management ERP — Standalone Desktop Server',
      version: '1.0.0',
      environment: 'desktop-offline-capable',
      timestamp: new Date().toISOString(),
      database: { status: 'healthy', engine: 'LocalPersistence', latencyMs: 1 }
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
