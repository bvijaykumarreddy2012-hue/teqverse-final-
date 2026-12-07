/**
 * TEQVERSE ERP — Master Schema Completeness, Full-Module Sync & Encrypted Backup/Restore Verification Suite
 * Verifies:
 * 1. All 41 REQUIRED_ERP_TABLES pass verifySchemaCompleteness() and runMigrations()
 * 2. Full REST CRUD + Bidirectional Sync for Library, Transport, Hostel, Admissions, Homework, Events & Inventory
 * 3. Encrypted Backup Upload -> SHA-256 Verification -> Tenant-Isolated Restore & Cross-Tenant Restore Blocking
 */

import http from 'http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'crypto';
import express from 'express';
import { db } from '../server/db/connection';
import { REQUIRED_ERP_TABLES, verifySchemaCompleteness } from '../server/db/migrate';
import { generateToken } from '../server/middleware/auth';
import erpRoutes from '../server/routes/erpRoutes';
import syncRoutes from '../server/routes/syncRoutes';

function assert(condition: any, message: string): void {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    process.exit(1);
  }
}

async function request(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: any
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  console.log('==================================================================');
  console.log('🛡️  TEQVERSE ERP: MASTER SCHEMA, MODULE SYNC & BACKUP/RESTORE GATE');
  console.log('==================================================================\n');

  const serverSource = fs.readFileSync(path.join(process.cwd(), 'server', 'serverApp.ts'), 'utf8');
  const developerSource = fs.readFileSync(path.join(process.cwd(), 'server', 'routes', 'developerCrmRoutes.ts'), 'utf8');
  assert(serverSource.includes("import developerCrmRoutes, { runDueDeveloperBackups }"), 'Production server must import the tenant backup scheduler');
  assert(serverSource.includes('void runDeveloperBackupCycle()'), 'Production server must run an initial backup cycle after database readiness');
  assert(serverSource.includes('5 * 60 * 1000'), 'Production server must periodically check due backup schedules');
  assert(!serverSource.includes('automatic backups are disabled'), 'Production server must not hard-disable automatic backups');
  assert(developerSource.includes("router.post('/me/clients/:institutionId/backups/run'"), 'Developer must have a manual tenant backup endpoint');
  assert(developerSource.includes("router.post('/me/clients/:institutionId/backups/:snapshotId/restore'"), 'Developer must have a tenant restore endpoint');
  assert(developerSource.includes("'PRE_CHANGE'"), 'Developer client mutations must take pre-change snapshots');
  assert(developerSource.includes('BACKUP_READBACK_CHECKSUM_MISMATCH'), 'Backup upload must verify stored objects by reading them back');
  assert(developerSource.includes('R2_ENDPOINT'), 'Legacy R2 configuration remains available only when explicitly selected');
  assert(developerSource.includes("process.env.BACKUP_STORAGE_PROVIDER || 'hostinger'"), 'Hostinger private filesystem must be the default backup provider');
  assert(developerSource.includes('HOSTINGER_BACKUP_DIR'), 'Hostinger backup storage must support an explicit private directory');
  assert(developerSource.includes('BACKUP_DIRECTORY_PUBLICLY_ACCESSIBLE'), 'Hostinger backups must be rejected inside the public web root');
  assert(developerSource.includes("mode: 0o600"), 'Hostinger backup files must be owner-readable only');
  assert(developerSource.includes('writeBackupObject(storage, storageKey, payload)'), 'Backups must use the provider abstraction');
  assert(developerSource.includes('readBackupObject(storage, storageKey)'), 'Backup read-back checksum must verify the stored Hostinger object');
  assert(developerSource.includes("process.env.AWS_ENDPOINT_URL_S3"), 'Backup storage must support the branch-scoped Neon S3 endpoint');
  assert(developerSource.includes("process.env.AWS_ACCESS_KEY_ID"), 'Neon backup storage must use its scoped S3 access key');
  assert(developerSource.includes("process.env.AWS_SECRET_ACCESS_KEY"), 'Neon backup storage must use its scoped S3 secret');
  assert(developerSource.includes("BACKUP_NEON_TLS_HANDSHAKE_FAILED"), 'Neon storage TLS failures must be reported distinctly');
  assert(developerSource.includes("rejectUnauthorized: true"), 'Backup storage TLS verification must remain enabled');
  assert(developerSource.includes('verifyBackupStorageTls'), 'Legacy remote object storage must retain TLS verification');
  assert(developerSource.includes('config.provider.toUpperCase()'), 'Backup TLS success logs must identify the active storage provider');
  assert(developerSource.includes('const checkKey = `${config.provider}:${config.host}`'), 'Backup TLS cache must be scoped to the selected provider and endpoint');
  assert(developerSource.includes('backupStorageTlsCheck?.key === checkKey'), 'Backup TLS in-flight checks must only be reused for the matching provider and endpoint');
  assert(developerSource.includes("probeTls('cloudflare.com')"), 'R2 TLS diagnostics must include a Cloudflare control endpoint');
  assert(developerSource.includes("probeTls('example.com')"), 'R2 TLS diagnostics must include a neutral public HTTPS control endpoint');
  assert(developerSource.includes('peer.valid_to'), 'TLS diagnostics must capture certificate expiry when a peer certificate is available');
  assert(developerSource.includes('rejectUnauthorized: true'), 'TLS diagnostics must never disable certificate verification');
  assert(developerSource.includes('BACKUP_TLS_FAILURE_COOLDOWN_MS'), 'Shared R2 TLS failures must be cached briefly to avoid repeated probes');
  assert(developerSource.includes('forceFreshTlsCheck = false'), 'Backup creation must expose an explicit fresh TLS check for operator-triggered actions');
  assert(developerSource.includes('createInstitutionBackup(institutionId, req.user!.id, type as any, true)'), 'Manual backup requests must bypass a stale scheduler TLS failure cooldown');
  assert(developerSource.includes('Storage preflight failed; skipping this cycle'), 'Backup scheduler must fail fast before attempting tenant uploads when shared R2 storage is unreachable');
  assert(developerSource.includes('BACKUP_R2_TLS_HANDSHAKE_FAILED'), 'R2 TLS failures must return a distinct actionable error code');
  assert(developerSource.includes('shouldContinue: () => boolean'), 'Scheduled backups must stop starting new tenant work during shutdown');
  assert(serverSource.includes('developerBackupSchedulerStopping = true'), 'Server shutdown must stop the backup scheduler before database closure');
  assert(serverSource.includes('Waiting for the active tenant backup'), 'Server shutdown must wait for the active backup cycle before closing PostgreSQL');
  assert(developerSource.includes("t.table_type = 'BASE TABLE'"), 'Tenant backup inventory must exclude views so restore never attempts INSERT into a view');

  const initialStateSnapshot = JSON.stringify(db.getLocalState());

  // 1. Verify Schema Completeness
  console.log('1. Verifying Authoritative Database Schema Completeness (41 Tables)...');
  assert(REQUIRED_ERP_TABLES.length >= 41, `Expected at least 41 REQUIRED_ERP_TABLES, found ${REQUIRED_ERP_TABLES.length}`);
  const schemaReport = await verifySchemaCompleteness();
  assert(
    schemaReport.complete === true && schemaReport.missingTables.length === 0 && schemaReport.verifiedCount >= 41,
    `Schema completeness failed; missing tables: ${schemaReport.missingTables.join(', ')}`
  );
  console.log(`   ✅ All ${schemaReport.verifiedCount}/${schemaReport.requiredCount} authoritative ERP tables verified (Engine: ${db.engine})`);

  // 2. Start Express Test Server
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1', erpRoutes);
  app.use('/api/v1/sync', syncRoutes);
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Seed disposable tenant-scoped identities and active sessions for strict auth middleware.
    // These fixtures are restored with the original local-state snapshot in the finally block.
    const state = db.getLocalState();
    state.users = state.users || [];
    state.user_sessions = state.user_sessions || [];

    const createTestIdentity = (id: string, username: string, email: string, institutionId: string, fullName: string) => {
      const issued = generateToken({
        id,
        username,
        email,
        role: 'Super Admin',
        fullName,
        institutionId
      });
      state.users.push({
        id,
        institution_id: institutionId,
        username,
        email,
        full_name: fullName,
        role: 'Super Admin',
        status: 'Active',
        is_active: true,
        is_locked: false,
        permissions: []
      });
      state.user_sessions.push({
        id: issued.sessionId,
        user_id: id,
        institution_id: institutionId,
        token_hash: crypto.createHash('sha256').update(issued.token).digest('hex'),
        is_revoked: false,
        expires_at: issued.expiresAt.toISOString(),
        created_at: new Date().toISOString()
      });
      return issued.token;
    };

    const token = createTestIdentity(
      'usr-master-admin-01',
      'master.admin',
      'master.admin@teqverse.in',
      'INST-MASTER-TEST',
      'Master Verification Admin'
    );
    const rivalToken = createTestIdentity(
      'usr-rival-admin-02',
      'rival.admin',
      'rival.admin@teqverse.in',
      'INST-RIVAL-999',
      'Rival Tenant Admin'
    );

    // 3. Test Domain REST Endpoints (Library, Transport, Hostel, Admissions, Homework, Events, Inventory)
    console.log('2. Testing Domain REST CRUD Endpoints (Library, Transport, Hostel, Admissions, Homework, Events, Inventory)...');

    const bookRes = await request(baseUrl, 'POST', '/api/v1/library/books', token, {
      title: 'Introduction to Algorithms (CLRS)',
      author: 'Cormen, Leiserson, Rivest, Stein',
      isbn: '978-0262046305',
      accessionNo: 'ACC-2026-001',
      category: 'Computer Science',
      totalCopies: 5,
      availableCopies: 5,
      shelfLocation: 'CS-A1'
    });
    assert(bookRes.status === 201 && bookRes.data.book?.id, `Library book creation failed: ${bookRes.status}`);
    const bookId = bookRes.data.book.id;

    const circRes = await request(baseUrl, 'POST', '/api/v1/library/circulations', token, {
      bookId,
      bookTitle: 'Introduction to Algorithms (CLRS)',
      borrowerType: 'Student',
      borrowerId: 'stu-lib-01',
      borrowerName: 'Aarav Sharma',
      dueDate: '2026-12-01',
      status: 'Issued'
    });
    assert(circRes.status === 201 && circRes.data.circulation?.id, `Library circulation issue failed: ${circRes.status}`);

    const booksList = await request(baseUrl, 'GET', '/api/v1/library/books', token);
    const updatedBook = (booksList.data.books || []).find((b: any) => b.id === bookId);
    assert(updatedBook && Number(updatedBook.available_copies) === 4, 'Expected available_copies to decrement to 4 on book issue');
    console.log('   ✅ Library Books & Circulations CRUD + copy decrement verified');

    const vehRes = await request(baseUrl, 'POST', '/api/v1/transport/vehicles', token, {
      busNo: 'BUS-101',
      registrationNo: 'TS09UB4501',
      routeName: 'Hitech City - Madhapur Express',
      stops: ['Kondapur', 'Madhapur', 'Jubilee Hills'],
      driverName: 'Ramesh Naik',
      driverPhone: '+91 98480 11223',
      capacity: 42,
      occupied: 35,
      monthlyFee: 2500
    });
    assert(vehRes.status === 201 && vehRes.data.vehicle?.id, `Transport vehicle creation failed: ${vehRes.status}`);
    console.log('   ✅ Transport Fleet CRUD verified');

    const hostelRes = await request(baseUrl, 'POST', '/api/v1/hostel/allocations', token, {
      studentId: 'stu-hst-01',
      studentName: 'Rohan Reddy',
      classGrade: 'Grade 10',
      gender: 'Male',
      block: 'Ramanujan Block',
      roomNo: 'R-204',
      bedNo: 'B-2',
      wardenName: 'Suresh Verma',
      messPlan: 'Veg',
      hostelFee: 45000,
      feePaid: true
    });
    assert(hostelRes.status === 201 && hostelRes.data.allocation?.id, `Hostel allocation failed: ${hostelRes.status}`);

    const leaveRes = await request(baseUrl, 'POST', '/api/v1/hostel/leaves', token, {
      hostelStudentId: hostelRes.data.allocation.id,
      studentName: 'Rohan Reddy',
      roomNo: 'R-204',
      block: 'Ramanujan Block',
      leaveType: 'Weekend Pass',
      reason: 'Family Function',
      outDate: '2026-11-10',
      expectedReturnDate: '2026-11-12',
      guardianName: 'Prakash Reddy',
      guardianPhone: '+91 98490 22334'
    });
    assert(leaveRes.status === 201 && leaveRes.data.leave?.id, `Hostel leave pass creation failed: ${leaveRes.status}`);
    console.log('   ✅ Hostel Allocations & Gate Pass Leaves CRUD verified');

    const enqRes = await request(baseUrl, 'POST', '/api/v1/admissions/enquiries', token, {
      studentName: 'Ananya Rao',
      applyingForClass: 'Grade 6',
      parentName: 'Venkatesh Rao',
      parentPhone: '+91 90001 12233',
      source: 'Website',
      status: 'Counseling Scheduled'
    });
    assert(enqRes.status === 201 && enqRes.data.enquiry?.id, `Admission enquiry failed: ${enqRes.status}`);

    const hwRes = await request(baseUrl, 'POST', '/api/v1/academics/homework', token, {
      title: 'Quadratic Equations Problem Set',
      subject: 'Mathematics',
      classGrade: 'Grade 10',
      section: 'A',
      dueDate: '2026-11-15',
      maxMarks: 25
    });
    assert(hwRes.status === 201 && hwRes.data.homework?.id, `Homework assignment failed: ${hwRes.status}`);

    const evRes = await request(baseUrl, 'POST', '/api/v1/events', token, {
      title: 'Annual Science & Robotics Expo',
      date: '2026-12-05',
      category: 'Academic',
      audience: 'All',
      location: 'Main Auditorium'
    });
    assert(evRes.status === 201 && evRes.data.event?.id, `School event creation failed: ${evRes.status}`);

    const invRes = await request(baseUrl, 'POST', '/api/v1/inventory/assets', token, {
      itemName: 'Interactive Flat Panel 75-inch',
      category: 'IT Hardware',
      quantity: 12,
      unit: 'Units',
      location: 'Smart Classrooms',
      condition: 'Good'
    });
    assert(invRes.status === 201 && invRes.data.asset?.id, `Inventory asset creation failed: ${invRes.status}`);
    console.log('   ✅ Admissions, Homework, Events & Inventory CRUD verified');

    // 4. Test Bidirectional Sync Push & Pull for New Entities
    console.log('3. Testing Bidirectional Sync Push & Pull across Domain Modules...');
    const syncBookId = `sync-book-${crypto.randomUUID()}`;
    const syncPushRes = await request(baseUrl, 'POST', '/api/v1/sync/push', token, {
      operations: [
        {
          operationId: `op-${crypto.randomUUID()}`,
          idempotencyKey: `idem-${crypto.randomUUID()}`,
          entityType: 'library_book',
          action: 'CREATE',
          recordId: syncBookId,
          expectedVersion: 1,
          clientTimestamp: new Date().toISOString(),
          payload: {
            id: syncBookId,
            title: 'Clean Architecture',
            author: 'Robert C. Martin',
            isbn: '978-0134494166',
            category: 'Software Engineering',
            totalCopies: 3,
            availableCopies: 3
          }
        }
      ]
    });
    assert(
      syncPushRes.status === 200 && syncPushRes.data.results?.committed?.length === 1,
      `Sync push for library_book failed: ${JSON.stringify(syncPushRes.data)}`
    );

    const syncPullRes = await request(baseUrl, 'GET', '/api/v1/sync/pull?since=0', token);
    assert(syncPullRes.status === 200, 'Sync pull failed');
    const pulledBooks = syncPullRes.data.delta?.libraryBooks || [];
    assert(
      pulledBooks.some((b: any) => b.id === syncBookId),
      'Expected synced library_book to appear in GET /api/v1/sync/pull delta'
    );
    console.log('   ✅ Bidirectional Sync Push & Pull for extended domain entities verified');

    // 5. Test Encrypted Database Backup Upload -> Verify -> Restore & Cross-Tenant Isolation
    console.log('4. Testing Encrypted Database Snapshot Upload, SHA-256 Verification & Restore...');
    const backupStudentId = `stu-bkp-${crypto.randomUUID()}`;
    await request(baseUrl, 'POST', '/api/v1/sync/push', token, {
      operations: [
        {
          operationId: `op-${crypto.randomUUID()}`,
          idempotencyKey: `idem-${crypto.randomUUID()}`,
          entityType: 'student',
          action: 'CREATE',
          recordId: backupStudentId,
          expectedVersion: 1,
          clientTimestamp: new Date().toISOString(),
          payload: {
            id: backupStudentId,
            admissionNo: `ADM-${Date.now()}`,
            firstName: 'Siddharth',
            lastName: 'Varma',
            classGrade: 'Grade 9',
            section: 'A',
            parentPhone: '+91 98765 43210',
            status: 'Active'
          }
        }
      ]
    });

    const uploadRes = await request(baseUrl, 'POST', '/api/v1/sync/backup/upload', token, {});
    assert(
      uploadRes.status === 200 && uploadRes.data.success === true && uploadRes.data.snapshotId,
      `Encrypted backup upload failed: ${JSON.stringify(uploadRes.data)}`
    );
    const snapshotId = uploadRes.data.snapshotId;
    const sha256Checksum = uploadRes.data.sha256Checksum;

    const verifyRes = await request(baseUrl, 'GET', `/api/v1/sync/backup/verify/${snapshotId}`, token);
    assert(
      verifyRes.status === 200 && verifyRes.data.verified === true && verifyRes.data.sha256Checksum === sha256Checksum,
      `Backup snapshot verification failed: ${JSON.stringify(verifyRes.data)}`
    );
    console.log(`   ✅ Snapshot ${snapshotId} encrypted & verified (SHA-256: ${sha256Checksum.slice(0, 16)}...)`);

    // Delete student and then restore from encrypted snapshot
    await request(baseUrl, 'POST', '/api/v1/sync/push', token, {
      operations: [
        {
          operationId: `op-${crypto.randomUUID()}`,
          idempotencyKey: `idem-${crypto.randomUUID()}`,
          entityType: 'student',
          action: 'DELETE',
          recordId: backupStudentId,
          expectedVersion: 2,
          clientTimestamp: new Date().toISOString(),
          payload: { id: backupStudentId }
        }
      ]
    });

    const restoreRes = await request(baseUrl, 'POST', '/api/v1/sync/backup/restore', token, {
      snapshotId,
      expectedChecksum: sha256Checksum
    });
    assert(
      restoreRes.status === 200 && restoreRes.data.success === true && restoreRes.data.restoredCounts?.students >= 1,
      `Backup restore failed: ${JSON.stringify(restoreRes.data)}`
    );

    // Verify cross-tenant restore is blocked
    const crossTenantRestore = await request(baseUrl, 'POST', '/api/v1/sync/backup/restore', rivalToken, {
      snapshotData: {
        institutionId: 'INST-MASTER-TEST',
        students: [{ id: backupStudentId, firstName: 'Hijacked' }]
      }
    });
    assert(crossTenantRestore.status === 403, `Expected 403 on cross-tenant restore, got ${crossTenantRestore.status}`);
    console.log('   ✅ Encrypted Snapshot Restore & Cross-Tenant Restore Protection (403) verified');

    // Simulate Vercel's read-only deployment filesystem without contacting external storage.
    const previousServerless = process.env.VERCEL;
    const previousR2 = { account: process.env.R2_ACCOUNT_ID, access: process.env.R2_ACCESS_KEY_ID, secret: process.env.R2_SECRET_ACCESS_KEY, bucket: process.env.R2_BUCKET_NAME };
    process.env.VERCEL = '1';
    delete process.env.R2_ACCOUNT_ID; delete process.env.R2_ACCESS_KEY_ID; delete process.env.R2_SECRET_ACCESS_KEY; delete process.env.R2_BUCKET_NAME;
    try {
      const unavailableUpload = await request(baseUrl, 'POST', '/api/v1/sync/backup/upload', token, {});
      assert(unavailableUpload.status === 503 && unavailableUpload.data.code === 'BACKUP_OBJECT_STORAGE_UNAVAILABLE', `Serverless upload must fail closed: ${JSON.stringify(unavailableUpload.data)}`);
      const unavailableStatus = await request(baseUrl, 'GET', '/api/v1/sync/backup/status', token);
      assert(unavailableStatus.status === 200 && unavailableStatus.data.storageAvailable === false, `Serverless status must report unavailable storage: ${JSON.stringify(unavailableStatus.data)}`);
      const unavailableVerify = await request(baseUrl, 'GET', '/api/v1/sync/backup/verify/backup-missing', token);
      assert(unavailableVerify.status === 503 && unavailableVerify.data.code === 'BACKUP_OBJECT_STORAGE_UNAVAILABLE', `Serverless verify must not read local disk: ${JSON.stringify(unavailableVerify.data)}`);
      const unavailableRestore = await request(baseUrl, 'POST', '/api/v1/sync/backup/restore', token, { snapshotId: 'backup-missing' });
      assert(unavailableRestore.status === 503 && unavailableRestore.data.code === 'BACKUP_OBJECT_STORAGE_UNAVAILABLE', `Serverless restore must not read local disk: ${JSON.stringify(unavailableRestore.data)}`);
      console.log('   ✅ Serverless backup upload/status/verify/restore fail safely without ephemeral filesystem writes');
    } finally {
      if (previousServerless === undefined) delete process.env.VERCEL; else process.env.VERCEL = previousServerless;
      if (previousR2.account !== undefined) process.env.R2_ACCOUNT_ID = previousR2.account;
      if (previousR2.access !== undefined) process.env.R2_ACCESS_KEY_ID = previousR2.access;
      if (previousR2.secret !== undefined) process.env.R2_SECRET_ACCESS_KEY = previousR2.secret;
      if (previousR2.bucket !== undefined) process.env.R2_BUCKET_NAME = previousR2.bucket;
    }

    console.log('\n==================================================================');
    console.log('✅ ALL MASTER SCHEMA, MODULE SYNC & BACKUP/RESTORE TESTS PASSED');
    console.log('==================================================================\n');
  } finally {
    const restored = JSON.parse(initialStateSnapshot);
    const currentState = db.getLocalState();
    Object.keys(currentState).forEach(k => delete (currentState as any)[k]);
    Object.assign(currentState, restored);
    db.saveLocalState();
    try {
      const fs = await import('fs');
      const path = await import('path');
      const testBackupDir = path.join(process.cwd(), 'data', 'backups', 'INST-MASTER-TEST');
      if (fs.existsSync(testBackupDir)) {
        fs.rmSync(testBackupDir, { recursive: true, force: true });
      }
    } catch {}
    server.close();
  }
}

runTests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Test execution failed:', err);
    process.exit(1);
  });
