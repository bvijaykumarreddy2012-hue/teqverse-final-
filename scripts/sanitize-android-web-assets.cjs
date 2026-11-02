const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const assetIndexPath = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'public', 'index.html');

function sanitizeIndexHtml(html) {
  const original = html;
  const patterns = [
    /<script[^>]*id=["']vite-plugin-pwa:register-sw["'][^>]*>[\s\S]*?<\/script>/gi,
    /<script[^>]*id=["']vite-plugin-pwa:register-sw["'][^>]*\/>/gi,
    /<script[^>]*src=["'][^"']*\/@vite\/client[^"']*["'][^>]*><\/script>/gi,
    /<script[^>]*src=["'][^"']*\/@react-refresh[^"']*["'][^>]*><\/script>/gi,
    /<script[^>]*type=["']module["'][^>]*>.*?\/\*.*?vite.*?\*\/.*?<\/script>/gi,
  ];

  for (const pattern of patterns) {
    html = html.replace(pattern, '');
  }

  return html;
}

if (!fs.existsSync(assetIndexPath)) {
  console.log('[Android assets sanitize] No android asset index to sanitize.');
  process.exit(0);
}

const originalHtml = fs.readFileSync(assetIndexPath, 'utf8');
const cleanedHtml = sanitizeIndexHtml(originalHtml);

if (cleanedHtml !== originalHtml) {
  fs.writeFileSync(assetIndexPath, cleanedHtml, 'utf8');
  console.log('[Android assets sanitize] Removed dev/PWA registration scripts from android assets/public/index.html');
} else {
  console.log('[Android assets sanitize] Assets already match the canonical production index.html');
}
