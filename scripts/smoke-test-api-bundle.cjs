const fs = require('fs');
const path = require('path');
const os = require('os');
const { pathToFileURL } = require('url');

async function invokeHandler(handler, { url, method = 'GET', headers = {}, body = undefined }) {
  return new Promise((resolve, reject) => {
    let capturedStatus = 200;
    let capturedBody = null;
    let capturedHeaders = {};

    const timeout = setTimeout(() => {
      reject(new Error(`Timeout waiting for Express ${method} ${url} response`));
    }, 10000);

    const finish = () => {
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
        if (event === 'data' && body) {
          cb(Buffer.from(JSON.stringify(body)));
        }
        if (event === 'end') {
          cb();
        }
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
      handler(mockReq, mockRes).catch(reject);
    } catch (err) {
      reject(err);
    }
  });
}

async function smokeTestApiBundle() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — Live API Bundle Smoke Test (Isolated Serverless Mode)');
  console.log('========================================================================\n');

  try {
    // Copy api/index.js to an isolated /tmp directory with no node_modules to simulate Vercel serverless container
    const isolatedDir = path.join(os.tmpdir(), 'teqverse-vercel-smoke-test');
    fs.mkdirSync(path.join(isolatedDir, 'api'), { recursive: true });
    fs.copyFileSync(path.resolve(__dirname, '..', 'api', 'index.js'), path.join(isolatedDir, 'api', 'index.js'));
    fs.writeFileSync(path.join(isolatedDir, 'package.json'), JSON.stringify({ type: 'module' }));

    const isolatedHandlerPath = path.join(isolatedDir, 'api', 'index.js');
    const { default: handler } = await import(pathToFileURL(isolatedHandlerPath).href);
    if (typeof handler !== 'function') {
      throw new Error('Default export from api/index.js is not a function');
    }

    console.log('  ✓ [PASS] Successfully loaded api/index.js in isolated serverless container (zero native canvas dependencies).');

    // 1. Test /api/health
    const healthRes = await invokeHandler(handler, { url: '/api/health', method: 'GET' });
    if (healthRes.status !== 200) {
      throw new Error(`Expected HTTP 200 from /api/health, got HTTP ${healthRes.status}`);
    }

    if (!healthRes.body || typeof healthRes.body !== 'object') {
      throw new Error(`Invalid response body: ${JSON.stringify(healthRes.body)}`);
    }

    console.log(`  ✓ [PASS] /api/health returned HTTP 200.`);
    console.log(`         - API Status:      ${healthRes.body.status}`);
    console.log(`         - Database Engine: ${healthRes.body.database?.engine}`);
    console.log(`         - Database Status: ${healthRes.body.database?.status}`);
    console.log(`         - Latency:         ${healthRes.body.database?.latencyMs}ms`);

    if (healthRes.body.database?.engine !== 'PostgreSQL') {
      throw new Error(`Database engine is '${healthRes.body.database?.engine}', expected 'PostgreSQL'`);
    }

    if (healthRes.body.database?.status !== 'healthy') {
      throw new Error(`Database status is '${healthRes.body.database?.status}', expected 'healthy'`);
    }

    // 2. Test /api/auth/login (Invalid credentials -> 401 & cold-start bootstrap timing)
    const loginStart = Date.now();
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
    const loginElapsedMs = Date.now() - loginStart;

    if (invalidLoginRes.status !== 401) {
      throw new Error(`Expected HTTP 401 from invalid /api/auth/login, got HTTP ${invalidLoginRes.status}`);
    }
    console.log(`  ✓ [PASS] /api/auth/login (invalid credentials) returned HTTP 401 in ${loginElapsedMs}ms.`);

    console.log('\n========================================================================');
    console.log('  SMOKE TEST PASSED: api/index.js is production-ready for Vercel');
    console.log('========================================================================\n');
    process.exit(0);

  } catch (err) {
    console.error('\n  ✗ [FAIL] Smoke test failed:', err.message);
    process.exit(1);
  }
}

smokeTestApiBundle();

