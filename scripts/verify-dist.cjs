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

  walk(distDir);
  if (found) {
    console.error('[VerifyDist] Found dev-mode HMR references in production build! Removing/aborting.');
    process.exit(1);
  } else {
    console.log('[VerifyDist SUCCESS] Verified: dist/ contains zero references to /@vite/client or /@react-refresh.');
  }
}

verifyDist();
