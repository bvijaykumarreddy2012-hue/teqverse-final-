import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

process.env.VITE_CONFIG_NATIVE_IGNORE_WARNING = 'true';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isTsxRunning =
  process.execArgv.some(a => a.includes('tsx')) ||
  process.env.__BOOTSTRAPPED_WITH_TSX === '1' ||
  process.env.npm_lifecycle_event === 'dev';
const bundledMjsPath = path.join(__dirname, 'dist-server', 'server.mjs');
const bundledJsPath = path.join(__dirname, 'dist-server', 'server.js');

async function startServer() {
  if (isTsxRunning) {
    // Running in tsx (e.g. `npm run dev`) -> run live TypeScript app directly
    await import('./server/serverApp.ts');
  } else if (fs.existsSync(bundledMjsPath)) {
    // Running in production Node.js (`npm start`) -> run pre-bundled production server
    await import(pathToFileURL(bundledMjsPath).href);
  } else if (fs.existsSync(bundledJsPath)) {
    await import(pathToFileURL(bundledJsPath).href);
  } else {
    // Fallback: bootstrap using tsx loader
    process.env.__BOOTSTRAPPED_WITH_TSX = '1';
    const child = spawn(process.execPath, ['--import', 'tsx', __filename, ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: process.env,
    });
    child.on('exit', (code, signal) => {
      if (signal) {
        process.kill(process.pid, signal);
      } else {
        process.exit(code ?? 0);
      }
    });
  }
}

startServer().catch(err => {
  console.error('[Bootstrap Error]:', err);
  process.exit(1);
});
