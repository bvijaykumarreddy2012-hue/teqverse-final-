import { strict as assert } from 'assert';
import http from 'http';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';

console.log('========================================================================');
console.log('  TEQVERSE ERP — DESKTOP SERVER CONTRACT & TRUTHFUL SYNC TESTS         ');
console.log('========================================================================');

const TEST_PORT = 3199;

function request(urlPath: string, method = 'GET'): Promise<{ status: number; headers: http.IncomingHttpHeaders; data: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: urlPath,
        method,
        headers: { 'Accept': 'application/json' }
      },
      res => {
        let body = '';
        res.on('data', chunk => { body += chunk; });
        res.on('end', () => {
          let parsed: any = body;
          try {
            parsed = JSON.parse(body);
          } catch {}
          resolve({ status: res.statusCode || 0, headers: res.headers, data: parsed });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  const serverProcess = spawn('node', ['desktop-server.cjs'], {
    env: { ...process.env, PORT: String(TEST_PORT) },
    stdio: 'pipe'
  });

  // Give server 500ms to start
  await new Promise(r => setTimeout(r, 600));

  try {
    // 1. Test /api/health
    console.log('[Test 1] Testing /api/health...');
    const health = await request('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'healthy');
    assert.equal(health.data.database.status, 'unverified_local_offline_mode');
    assert.equal(health.headers['access-control-allow-origin'], '*');
    console.log('  ✓ [PASS] /api/health returns truthful local offline status with CORS headers.');

    // 2. Test /api/sync/status
    console.log('[Test 2] Testing /api/sync/status...');
    const syncStatus = await request('/api/sync/status');
    assert.equal(syncStatus.status, 200);
    assert.equal(syncStatus.data.online, false);
    assert.equal(syncStatus.data.cloudReachable, false);
    assert.equal(syncStatus.data.mode, 'local-offline');
    assert.equal(syncStatus.data.status, 'OFFLINE_STANDALONE');
    assert.equal(syncStatus.data.authoritativeCloudSyncEnabled, false);
    assert.equal(syncStatus.headers['access-control-allow-origin'], '*');
    console.log('  ✓ [PASS] /api/sync/status reports truthful offline standalone status.');

    // 3. Test /api/v1/sync/status
    console.log('[Test 3] Testing /api/v1/sync/status...');
    const syncV1Status = await request('/api/v1/sync/status');
    assert.equal(syncV1Status.status, 200);
    assert.equal(syncV1Status.data.online, false);
    assert.equal(syncV1Status.data.status, 'OFFLINE_STANDALONE');
    console.log('  ✓ [PASS] /api/v1/sync/status returns aligned offline contract.');

    // 4. Test /api/vpn/status
    console.log('[Test 4] Testing /api/vpn/status...');
    const vpnStatus = await request('/api/vpn/status');
    assert.equal(vpnStatus.status, 200);
    assert.equal(vpnStatus.data.status, 'INACTIVE');
    assert.equal(vpnStatus.data.tunnel, 'NONE');
    console.log('  ✓ [PASS] /api/vpn/status reports truthful INACTIVE status.');

    // 5. Test /api/v1/sync/push returns 503 STANDALONE_OFFLINE_MODE to protect outbox
    console.log('[Test 5] Testing /api/v1/sync/push guard...');
    const pushGuard = await request('/api/v1/sync/push', 'POST');
    assert.equal(pushGuard.status, 503);
    assert.equal(pushGuard.data.code, 'STANDALONE_OFFLINE_MODE');
    assert.equal(pushGuard.data.committed, 0);
    console.log('  ✓ [PASS] /api/v1/sync/push correctly preserves local outbox by rejecting offline push.');

    // 6. Test /api/v1/sync/pull returns 503 STANDALONE_OFFLINE_MODE
    console.log('[Test 6] Testing /api/v1/sync/pull guard...');
    const pullGuard = await request('/api/v1/sync/pull');
    assert.equal(pullGuard.status, 503);
    assert.equal(pullGuard.data.code, 'STANDALONE_OFFLINE_MODE');
    console.log('  ✓ [PASS] /api/v1/sync/pull correctly reports offline mode.');

    // 7. Test unhandled /api/* route returns JSON 404 (not HTML!)
    console.log('[Test 7] Testing unhandled /api/unknown endpoint...');
    const unhandled = await request('/api/unknown');
    assert.equal(unhandled.status, 404);
    assert.equal(unhandled.data.code, 'DESKTOP_ENDPOINT_NOT_FOUND');
    console.log('  ✓ [PASS] Unhandled /api/* correctly returns JSON 404 DESKTOP_ENDPOINT_NOT_FOUND.');

    console.log('========================================================================');
    console.log('  ALL DESKTOP SERVER TESTS PASSED (0 ERRORS)                           ');
    console.log('========================================================================');
  } finally {
    serverProcess.kill();
  }
}

run().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
