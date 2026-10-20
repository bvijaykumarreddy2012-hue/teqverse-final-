async function smokeTestApiBundle() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — Live API Bundle Smoke Test');
  console.log('========================================================================\n');

  try {
    const { default: handler } = await import('../api/index.js');
    if (typeof handler !== 'function') {
      throw new Error('Default export from api/index.js is not a function');
    }

    console.log('  ✓ [PASS] Successfully loaded api/index.js as native ES Module.');

    const result = await new Promise((resolve, reject) => {
      let capturedStatus = 200;
      let capturedBody = null;
      let capturedHeaders = {};

      const timeout = setTimeout(() => {
        reject(new Error('Timeout waiting for Express /api/health response'));
      }, 10000);

      const finish = () => {
        clearTimeout(timeout);
        resolve({ status: capturedStatus, body: capturedBody });
      };

      const mockReq = {
        url: '/api/health',
        method: 'GET',
        headers: { host: 'localhost' }
      };

      const mockRes = {
        statusCode: 200,
        setHeader(k, v) { capturedHeaders[k] = v; return this; },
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
        }
      };

      try {
        handler(mockReq, mockRes).catch(reject);
      } catch (err) {
        reject(err);
      }
    });

    if (result.status !== 200) {
      throw new Error(`Expected HTTP 200 from /api/health, got HTTP ${result.status}`);
    }

    if (!result.body || typeof result.body !== 'object') {
      throw new Error(`Invalid response body: ${JSON.stringify(result.body)}`);
    }

    console.log(`  ✓ [PASS] /api/health returned HTTP 200.`);
    console.log(`         - API Status:     ${result.body.status}`);
    console.log(`         - Database Engine: ${result.body.database?.engine}`);
    console.log(`         - Database Status: ${result.body.database?.status}`);
    console.log(`         - Latency:         ${result.body.database?.latencyMs}ms`);

    if (result.body.database?.engine !== 'PostgreSQL') {
      throw new Error(`Database engine is '${result.body.database?.engine}', expected 'PostgreSQL'`);
    }

    if (result.body.database?.status !== 'healthy') {
      throw new Error(`Database status is '${result.body.database?.status}', expected 'healthy'`);
    }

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
