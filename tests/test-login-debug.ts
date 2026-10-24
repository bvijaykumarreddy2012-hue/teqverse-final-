process.env.IS_TEST = 'true';
process.env.IS_SERVERLESS = 'true';

import http from 'http';

async function run() {
  const { default: app } = await import('../server/serverApp');
  const { db } = await import('../server/db/connection');
  const { ensureDefaultInstitutionAndAdmin } = await import('../server/routes/authRoutes');

  await ensureDefaultInstitutionAndAdmin(true);

  function makeRequest(path: string, method: string, headers: any = {}, body?: any) {
    return new Promise<{ status: number; body: any }>((resolve) => {
      const server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        const port = addr.port;

        const postData = body ? JSON.stringify(body) : '';
        const reqHeaders = {
          'Content-Type': 'application/json',
          ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
          ...headers
        };

        const req = http.request({
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers: reqHeaders
        }, (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            server.close();
            try {
              resolve({ status: res.statusCode || 500, body: JSON.parse(data) });
            } catch {
              resolve({ status: res.statusCode || 500, body: data });
            }
          });
        });

        req.on('error', (err) => {
          server.close();
          resolve({ status: 500, body: { error: err.message } });
        });

        if (postData) req.write(postData);
        req.end();
      });
    });
  }

  console.log('--- TESTING FULL AUTH & DASHBOARD ROUTING LIFECYCLE ---');
  console.log('Engine:', db.engine);

  // Test 1: Admin login
  console.log('\nTest 1: Admin login...');
  const loginRes = await makeRequest('/api/auth/login', 'POST', {}, {
    identifier: 'admin',
    password: 'Admin@1234',
    institutionCode: 'TEQVERSE-01'
  });
  console.log('Status:', loginRes.status, 'User:', loginRes.body?.user?.fullName, 'Role:', loginRes.body?.user?.role);

  const token = loginRes.body?.token;

  // Test 2: Authenticated /api/auth/me check
  console.log('\nTest 2: GET /api/auth/me with Bearer token...');
  const meRes = await makeRequest('/api/auth/me', 'GET', { Authorization: `Bearer ${token}` });
  console.log('Status:', meRes.status, 'Authenticated:', meRes.body?.authenticated, 'User Role:', meRes.body?.user?.role);

  // Test 3: Logout
  console.log('\nTest 3: POST /api/auth/logout with Bearer token...');
  const logoutRes = await makeRequest('/api/auth/logout', 'POST', { Authorization: `Bearer ${token}` });
  console.log('Status:', logoutRes.status, 'Body:', logoutRes.body);

  // Test 4: Access /api/auth/me after logout (should be revoked / 401)
  console.log('\nTest 4: GET /api/auth/me with revoked token...');
  const meRevokedRes = await makeRequest('/api/auth/me', 'GET', { Authorization: `Bearer ${token}` });
  console.log('Status:', meRevokedRes.status, 'Body:', meRevokedRes.body);

  process.exit(0);
}

run().catch(console.error);
