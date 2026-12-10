const fs = require('fs');
const path = require('path');

function verifyDist() {
  const distDir = path.join(process.cwd(), 'dist');
  if (!fs.existsSync(distDir)) {
    console.log('[VerifyDist] dist directory not found.');
    return;
  }

  const badPatterns = ['/@vite/client', '/@react-refresh'];
  let found = false;

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && /\.(js|html|mjs)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        for (const pattern of badPatterns) {
          if (content.includes(pattern)) {
            console.error(`[VerifyDist ERROR] Discovered dev-mode asset reference "${pattern}" in ${fullPath}`);
            found = true;
          }
        }
      }
    }
  }

  const requiredAssets = [
    'index.html',
    'sw.js',
    'apple-touch-icon.png',
    'manifest.json',
    'robots.txt',
    'sitemap.xml',
    'favicon.ico',
    'pwa-192x192.png',
    'pwa-512x512.png'
  ];
  const missingAssets = requiredAssets.filter(
    (relPath) => !fs.existsSync(path.join(distDir, relPath))
  );
  if (missingAssets.length > 0) {
    console.error(`[VerifyDist ERROR] Missing required production assets in dist/: ${missingAssets.join(', ')}`);
    process.exit(1);
  }

  walk(distDir);
  if (found) {
    console.error('[VerifyDist] Found dev-mode HMR references in production build! Removing/aborting.');
    process.exit(1);
  } else {
    console.log('[VerifyDist SUCCESS] Verified: dist/ contains all required static assets (including sw.js and apple-touch-icon.png) and zero dev HMR references.');
  }
}

verifyDist();
