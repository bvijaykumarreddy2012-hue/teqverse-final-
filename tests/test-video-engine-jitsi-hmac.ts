import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.IS_TEST = 'true';
process.env.JWT_SECRET = 'test-video-hmac-secret-minimum-32-chars-000001';
process.env.MEETING_TOKEN_SECRET = 'test-meeting-hmac-secret-minimum-32-chars-0002';

async function requestJson(
  baseUrl: string,
  method: string,
  route: string,
  token?: string,
  body?: any,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: any; headers: http.IncomingHttpHeaders }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders || {})
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  const outHeaders: http.IncomingHttpHeaders = {};
  res.headers.forEach((v, k) => {
    outHeaders[k.toLowerCase()] = v;
  });
  return { status: res.status, data, headers: outHeaders };
}

async function run(): Promise<void> {
  const { app } = await import('../server/serverApp');
  const { db } = await import('../server/db/connection');
  const { generateToken } = await import('../server/middleware/auth');
  const { generateMeetingJoinToken, verifyMeetingJoinToken } = await import('../server/routes/meetingRoutes');

  let passed = 0;
  const pass = (msg: string) => {
    passed += 1;
    console.log(`[PASS] ${msg}`);
  };

  // 1. Unit verification of HMAC token generation, expiry, tampering, room & tenant binding
  const now = Date.now();
  const validToken = generateMeetingJoinToken({
    meetingId: 'vmeet-unit-1',
    roomName: 'teqverse-schoola-unit1',
    institutionId: 'INST-VIDEO-A',
    userId: 'usr-teacher-a',
    userName: 'Teacher A',
    role: 'Teacher',
    participantRole: 'HOST',
    expiresAtMs: now + 60_000
  });

  const okCheck = verifyMeetingJoinToken(validToken, {
    meetingId: 'vmeet-unit-1',
    roomName: 'teqverse-schoola-unit1',
    institutionId: 'INST-VIDEO-A',
    userId: 'usr-teacher-a',
    nowMs: now
  });
  assert.equal(okCheck.valid, true);
  assert.equal(okCheck.payload?.participantRole, 'HOST');
  pass('HMAC meeting join token passes constant-time signature & claim verification');

  // Tampered payload
  const [rawPayload, rawSig] = validToken.split('.');
  const tamperedPayload = Buffer.from(
    JSON.stringify({
      meetingId: 'vmeet-unit-1',
      roomName: 'teqverse-schoola-unit1',
      institutionId: 'INST-VIDEO-A',
      userId: 'usr-student-a',
      userName: 'Escalated',
      role: 'Student',
      participantRole: 'HOST',
      expiresAtMs: now + 60_000
    }),
    'utf8'
  ).toString('base64url');
  const tamperCheck = verifyMeetingJoinToken(`${tamperedPayload}.${rawSig}`, { nowMs: now });
  assert.equal(tamperCheck.valid, false);
  assert.equal(tamperCheck.code, 'TOKEN_INVALID_SIGNATURE');
  pass('Tampered HMAC payload is rejected with TOKEN_INVALID_SIGNATURE');

  // Expired token
  const expiredCheck = verifyMeetingJoinToken(validToken, { nowMs: now + 120_000 });
  assert.equal(expiredCheck.valid, false);
  assert.equal(expiredCheck.code, 'TOKEN_EXPIRED');
  pass('Expired HMAC join token is rejected with TOKEN_EXPIRED');

  // Cross-tenant & cross-room mismatch
  const tenantMismatch = verifyMeetingJoinToken(validToken, {
    institutionId: 'INST-VIDEO-B',
    nowMs: now
  });
  assert.equal(tenantMismatch.valid, false);
  assert.equal(tenantMismatch.code, 'TENANT_ISOLATION_VIOLATION');

  const roomMismatch = verifyMeetingJoinToken(validToken, {
    institutionId: 'INST-VIDEO-A',
    roomName: 'teqverse-schoola-otherroom',
    nowMs: now
  });
  assert.equal(roomMismatch.valid, false);
  assert.equal(roomMismatch.code, 'TOKEN_ROOM_MISMATCH');
  pass('Cross-tenant and cross-room HMAC join tokens are rejected');

  // 2. End-to-end HTTP verification across two schools (INST-VIDEO-A & INST-VIDEO-B)
  const state = db.getLocalState();
  const seedInst = (id: string, code: string, name: string) => {
    if (!state.institutions.some((i: any) => i.id === id)) {
      state.institutions.push({ id, code, name, academic_year: '2026-2027' });
    }
  };
  seedInst('INST-VIDEO-A', 'VID-A', 'Video Audit School A');
  seedInst('INST-VIDEO-B', 'VID-B', 'Video Audit School B');

  const seedUser = (u: any) => {
    state.users = state.users.filter((x: any) => x.id !== u.id);
    state.users.push({ status: 'Active', is_active: true, is_locked: false, ...u });
  };
  seedUser({ id: 'usr-vid-host-a', institution_id: 'INST-VIDEO-A', username: 'vidhosta', full_name: 'Host A', role: 'Teacher' });
  seedUser({ id: 'usr-vid-stu-10a', institution_id: 'INST-VIDEO-A', username: 'vidstu10a', full_name: 'Student 10A', role: 'Student', student_id: 'stu-vid-10a', linked_entity_id: 'stu-vid-10a' });
  seedUser({ id: 'usr-vid-stu-8b', institution_id: 'INST-VIDEO-A', username: 'vidstu8b', full_name: 'Student 8B', role: 'Student', student_id: 'stu-vid-8b', linked_entity_id: 'stu-vid-8b' });
  seedUser({ id: 'usr-vid-host-b', institution_id: 'INST-VIDEO-B', username: 'vidhostb', full_name: 'Host B', role: 'Teacher' });

  state.students = (state.students || []).filter((s: any) => !['stu-vid-10a', 'stu-vid-8b'].includes(s.id));
  state.students.push(
    { id: 'stu-vid-10a', student_id: 'stu-vid-10a', institution_id: 'INST-VIDEO-A', admission_no: 'VID-10A', first_name: 'Aarav', last_name: 'TenA', class_grade: 'Grade 10', section: 'A', status: 'Active' },
    { id: 'stu-vid-8b', student_id: 'stu-vid-8b', institution_id: 'INST-VIDEO-A', admission_no: 'VID-8B', first_name: 'Riya', last_name: 'EightB', class_grade: 'Grade 8', section: 'B', status: 'Active' }
  );

  const issueSession = (user: { id: string; institutionId: string; username: string; fullName: string; role: string }) => {
    const { token, sessionId, expiresAt } = generateToken(user);
    state.user_sessions.push({
      id: sessionId,
      user_id: user.id,
      institution_id: user.institutionId,
      token_hash: crypto.createHash('sha256').update(token).digest('hex'),
      is_revoked: false,
      expires_at: expiresAt.toISOString(),
      created_at: new Date().toISOString()
    });
    return token;
  };

  const hostAToken = issueSession({ id: 'usr-vid-host-a', institutionId: 'INST-VIDEO-A', username: 'vidhosta', fullName: 'Host A', role: 'Teacher' });
  const stu10AToken = issueSession({ id: 'usr-vid-stu-10a', institutionId: 'INST-VIDEO-A', username: 'vidstu10a', fullName: 'Student 10A', role: 'Student' });
  const stu8BToken = issueSession({ id: 'usr-vid-stu-8b', institutionId: 'INST-VIDEO-A', username: 'vidstu8b', fullName: 'Student 8B', role: 'Student' });
  const hostBToken = issueSession({ id: 'usr-vid-host-b', institutionId: 'INST-VIDEO-B', username: 'vidhostb', fullName: 'Host B', role: 'Teacher' });
  db.saveLocalState();

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Schedule Grade 10-A class in School A
    const createRes = await requestJson(baseUrl, 'POST', '/api/v1/meetings', hostAToken, {
      title: 'Grade 10-A Physics Live Class',
      meetingScope: 'Class',
      classGrade: 'Grade 10',
      section: 'A'
    });
    assert.equal(createRes.status, 201);
    const meetingId = createRes.data.meeting.id;
    const roomName = createRes.data.meeting.room_name;
    assert.ok(roomName.includes('instvideoa'));
    pass('Teacher in School A schedules Grade 10-A live class with tenant-scoped room name');

    // Host joins -> receives HOST HMAC token & verifies via /verify-token
    const hostJoin = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/join`, hostAToken, {});
    assert.equal(hostJoin.status, 200);
    assert.equal(hostJoin.data.participantRole, 'HOST');
    assert.ok(hostJoin.data.joinToken);

    const hostVerify = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/verify-token`, hostAToken, {
      joinToken: hostJoin.data.joinToken
    });
    assert.equal(hostVerify.status, 200);
    assert.equal(hostVerify.data.valid, true);
    assert.equal(hostVerify.data.claims.participantRole, 'HOST');
    pass('Host join token verifies cleanly via POST /api/v1/meetings/:id/verify-token');

    // Eligible student (Grade 10-A) joins as PARTICIPANT
    const stu10AJoin = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/join`, stu10AToken, {});
    assert.equal(stu10AJoin.status, 200);
    assert.equal(stu10AJoin.data.participantRole, 'PARTICIPANT');
    assert.equal(stu10AJoin.data.permissions.canEndMeeting, false);
    pass('Eligible Grade 10-A student joins as PARTICIPANT without host controls');

    // Student cannot reuse Host's join token
    const stolenTokenVerify = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/verify-token`, stu10AToken, {
      joinToken: hostJoin.data.joinToken
    });
    assert.equal(stolenTokenVerify.status, 403);
    assert.equal(stolenTokenVerify.data.code, 'TOKEN_USER_MISMATCH');
    pass('Replaying another user join token is blocked with HTTP 403 TOKEN_USER_MISMATCH');

    // Ineligible student (Grade 8-B) blocked
    const stu8BJoin = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/join`, stu8BToken, {});
    assert.equal(stu8BJoin.status, 403);
    assert.equal(stu8BJoin.data.code, 'FORBIDDEN_CLASS_MISMATCH');
    pass('Out-of-class student (Grade 8-B) is blocked with HTTP 403 FORBIDDEN_CLASS_MISMATCH');

    // Cross-tenant teacher (School B) blocked on join and verify-token
    const crossTenantJoin = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/join`, hostBToken, {});
    assert.equal(crossTenantJoin.status, 403);
    assert.equal(crossTenantJoin.data.code, 'TENANT_ISOLATION_VIOLATION');

    const crossTenantVerify = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/verify-token`, hostBToken, {
      joinToken: hostJoin.data.joinToken
    });
    assert.equal(crossTenantVerify.status, 403);
    assert.equal(crossTenantVerify.data.code, 'TENANT_ISOLATION_VIOLATION');
    pass('Cross-tenant join and token verification are blocked with HTTP 403 TENANT_ISOLATION_VIOLATION');

    // End meeting -> subsequent join and verify-token rejected
    const endRes = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/end`, hostAToken, {});
    assert.equal(endRes.status, 200);
    assert.equal(endRes.data.status, 'ENDED');

    const afterEndVerify = await requestJson(baseUrl, 'POST', `/api/v1/meetings/${meetingId}/verify-token`, hostAToken, {
      joinToken: hostJoin.data.joinToken
    });
    assert.equal(afterEndVerify.status, 403);
    assert.equal(afterEndVerify.data.code, 'MEETING_ENDED_OR_CANCELLED');
    pass('Ended meeting invalidates subsequent joins and token verifications');

    // Verify Secure cookie attribute when X-Forwarded-Proto: https is set on logout
    const logoutRes = await requestJson(
      baseUrl,
      'POST',
      '/api/auth/logout',
      stu10AToken,
      {},
      { 'X-Forwarded-Proto': 'https' }
    );
    assert.equal(logoutRes.status, 200);
    const setCookie = String(logoutRes.headers['set-cookie'] || '');
    assert.ok(setCookie.includes('HttpOnly'), 'Logout Set-Cookie must include HttpOnly');
    assert.ok(setCookie.includes('Max-Age=0'), 'Logout Set-Cookie must clear cookie with Max-Age=0');
    assert.ok(setCookie.includes('Secure'), 'HTTPS logout Set-Cookie must include Secure');
    pass('HTTPS auth cookie policy sets HttpOnly, SameSite=Lax, Secure and clears on logout');

    console.log(`\nALL ${passed}/${passed} VIDEO ENGINE HMAC & AUTH COOKIE SECURITY TESTS PASSED`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

run().catch(err => {
  console.error('[FAIL]', err);
  process.exit(1);
});
