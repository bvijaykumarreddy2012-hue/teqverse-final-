const fs = require('fs');
const path = require('path');
const os = require('os');
const { pathToFileURL } = require('url');

const INTEGRATION_MODE = process.env.TEQVERSE_API_INTEGRATION === '1';

async function invokeHandler(handler, { url, method = 'GET', headers = {}, body = undefined }) {
  return new Promise((resolve, reject) => {
    let capturedStatus = 200;
    let capturedBody = null;
    let capturedHeaders = {};
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Timeout waiting for Express ${method} ${url} response`));
      }
    }, 10000);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve({ status: capturedStatus, body: capturedBody, headers: capturedHeaders });
    };

    const mockReq = {
      url,
      originalUrl: url,
      method,
      headers: { host: 'localhost', ...headers },
      body: body || {},
      on(event, cb) {
        if (event === 'data' && body) cb(Buffer.from(JSON.stringify(body)));
        if (event === 'end') cb();
        return this;
      }
    };

    const mockRes = {
      statusCode: 200,
      setHeader(k, v) { capturedHeaders[k] = v; return this; },
      getHeader(k) { return capturedHeaders[k]; },
      set(k, v) { capturedHeaders[k] = v; return this; },
      status(code) { capturedStatus = code; this.statusCode = code; return this; },
      json(data) { capturedBody = data; finish(); return this; },
      send(data) {
        if (!capturedBody) {
          try { capturedBody = JSON.parse(data); } catch { capturedBody = data; }
        }
        finish();
        return this;
      },
      end(data) {
        if (data && !capturedBody) {
          try { capturedBody = JSON.parse(data); } catch { capturedBody = data; }
        }
        finish();
        return this;
      }
    };

    try {
      Promise.resolve(handler(mockReq, mockRes)).catch(err => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      });
    } catch (err) {
      settled = true;
      clearTimeout(timeout);
      reject(err);
    }
  });
}

async function smokeTestApiBundle() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — Isolated Vercel Serverless API Bundle Smoke Test');
  console.log('========================================================================\n');

  try {
    // The bundled serverless entrypoint correctly rejects production startup without a
    // PostgreSQL URL. Build verification must not require production secrets or contact a DB.
    // This syntactically valid, loopback-only URL is test-process-only and is never persisted.
    if (!INTEGRATION_MODE) {
      // Ignore any Vercel placeholder/production DATABASE_URL during build-only verification.
      // This value exists only in this child process; no connection is opened in build mode.
      process.env.DATABASE_URL = 'postgresql://build_smoke:build_smoke@127.0.0.1:5432/teqverse_build_smoke';
    }

    if (INTEGRATION_MODE && !/^postgres(?:ql)?:\/\//i.test(String(process.env.DATABASE_URL || ''))) {
      throw new Error('TEQVERSE_API_INTEGRATION=1 requires an isolated test PostgreSQL DATABASE_URL.');
    }

    const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teqverse-vercel-smoke-'));
    try {
      fs.mkdirSync(path.join(isolatedDir, 'api'), { recursive: true });
      fs.copyFileSync(path.resolve(__dirname, '..', 'api', 'index.js'), path.join(isolatedDir, 'api', 'index.js'));
      fs.writeFileSync(path.join(isolatedDir, 'package.json'), JSON.stringify({ type: 'module' }));

      const isolatedHandlerPath = path.join(isolatedDir, 'api', 'index.js');
      const { default: handler } = await import(pathToFileURL(isolatedHandlerPath).href);
      if (typeof handler !== 'function') {
        throw new Error('Default export from api/index.js is not a function');
      }

      console.log('  ✓ [PASS] api/index.js loads in an isolated serverless container.');
      console.log('  ✓ [PASS] Default export is a callable serverless handler.');

      if (!INTEGRATION_MODE) {
        console.log('  ✓ [PASS] Build smoke mode made no HTTP requests and did not connect to PostgreSQL.');
        console.log('\n  BUILD SMOKE TEST PASSED: bundle import is valid without production secrets.');
      } else {
        // Integration mode is opt-in and must target a dedicated disposable test database.
        // Calling the handler can run migrations/bootstrap, so it is never enabled by a build.
        const healthRes = await invokeHandler(handler, { url: '/api/health', method: 'GET' });
      if (healthRes.status !== 200) {
        throw new Error(`Expected HTTP 200 from /api/health, got HTTP ${healthRes.status}`);
      }
      if (!healthRes.body || typeof healthRes.body !== 'object') {
        throw new Error(`Invalid response body: ${JSON.stringify(healthRes.body)}`);
      }
      if (healthRes.body.database?.engine !== 'PostgreSQL') {
        throw new Error(`Database engine is '${healthRes.body.database?.engine}', expected 'PostgreSQL'`);
      }
      if (healthRes.body.database?.status !== 'healthy') {
        throw new Error(`Database status is '${healthRes.body.database?.status}', expected 'healthy'`);
      }
      console.log('  ✓ [PASS] /api/health returned HTTP 200 with healthy PostgreSQL.');

      const invalidLoginRes = await invokeHandler(handler, {
        url: '/api/auth/login',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: {
          identifier: 'smoke_test_invalid_user',
          password: 'wrong-password-check',
          institutionCode: 'TV-SCH-2026'
        }
      });
      if (invalidLoginRes.status !== 401) {
        throw new Error(`Expected HTTP 401 from invalid /api/auth/login, got HTTP ${invalidLoginRes.status}`);
      }
      console.log('  ✓ [PASS] Invalid /api/auth/login credentials returned HTTP 401.');
      console.log('\n  API INTEGRATION TEST PASSED.');
      }
    } finally {
      fs.rmSync(isolatedDir, { recursive: true, force: true });
    }

    // The imported server bundle may create pools or other handles during module loading.
    // This is a standalone build-verification process, so exit after cleanup to avoid
    // Vercel waiting indefinitely after the smoke test has already passed.
    process.exit(0);
  } catch (err) {
    console.error('\n  ✗ [FAIL] API bundle smoke test failed:', err.message);
    process.exit(1);
  }
}

smokeTestApiBundle();
