/**
 * Active Hostinger Node.js App & Android Mobile Web Login Regression Suite
 * Verifies:
 *  1. Frontend API base URL resolution for https://upward-maroon-snake-73.hostingersite.com (same-origin /api/*)
 *  2. Blocking of stale localStorage API URL overrides (deleted staging.teqverse.in, localhost, 127.0.0.1, http:// mixed content)
 *  3. Backend CORS allowlist for https://upward-maroon-snake-73.hostingersite.com, Hostinger reverse-proxy same-origin, & fail-closed rejection (403)
 *  4. Gzip Vary: Origin preservation on /api responses
 *  5. Android Chrome UA login for Super Admin, School Admin, Teacher, Staff, and Parent (preserving existing Scrypt & PBKDF2-SHA512 hashes/salts byte-for-byte)
 *  6. HttpOnly cookie attributes (SameSite=Lax; Secure for same-origin HTTPS; SameSite=None; Secure; Partitioned for cross-origin HTTPS)
 *  7. Page refresh session persistence (GET /api/auth/me via Cookie & Bearer token) + Logout cookie clearing & revocation
 *  8. Accurate apiClient error classification (5xx, HTML proxy errors, CORS 403, SERVER_UNREACHABLE vs OFFLINE_ERROR)
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';

process.env.IS_TEST = 'true';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-hostinger-mobile-login-000000000000000000000000';
process.env.DOCUMENT_SIGNING_SECRET = process.env.DOCUMENT_SIGNING_SECRET || 'test-doc-secret-hostinger-mobile-login-0000000000000000';

const ACTIVE_HOSTINGER_ORIGIN = 'https://upward-maroon-snake-73.hostingersite.com';
const ACTIVE_HOSTINGER_HOST = 'upward-maroon-snake-73.hostingersite.com';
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

function makeLegacyPbkdf2Sha512Hash(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { salt, hash };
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

  const activeLoc = {
    protocol: 'https:',
    hostname: ACTIVE_HOSTINGER_HOST,
    port: '',
    origin: ACTIVE_HOSTINGER_ORIGIN
  };

  console.log('\n=== 1. Active Hostinger Origin & Stale Override Isolation ===');

  await test('Active Hostinger domain resolves to same-origin relative /api/* and ignores stale localStorage URLs', () => {
    for (const staleOverride of [
      'https://staging.teqverse.in',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'https://127.0.0.1:3000'
    ]) {
      const base = resolveApiBaseUrl({
        pageLocation: activeLoc,
        envApiBaseUrl: '',
        customServerUrl: staleOverride,
        isNativePlatform: false,
        isElectron: false
      });
      assert.equal(base, '', `Expected same-origin '' even when localStorage has ${staleOverride}`);
    }
  });

  await test('isValidBackendOrigin rejects deleted staging, mixed-content http://, and loopback targets', () => {
    assert.equal(isValidBackendOrigin('https://staging.teqverse.in', activeLoc), false);
    assert.equal(isValidBackendOrigin('https://staging.teqverse.in'), false);
    assert.equal(isValidBackendOrigin(`http://${ACTIVE_HOSTINGER_HOST}`, activeLoc), false);
    assert.equal(isValidBackendOrigin('http://localhost:3000', activeLoc), false);
    assert.equal(isValidBackendOrigin('https://127.0.0.1:3000', activeLoc), false);
    assert.equal(isValidBackendOrigin(ACTIVE_HOSTINGER_ORIGIN, activeLoc), true);
    assert.equal(
      resolveApiBaseUrl({ pageLocation: activeLoc, envApiBaseUrl: ACTIVE_HOSTINGER_ORIGIN }),
      '',
      'Matching VITE_API_BASE_URL must collapse to relative same-origin empty string'
    );
  });

  await test('Native Capacitor APK ignores deleted staging override and falls back cleanly', () => {
    const capLoc = { protocol: 'https:', hostname: 'localhost', port: '', origin: 'https://localhost' };
    const resolvedFromDeletedStaging = resolveApiBaseUrl({
      pageLocation: capLoc,
      customServerUrl: 'https://staging.teqverse.in',
      isNativePlatform: true
    });
    assert.notEqual(resolvedFromDeletedStaging, 'https://staging.teqverse.in');
    assert.equal(
      resolveApiBaseUrl({
        pageLocation: capLoc,
        customServerUrl: ACTIVE_HOSTINGER_ORIGIN,
        isNativePlatform: true
      }),
      ACTIVE_HOSTINGER_ORIGIN
    );
  });

  console.log('\n=== 2. Backend Health, CORS, Cookies & Multi-Role Android Login Flow ===');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const state = db.getLocalState();
  const originalSnapshot = JSON.stringify(state);
  const instId = 'inst-hostinger-mobile-test';

  const roleUsers = [
    {
      id: 'usr-hm-superadmin',
      username: 'hm_superadmin',
      email: 'superadmin@hostinger-test.teqverse.in',
      fullName: 'Hostinger Super Admin',
      role: 'Super Admin',
      password: 'SuperAdmin@2026!',
      creds: makeLegacyPbkdf2Sha512Hash('SuperAdmin@2026!')
    },
    {
      id: 'usr-hm-schooladmin',
      username: 'hm_schooladmin',
      email: 'principal@hostinger-test.teqverse.in',
      fullName: 'Hostinger School Admin',
      role: 'School Admin',
      password: 'SchoolAdmin@2026!',
      creds: hashPassword('SchoolAdmin@2026!')
    },
    {
      id: 'usr-hm-teacher',
      username: 'hm_teacher',
      email: 'teacher@hostinger-test.teqverse.in',
      fullName: 'Hostinger Teacher',
      role: 'Teacher',
      password: 'Teacher@2026!',
      creds: hashPassword('Teacher@2026!')
    },
    {
      id: 'usr-hm-staff',
      username: 'hm_staff',
      email: 'staff@hostinger-test.teqverse.in',
      fullName: 'Hostinger Staff Member',
      role: 'Staff',
      password: 'Staff@2026!',
      creds: makeLegacyPbkdf2Sha512Hash('Staff@2026!')
    },
    {
      id: 'usr-hm-parent',
      username: 'hm_parent',
      email: 'parent@hostinger-test.teqverse.in',
      fullName: 'Hostinger Parent',
      role: 'Parent',
      password: 'Parent@2026!',
      creds: makeLegacyPbkdf2Sha512Hash('Parent@2026!')
    }
  ];

  try {
    state.institutions.push({
      id: instId,
      code: 'HST-01',
      name: 'TEQVERSE Active Campus',
      academic_year: '2026-2027'
    });

    for (const u of roleUsers) {
      state.users.push({
        id: u.id,
        institution_id: instId,
        username: u.username,
        email: u.email,
        full_name: u.fullName,
        role: u.role,
        password_hash: u.creds.hash,
        password_salt: u.creds.salt,
        status: 'Active',
        is_active: true,
        failed_login_attempts: 0,
        locked_until: null
      });
    }

    await test('Health endpoints (GET /, /api/health/live, /api/health/ready, /api/health) respond 200', async () => {
      const [liveRes, readyRes, healthRes] = await Promise.all([
        fetch(`${baseUrl}/api/health/live`),
        fetch(`${baseUrl}/api/health/ready`),
        fetch(`${baseUrl}/api/health`)
      ]);
      assert.equal(liveRes.status, 200);
      assert.equal(readyRes.status, 200);
      assert.equal(healthRes.status, 200);
      assert.equal((await readyRes.json()).ready, true);
      assert.equal((await healthRes.json()).status, 'healthy');
    });

    await test('CORS trusts https://upward-maroon-snake-73.hostingersite.com and blocks deleted staging / untrusted origins', async () => {
      assert.equal(isTrustedOrigin(ACTIVE_HOSTINGER_ORIGIN), true);
      assert.equal(isTrustedOrigin('https://staging.teqverse.in'), false);
      assert.equal(isTrustedOrigin('https://evil-phishing.example'), false);

      const allowedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: ACTIVE_HOSTINGER_ORIGIN,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization, X-Requested-With',
          'User-Agent': ANDROID_CHROME_UA
        }
      });
      assert.equal(allowedRes.status, 204);
      assert.equal(allowedRes.headers.get('access-control-allow-origin'), ACTIVE_HOSTINGER_ORIGIN);
      assert.equal(allowedRes.headers.get('access-control-allow-credentials'), 'true');
      assert.ok(String(allowedRes.headers.get('vary') || '').toLowerCase().includes('origin'));

      const blockedStagingRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://staging.teqverse.in',
          'Access-Control-Request-Method': 'POST'
        }
      });
      assert.equal(blockedStagingRes.status, 403);
      assert.equal((await blockedStagingRes.json()).code, 'CORS_ORIGIN_FORBIDDEN');

      const blockedEvilRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil-phishing.example',
          'Access-Control-Request-Method': 'POST'
        }
      });
      assert.equal(blockedEvilRes.status, 403);
      assert.equal((await blockedEvilRes.json()).code, 'CORS_ORIGIN_FORBIDDEN');
    });

    await test('Existing Super Admin, School Admin, Teacher, Staff, and Parent authenticate on Android Chrome with zero hash/salt mutation', async () => {
      for (let i = 0; i < roleUsers.length; i += 1) {
        const u = roleUsers[i];
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept-Encoding': 'gzip',
            Origin: ACTIVE_HOSTINGER_ORIGIN,
            'X-Forwarded-Host': ACTIVE_HOSTINGER_HOST,
            'X-Forwarded-Proto': 'https',
            'User-Agent': ANDROID_CHROME_UA,
            'X-Forwarded-For': `10.99.1.${i + 10}`
          },
          body: JSON.stringify({ username: u.email, password: u.password, rememberMe: true })
        });
        assert.equal(res.status, 200, `Login failed for ${u.role}`);
        assert.equal(res.headers.get('access-control-allow-origin'), ACTIVE_HOSTINGER_ORIGIN);
        assert.ok(String(res.headers.get('vary') || '').toLowerCase().includes('origin'));

        const setCookie = res.headers.get('set-cookie') || '';
        assert.ok(setCookie.includes('teqverse_auth_token='), `${u.role} must receive auth cookie`);
        assert.ok(/HttpOnly/i.test(setCookie));
        assert.ok(/SameSite=Lax/i.test(setCookie), `Same-origin Android HTTPS must emit SameSite=Lax, got: ${setCookie}`);
        assert.ok(/;\s*Secure/i.test(setCookie));

        const body = await res.json();
        assert.equal(body.user?.role, u.role);
        assert.ok(body.token);

        const storedUser = state.users.find((row: any) => row.id === u.id);
        assert.equal(storedUser.password_hash, u.creds.hash, `${u.role} hash must remain unchanged`);
        assert.equal(storedUser.password_salt, u.creds.salt, `${u.role} salt must remain unchanged`);

        const cookiePair = setCookie.split(';')[0];
        const [refreshCookieRes, refreshBearerRes] = await Promise.all([
          fetch(`${baseUrl}/api/auth/me`, {
            headers: { Cookie: cookiePair, Origin: ACTIVE_HOSTINGER_ORIGIN, 'User-Agent': ANDROID_CHROME_UA }
          }),
          fetch(`${baseUrl}/api/auth/me`, {
            headers: { Authorization: `Bearer ${body.token}`, Origin: ACTIVE_HOSTINGER_ORIGIN, 'User-Agent': ANDROID_CHROME_UA }
          })
        ]);
        assert.equal(refreshCookieRes.status, 200, `${u.role} cookie refresh failed`);
        assert.equal(refreshBearerRes.status, 200, `${u.role} bearer refresh failed`);
        assert.equal((await refreshCookieRes.json()).user?.role, u.role);

        const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${body.token}`,
            Origin: ACTIVE_HOSTINGER_ORIGIN,
            'X-Forwarded-Proto': 'https',
            'User-Agent': ANDROID_CHROME_UA
          }
        });
        assert.equal(logoutRes.status, 200);
        const clearCookie = logoutRes.headers.get('set-cookie') || '';
        assert.ok(/Max-Age=0/i.test(clearCookie));
        assert.ok(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/i.test(clearCookie));

        const postLogoutRes = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${body.token}`, Origin: ACTIVE_HOSTINGER_ORIGIN }
        });
        assert.equal(postLogoutRes.status, 401);
      }
    });

    await test('Cross-origin HTTPS login sets SameSite=None; Secure; Partitioned cookie', async () => {
      const target = roleUsers[0];
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ACTIVE_HOSTINGER_ORIGIN,
          'X-Forwarded-Host': 'teqverse.in',
          'X-Forwarded-Proto': 'https',
          'User-Agent': ANDROID_CHROME_UA,
          'X-Forwarded-For': '10.99.2.1'
        },
        body: JSON.stringify({ username: target.username, password: target.password })
      });
      assert.equal(res.status, 200);
      const setCookie = res.headers.get('set-cookie') || '';
      assert.ok(/SameSite=None/i.test(setCookie));
      assert.ok(/;\s*Secure/i.test(setCookie));
      assert.ok(/Partitioned/i.test(setCookie));
    });

    console.log('\n=== 3. apiClient Mobile Error Classification ===');

    const origFetch = globalThis.fetch;
    const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const setNavigatorOnline = (online: boolean) => {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: online } });
    };

    try {
      await test('HTTP 500 JSON / 502 HTML / 200 HTML / CORS 403 / online fetch failure never blame internet connection', async () => {
        setNavigatorOnline(true);

        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: 'Database query failed', code: 'INTERNAL_ERROR' }), {
            status: 500,
            headers: { 'content-type': 'application/json' }
          })) as any;
        const r500 = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(r500.status, 500);
        assert.ok(!/internet connection/i.test(r500.error || ''));

        globalThis.fetch = (async () =>
          new Response('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>', {
            status: 502,
            headers: { 'content-type': 'text/html' }
          })) as any;
        const r502 = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(r502.code, 'BACKEND_UNAVAILABLE');

        globalThis.fetch = (async () =>
          new Response('<!DOCTYPE html><html><body>SPA fallback</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' }
          })) as any;
        const rHtml = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(rHtml.code, 'INVALID_API_RESPONSE');
        assert.ok(!/staging/i.test(rHtml.error || ''));

        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: 'CORS Origin Not Allowed', code: 'CORS_ORIGIN_FORBIDDEN' }), {
            status: 403,
            headers: { 'content-type': 'application/json' }
          })) as any;
        const rCors = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(rCors.code, 'CORS_ORIGIN_FORBIDDEN');

        globalThis.fetch = (async () => {
          throw new TypeError('Failed to fetch');
        }) as any;
        const rUnreachable = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(rUnreachable.code, 'SERVER_UNREACHABLE');
        assert.ok(!/check your internet connection/i.test(rUnreachable.error || ''));

        setNavigatorOnline(false);
        const rOffline = await apiClient.post('/api/auth/login', { username: 'a', password: 'b' });
        assert.equal(rOffline.code, 'OFFLINE_ERROR');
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

  console.log(`\nHostinger Active App & Mobile Login Suite: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
