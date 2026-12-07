import { strict as assert } from 'assert';
import http from 'http';

console.log('========================================================================');
console.log('  TEQVERSE ERP — End-to-End Authentication & Cloud Sync Test Suite');
console.log('========================================================================\n');

async function runTests() {
  const { default: handler } = await import('../api/index.js');
  assert.equal(typeof handler, 'function', 'api/index.js must export a handler function');

  // Helper to dispatch mock request to the built serverless bundle
  function dispatch(options: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: any;
  }): Promise<{ status: number; headers: Record<string, string>; body: any }> {
    return new Promise((resolve, reject) => {
      let capturedStatus = 200;
      const capturedHeaders: Record<string, string> = {};
      let capturedBody: any = null;

      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for response from ${options.method || 'GET'} ${options.url}`));
      }, 8000);

      const finish = () => {
        clearTimeout(timer);
        resolve({ status: capturedStatus, headers: capturedHeaders, body: capturedBody });
      };

      const mockReq: any = {
        url: options.url,
        originalUrl: options.url,
        method: options.method || 'GET',
        headers: {
          host: 'localhost',
          'content-type': 'application/json',
          ...(options.headers || {})
        },
        body: options.body || {}
      };

      const mockRes: any = {
        statusCode: 200,
        setHeader(k: string, v: string) { capturedHeaders[k.toLowerCase()] = v; return this; },
        set(k: string, v: string) { capturedHeaders[k.toLowerCase()] = v; return this; },
        status(code: number) { capturedStatus = code; this.statusCode = code; return this; },
        json(data: any) { capturedBody = data; finish(); return this; },
        send(data: any) {
          if (!capturedBody) {
            try { capturedBody = JSON.parse(data); } catch { capturedBody = data; }
          }
          finish();
          return this;
        },
        end(data: any) {
          if (data && !capturedBody) {
            try { capturedBody = JSON.parse(data); } catch { capturedBody = data; }
          }
          finish();
        }
      };

      handler(mockReq, mockRes).catch((err: any) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  // 1. Health Probe
  const healthRes = await dispatch({ url: '/api/health' });
  assert.equal(healthRes.status, 200, 'Health endpoint should return 200');
  // This suite runs with isolated LocalPersistence in CI, not a production PostgreSQL
  // connection. The expected status is therefore degraded until cloud DB is configured.
  assert.ok(
    ['healthy', 'degraded'].includes(healthRes.body.status),
    `Health endpoint should report healthy or degraded, received: ${healthRes.body.status}`
  );
  assert.equal(
    healthRes.body.database?.engine,
    'LocalPersistence',
    'This isolated E2E suite must use LocalPersistence and must not connect to production data'
  );
  console.log(`  ✓ [PASS] Test 1: GET /api/health returned HTTP 200 (Status: ${healthRes.body.status}; Engine: ${healthRes.body.database?.engine})`);

  // 2. Unauthorized Sync Pull -> Expect 401
  const unauthPull = await dispatch({ url: '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z' });
  assert.equal(unauthPull.status, 401, 'Unauthenticated sync pull must return 401');
  assert.equal(unauthPull.body.code, 'AUTH_REQUIRED');
  console.log('  ✓ [PASS] Test 2: Unauthenticated GET /api/v1/sync/pull correctly rejected with HTTP 401 (AUTH_REQUIRED)');

  // 3. Unauthorized Sync Push -> Expect 401
  const unauthPush = await dispatch({
    url: '/api/v1/sync/push',
    method: 'POST',
    body: { operations: [] }
  });
  assert.equal(unauthPush.status, 401, 'Unauthenticated sync push must return 401');
  assert.equal(unauthPush.body.code, 'AUTH_REQUIRED');
  console.log('  ✓ [PASS] Test 3: Unauthenticated POST /api/v1/sync/push correctly rejected with HTTP 401 (AUTH_REQUIRED)');

  // 4. Invalid Login -> Expect 401
  const badLogin = await dispatch({
    url: '/api/auth/login',
    method: 'POST',
    body: { username: 'admin', password: 'WrongPassword999!' }
  });
  assert.equal(badLogin.status, 401, 'Bad credentials must return 401');
  assert.equal(badLogin.body.code, 'INVALID_CREDENTIALS');
  console.log('  ✓ [PASS] Test 4: Bad login rejected with HTTP 401 (INVALID_CREDENTIALS)');

  // 5. Valid Admin Login -> Expect 200 + Token
  const validLogin = await dispatch({
    url: '/api/auth/login',
    method: 'POST',
    body: { username: 'admin', password: 'Admin@1234' }
  });
  assert.equal(validLogin.status, 200, 'Valid admin login must return 200');
  assert.ok(validLogin.body.token, 'Response must include JWT token');
  assert.equal(validLogin.body.user.role, 'Super Admin');
  const token = validLogin.body.token;
  console.log('  ✓ [PASS] Test 5: Valid login succeeded with HTTP 200 (Token issued, Role: Super Admin)');

  // 6. Authenticated Sync Pull with Bearer Token -> Expect 200
  const authPull = await dispatch({
    url: '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z',
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(authPull.status, 200, 'Authenticated sync pull must return 200');
  assert.ok(authPull.body.delta, 'Response must contain delta updates');
  console.log(`  ✓ [PASS] Test 6: Authenticated GET /api/v1/sync/pull returned HTTP 200 (Delta students: ${authPull.body.delta.students?.length || 0})`);

  // 7. Case-insensitive header check: lowercase 'bearer <token>'
  const lowerBearerPull = await dispatch({
    url: '/api/v1/sync/pull?since=1970-01-01T00:00:00.000Z',
    headers: { authorization: `bearer ${token}` }
  });
  assert.equal(lowerBearerPull.status, 200, 'Lowercase bearer must be accepted');
  console.log('  ✓ [PASS] Test 7: Case-insensitive "bearer <token>" header accepted with HTTP 200');

  // 8. Authenticated Sync Push -> Expect 200 + Committed
  const opId = `op-e2e-${Date.now()}`;
  const idemKey = `idem-e2e-${Date.now()}`;
  const authPush = await dispatch({
    url: '/api/v1/sync/push',
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: {
      operations: [
        {
          operationId: opId,
          idempotencyKey: idemKey,
          entityType: 'student',
          action: 'CREATE',
          recordId: `stu-e2e-${Date.now()}`,
          clientTimestamp: new Date().toISOString(),
          payload: {
            id: `stu-e2e-${Date.now()}`,
            first_name: 'E2E',
            last_name: 'Student',
            status: 'Active'
          }
        }
      ]
    }
  });
  assert.equal(authPush.status, 200, 'Authenticated push must return 200');
  assert.equal(authPush.body.results.committed.length, 1, 'Operation must be committed');
  console.log(`  ✓ [PASS] Test 8: Authenticated POST /api/v1/sync/push committed operation ${opId}`);

  // 9. Re-push exact same operation -> Idempotency verification (duplicatesSkipped)
  const dupPush = await dispatch({
    url: '/api/v1/sync/push',
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: {
      operations: [
        {
          operationId: opId,
          idempotencyKey: idemKey,
          entityType: 'student',
          action: 'CREATE',
          recordId: `stu-e2e-dup`,
          clientTimestamp: new Date().toISOString(),
          payload: {}
        }
      ]
    }
  });
  assert.equal(dupPush.status, 200, 'Duplicate push must return 200');
  assert.ok(
    dupPush.body.results.duplicatesSkipped.includes(opId) || dupPush.body.results.duplicatesSkipped.length > 0,
    'Duplicate operation must be skipped without error'
  );
  console.log('  ✓ [PASS] Test 9: Idempotency verified: re-pushing duplicate operation was safely skipped');

  // 10. Vercel Rewritten Path Simulation: test req.headers['x-matched-path']
  const rewrittenReq = await dispatch({
    url: '/api',
    headers: {
      'x-matched-path': '/api/health'
    }
  });
  assert.equal(rewrittenReq.status, 200, 'Rewritten request with x-matched-path must route to /api/health');
  assert.ok(
    ['healthy', 'degraded'].includes(rewrittenReq.body.status),
    `Rewritten health endpoint should report healthy or degraded, received: ${rewrittenReq.body.status}`
  );
  assert.equal(
    rewrittenReq.body.database?.engine,
    'LocalPersistence',
    'Rewritten health probe must remain isolated from production data'
  );
  console.log('  ✓ [PASS] Test 10: Vercel rewrite URL normalization verified with x-matched-path');

  console.log('\n========================================================================');
  console.log('  ALL 10 END-TO-END AUTH & SYNC TESTS PASSED (100% SUCCESS)');
  console.log('========================================================================\n');
  process.exit(0);
}

runTests().catch(err => {
  console.error('\n  ✗ [FAIL] End-to-end test failed:', err);
  process.exit(1);
});
