/**
 * Staging & Android Mobile Web Login Regression Suite
 * Verifies:
 *  1. Frontend API base URL resolution & mixed-content / loopback / staging-prod isolation
 *  2. Backend CORS allowlist for https://staging.teqverse.in & Hostinger reverse-proxy same-origin + fail-closed rejection
 *  3. Gzip Vary: Origin preservation on /api responses
 *  4. Android Chrome User-Agent login (existing user + newly created user), invalid creds, HttpOnly cookie attributes (SameSite=Lax vs SameSite=None; Secure; Partitioned)
 *  5. Session persistence (Bearer & Cookie GET /api/auth/me) + Logout cookie clearing & revocation
 *  6. Accurate apiClient error classification (never blaming user internet for 5xx, HTML proxy errors, CORS 403, or TLS/backend unreachable when online)
 */

import assert from 'node:assert/strict';
import http from 'node:http';

process.env.IS_TEST = 'true';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-staging-mobile-login-000000000000000000000000';
process.env.DOCUMENT_SIGNING_SECRET = process.env.DOCUMENT_SIGNING_SECRET || 'test-doc-secret-staging-mobile-login-0000000000000000';

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err?.message || err}`);
    failed += 1;
  }
}

async function run(): Promise<void> {
  const [
    { default: app, isTrustedOrigin },
    { db },
    { hashPassword },
    { resolveApiBaseUrl, isValidBackendOrigin, apiClient }
  ] = await Promise.all([
    import('../server/serverApp'),
    import('../server/db/connection'),
    import('../server/middleware/auth'),
    import('../src/services/apiClient')
  ]);

  console.log('\n=== 1. Frontend API Base URL & Origin Validation ===');

  await test('staging.teqverse.in ignores stale localStorage URL and resolves to same-origin relative /api/*', () => {
    const base = resolveApiBaseUrl({
      pageLocation: { protocol: 'https:', hostname: 'staging.teqverse.in', port: '', origin: 'https://staging.teqverse.in' },
      envApiBaseUrl: '',
      customServerUrl: 'http://localhost:3000',
      isNativePlatform: false,
      isElectron: false
    });
    assert.equal(base, '');
  });

  await test('staging.teqverse.in rejects mixed-content http:// and loopback VITE_API_BASE_URL', () => {
    const stagingLoc = { protocol: 'https:', hostname: 'staging.teqverse.in', port: '', origin: 'https://staging.teqverse.in' };
    assert.equal(isValidBackendOrigin('http://staging.teqverse.in', stagingLoc), false);
    assert.equal(isValidBackendOrigin('http://localhost:3000', stagingLoc), false);
    assert.equal(isValidBackendOrigin('https://127.0.0.1:3000', stagingLoc), false);
    assert.equal(resolveApiBaseUrl({ pageLocation: stagingLoc, envApiBaseUrl: 'http://localhost:3000' }), '');
  });

  await test('staging.teqverse.in refuses to silently mix with production root origin teqverse.in', () => {
    const stagingLoc = { protocol: 'https:', hostname: 'staging.teqverse.in', port: '', origin: 'https://staging.teqverse.in' };
    assert.equal(isValidBackendOrigin('https://teqverse.in', stagingLoc), false);
    assert.equal(isValidBackendOrigin('https://www.teqverse.in', stagingLoc), false);
    assert.equal(resolveApiBaseUrl({ pageLocation: stagingLoc, envApiBaseUrl: 'https://teqverse.in' }), '');
  });

  await test('staging.teqverse.in supports explicit valid HTTPS staging API origin and collapses same-origin', () => {
    const stagingLoc = { protocol: 'https:', hostname: 'staging.teqverse.in', port: '', origin: 'https://staging.teqverse.in' };
    assert.equal(
      resolveApiBaseUrl({ pageLocation: stagingLoc, envApiBaseUrl: 'https://staging.teqverse.in' }),
      ''
    );
    assert.equal(
      resolveApiBaseUrl({ pageLocation: stagingLoc, envApiBaseUrl: 'https://upward-maroon-snake-73.hostingersite.com' }),
      'https://upward-maroon-snake-73.hostingersite.com'
    );
  });

  await test('Native Capacitor APK still honors valid customServerUrl and falls back to productionOrigin', () => {
    const capLoc = { protocol: 'https:', hostname: 'localhost', port: '', origin: 'https://localhost' };
    assert.equal(
      resolveApiBaseUrl({
        pageLocation: capLoc,
        customServerUrl: 'https://staging.teqverse.in',
        isNativePlatform: true
      }),
      'https://staging.teqverse.in'
    );
  });

  console.log('\n=== 2. Backend Health, CORS, Reverse-Proxy & Android Login Flow ===');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const state = db.getLocalState();
  const originalSnapshot = JSON.stringify(state);
  const instId = 'inst-staging-mobile-test';
  const adminCreds = hashPassword('StagingAdmin@2026!');
  const schoolAdminCreds = hashPassword('SchoolAdmin@2026!');

  try {
    state.institutions.push({
      id: instId,
      code: 'STG-01',
      name: 'TEQVERSE Staging High School',
      academic_year: '2026-2027'
    });
    state.users.push(
      {
        id: 'usr-stg-superadmin',
        institution_id: instId,
        username: 'stg_superadmin',
        email: 'stg.admin@teqverse.in',
        full_name: 'Staging Super Admin',
        role: 'Super Admin',
        password_hash: adminCreds.hash,
        password_salt: adminCreds.salt,
        status: 'Active',
        is_active: true,
        failed_login_attempts: 0,
        locked_until: null
      },
      {
        id: 'usr-stg-schooladmin',
        institution_id: instId,
        username: 'stg_schooladmin',
        email: 'principal@staging.teqverse.in',
        full_name: 'Staging Principal',
        role: 'School Admin',
        password_hash: schoolAdminCreds.hash,
        password_salt: schoolAdminCreds.salt,
        status: 'Active',
        is_active: true,
        failed_login_attempts: 0,
        locked_until: null
      }
    );

    await test('Health endpoints (/api/health/live, /api/health/ready, /api/health) respond 200', async () => {
      const [liveRes, readyRes, healthRes] = await Promise.all([
        fetch(`${baseUrl}/api/health/live`),
        fetch(`${baseUrl}/api/health/ready`),
        fetch(`${baseUrl}/api/health`)
      ]);
      assert.equal(liveRes.status, 200);
      assert.equal(readyRes.status, 200);
      assert.equal(healthRes.status, 200);
      const readyBody = await readyRes.json();
      assert.equal(readyBody.ready, true);
      const healthBody = await healthRes.json();
      assert.equal(healthBody.status, 'healthy');
    });

    await test('CORS preflight OPTIONS /api/auth/login allows https://staging.teqverse.in with Vary: Origin', async () => {
      assert.equal(isTrustedOrigin('https://staging.teqverse.in'), true);
      assert.equal(isTrustedOrigin('https://evil-phishing.example'), false);

      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://staging.teqverse.in',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization, X-Requested-With',
          'User-Agent': ANDROID_CHROME_UA
        }
      });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get('access-control-allow-origin'), 'https://staging.teqverse.in');
      assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
      assert.ok(String(res.headers.get('vary') || '').toLowerCase().includes('origin'), 'Vary header must include Origin');
    });

    await test('CORS preflight allows Hostinger reverse-proxy same-origin requests and blocks untrusted origins (403)', async () => {
      const proxyRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://custom-staging.hostingersite.com',
          'X-Forwarded-Host': 'custom-staging.hostingersite.com',
          'X-Forwarded-Proto': 'https',
          'Access-Control-Request-Method': 'POST'
        }
      });
      assert.equal(proxyRes.status, 204);
      assert.equal(proxyRes.headers.get('access-control-allow-origin'), 'https://custom-staging.hostingersite.com');

      const blockedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil-phishing.example',
          'Access-Control-Request-Method': 'POST'
        }
      });
      assert.equal(blockedRes.status, 403);
      const blockedJson = await blockedRes.json();
      assert.equal(blockedJson.code, 'CORS_ORIGIN_FORBIDDEN');
    });

    await test('Android mobile login with invalid credentials returns 401 INVALID_CREDENTIALS', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://staging.teqverse.in',
          'User-Agent': ANDROID_CHROME_UA,
          'X-Forwarded-For': '10.88.1.1'
        },
        body: JSON.stringify({ username: 'stg_superadmin', password: 'WrongPassword!' })
      });
      assert.equal(res.status, 401);
      const body = await res.json();
      assert.equal(body.code, 'INVALID_CREDENTIALS');
    });

    let superAdminToken = '';
    let crossOriginCookiePair = '';

    await test('Android mobile login (cross-origin HTTPS) succeeds with SameSite=None; Secure; Partitioned cookie & Vary: Origin', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Encoding': 'gzip',
          Origin: 'https://staging.teqverse.in',
          'X-Forwarded-Host': 'upward-maroon-snake-73.hostingersite.com',
          'X-Forwarded-Proto': 'https',
          'User-Agent': ANDROID_CHROME_UA,
          'X-Forwarded-For': '10.88.1.2'
        },
        body: JSON.stringify({ username: 'stg.admin@teqverse.in', password: 'StagingAdmin@2026!', rememberMe: true })
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), 'https://staging.teqverse.in');
      assert.ok(String(res.headers.get('vary') || '').toLowerCase().includes('origin'), 'Vary must retain Origin even with gzip');

      const setCookie = res.headers.get('set-cookie') || '';
      assert.ok(setCookie.includes('teqverse_auth_token='), 'Must set teqverse_auth_token cookie');
      assert.ok(/HttpOnly/i.test(setCookie), 'Cookie must be HttpOnly');
      assert.ok(/SameSite=None/i.test(setCookie), `Cross-origin HTTPS cookie must use SameSite=None, got: ${setCookie}`);
      assert.ok(/;\s*Secure/i.test(setCookie), 'Cross-origin cookie must be Secure');
      assert.ok(/Partitioned/i.test(setCookie), 'Cross-origin cookie must include Partitioned for CHIPS');
      crossOriginCookiePair = setCookie.split(';')[0];

      const body = await res.json();
      assert.ok(body.token, 'Must return JWT token');
      assert.equal(body.user?.role, 'Super Admin');
      superAdminToken = body.token;
    });

    await test('Android mobile login (same-origin HTTPS on staging.teqverse.in) sets SameSite=Lax; Secure cookie', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://staging.teqverse.in',
          'X-Forwarded-Host': 'staging.teqverse.in',
          'X-Forwarded-Proto': 'https',
          'User-Agent': ANDROID_CHROME_UA,
          'X-Forwarded-For': '10.88.1.3'
        },
        body: JSON.stringify({ username: 'stg_schooladmin', password: 'SchoolAdmin@2026!' })
      });
      assert.equal(res.status, 200);
      const setCookie = res.headers.get('set-cookie') || '';
      assert.ok(/HttpOnly/i.test(setCookie));
      assert.ok(/SameSite=Lax/i.test(setCookie), `Same-origin HTTPS cookie should use SameSite=Lax, got: ${setCookie}`);
      assert.ok(/;\s*Secure/i.test(setCookie));
      const body = await res.json();
      assert.equal(body.user?.role, 'School Admin');
    });

    await test('Session persistence after refresh works via both Bearer token and HttpOnly Cookie', async () => {
      const bearerRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${superAdminToken}`,
          Origin: 'https://staging.teqverse.in',
          'User-Agent': ANDROID_CHROME_UA
        }
      });
      assert.equal(bearerRes.status, 200);
      const bearerJson = await bearerRes.json();
      assert.equal(bearerJson.authenticated, true);
      assert.equal(bearerJson.user?.username, 'stg_superadmin');

      const cookieRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Cookie: crossOriginCookiePair,
          Origin: 'https://staging.teqverse.in',
          'User-Agent': ANDROID_CHROME_UA
        }
      });
      assert.equal(cookieRes.status, 200);
      const cookieJson = await cookieRes.json();
      assert.equal(cookieJson.authenticated, true);
      assert.equal(cookieJson.user?.id, 'usr-stg-superadmin');
    });

    await test('Logout revokes session and emits Max-Age=0 + Expires=Thu, 01 Jan 1970 cookie clearing header', async () => {
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${superAdminToken}`,
          Origin: 'https://staging.teqverse.in',
          'X-Forwarded-Proto': 'https',
          'User-Agent': ANDROID_CHROME_UA
        }
      });
      assert.equal(logoutRes.status, 200);
      const setCookie = logoutRes.headers.get('set-cookie') || '';
      assert.ok(/Max-Age=0/i.test(setCookie), `Expected Max-Age=0 in logout cookie: ${setCookie}`);
      assert.ok(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/i.test(setCookie), `Expected explicit Expires epoch in logout cookie: ${setCookie}`);

      const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${superAdminToken}`,
          Origin: 'https://staging.teqverse.in'
        }
      });
      assert.equal(afterLogout.status, 401);
    });

    console.log('\n=== 3. apiClient Mobile Error Classification ===');

    const origFetch = globalThis.fetch;
    const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    const setNavigatorOnline = (online: boolean) => {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { onLine: online }
      });
    };

    try {
      await test('HTTP 500 JSON error is NOT reported as internet connection error', async () => {
        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: 'Database query failed', code: 'INTERNAL_ERROR' }), {
            status: 500,
            headers: { 'content-type': 'application/json' }
          })) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 500);
        assert.equal(res.code, 'INTERNAL_ERROR');
        assert.ok(!/internet connection/i.test(res.error || ''));
      });

      await test('HTTP 502 HTML gateway error returns BACKEND_UNAVAILABLE instead of internet error', async () => {
        globalThis.fetch = (async () =>
          new Response('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>', {
            status: 502,
            headers: { 'content-type': 'text/html' }
          })) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 502);
        assert.equal(res.code, 'BACKEND_UNAVAILABLE');
        assert.ok(!/internet connection/i.test(res.error || ''));
      });

      await test('HTTP 200 HTML response on /api/auth/login returns 502 INVALID_API_RESPONSE', async () => {
        globalThis.fetch = (async () =>
          new Response('<!DOCTYPE html><html><body>SPA fallback</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' }
          })) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 502);
        assert.equal(res.code, 'INVALID_API_RESPONSE');
      });

      await test('HTTP 404 HTML response on /api/auth/login (LiteSpeed shared hosting) returns API_ROUTE_UNAVAILABLE', async () => {
        globalThis.fetch = (async () =>
          new Response('<!DOCTYPE html><html><body>404 Not Found</body></html>', {
            status: 404,
            headers: { 'content-type': 'text/html' }
          })) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 404);
        assert.equal(res.code, 'API_ROUTE_UNAVAILABLE');
      });

      await test('HTTP 403 CORS_ORIGIN_FORBIDDEN surfaces explicit CORS diagnostic', async () => {
        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: 'CORS Origin Not Allowed', code: 'CORS_ORIGIN_FORBIDDEN' }), {
            status: 403,
            headers: { 'content-type': 'application/json' }
          })) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 403);
        assert.equal(res.code, 'CORS_ORIGIN_FORBIDDEN');
        assert.ok(/CORS/i.test(res.error || ''));
      });

      await test('TypeError: Failed to fetch while online returns SERVER_UNREACHABLE (never blames internet)', async () => {
        setNavigatorOnline(true);
        globalThis.fetch = (async () => {
          throw new TypeError('Failed to fetch');
        }) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 0);
        assert.equal(res.code, 'SERVER_UNREACHABLE');
        assert.ok(!/check your internet connection/i.test(res.error || ''), `Unexpected internet blame: ${res.error}`);
      });

      await test('TypeError: Failed to fetch while navigator.onLine === false returns OFFLINE_ERROR', async () => {
        setNavigatorOnline(false);
        globalThis.fetch = (async () => {
          throw new TypeError('Failed to fetch');
        }) as any;
        const res = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(res.status, 0);
        assert.equal(res.code, 'OFFLINE_ERROR');
      });
    } finally {
      globalThis.fetch = origFetch;
      if (origNavigatorDesc) {
        Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
      }
    }
  } finally {
    const parsed = JSON.parse(originalSnapshot);
    Object.keys(state).forEach((k) => {
      delete (state as any)[k];
    });
    Object.assign(state, parsed);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\nStaging Mobile Login Suite: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
