/**
 * TEQVERSE ERP — Real Document Uploads & Storage Vault Test Suite
 * Validates binary uploads, magic byte validation, 15MB size limit,
 * SHA256 integrity, signed download tokens, and absence of fake placeholders.
 */

import express from 'express';
import crypto from 'crypto';
import { db } from '../server/db/connection';
import { generateToken } from '../server/middleware/auth';
import documentRoutes from '../server/routes/documentRoutes';

interface TestResult {
  id: number;
  testCase: string;
  expected: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  durationMs: number;
}

const results: TestResult[] = [];

async function runTests() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — REAL DOCUMENT UPLOADS & VAULT TEST SUITE');
  console.log('========================================================================\n');

  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use('/api/v1/documents', documentRoutes);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Test Server] Ephemeral document vault test runner at: ${baseUrl}\n`);

  let targetInstitutionId = 'inst-001';
  if (db.engine === 'PostgreSQL') {
    try {
      const instRows = await db.query('SELECT id FROM institutions LIMIT 1');
      if (instRows.length > 0) {
        targetInstitutionId = instRows[0].id;
      }
    } catch {}
  }

  const superAdminToken = generateToken({
    id: 'usr-superadmin-doc',
    username: 'superadmin',
    email: 'admin@teqverse.edu',
    fullName: 'Master Super Admin',
    role: 'Super Admin',
    institutionId: targetInstitutionId
  }).token;

  // -------------------------------------------------------------------------
  // TEST 1: Storage Vault Status & Configuration
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/documents/storage-status`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 200 && data.maxFileSizeBytes === 15 * 1024 * 1024 && Array.isArray(data.allowedExtensions);
    results.push({
      id: 1,
      testCase: 'Verify Vault Status, 15MB Limit & Allowed Extensions',
      expected: 'HTTP 200, maxFileSizeBytes: 15728640, allowedExtensions listed',
      actual: `HTTP ${res.status}, provider: ${data.activeProvider}, maxBytes: ${data.maxFileSizeBytes}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 2: Reject Empty / Missing Binary Content
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/documents/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({
        fileName: 'empty_test.pdf',
        mimeType: 'application/pdf',
        contentBase64: ''
      })
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 400 && data.code === 'MISSING_FILE_CONTENT';
    results.push({
      id: 2,
      testCase: 'Reject Upload with Missing / Empty Binary File Content',
      expected: 'HTTP 400, code: MISSING_FILE_CONTENT',
      actual: `HTTP ${res.status}, code: ${data.code}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 3: Reject Magic Byte Mismatch (Corrupt or Spoofed File)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    // A file declaring to be PDF but having plain ASCII text bytes (no %PDF header)
    const fakePdfBytes = Buffer.from('This is a plain text file masquerading as a PDF document');
    const res = await fetch(`${baseUrl}/api/v1/documents/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({
        fileName: 'spoofed_document.pdf',
        mimeType: 'application/pdf',
        contentBase64: fakePdfBytes.toString('base64')
      })
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 400 && data.code === 'MAGIC_BYTE_MISMATCH';
    results.push({
      id: 3,
      testCase: 'Reject Spoofed / Corrupt File Failing Magic Byte Validation',
      expected: 'HTTP 400, code: MAGIC_BYTE_MISMATCH',
      actual: `HTTP ${res.status}, code: ${data.code}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 4: Real PDF Upload with Valid %PDF Header & Metadata
  // -------------------------------------------------------------------------
  let uploadedDocId = '';
  let uploadedDownloadUrl = '';
  const validPdfBuffer = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Title (Real Student Aadhaar Verification Document) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF'
  );
  const expectedSha256 = crypto.createHash('sha256').update(validPdfBuffer).digest('hex');

  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/documents/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({
        title: 'Scholar Real Aadhaar Card',
        fileName: 'scholar_aadhaar_verified.pdf',
        mimeType: 'application/pdf',
        contentBase64: validPdfBuffer.toString('base64'),
        category: 'Aadhaar Card',
        entityType: 'student',
        accessScope: 'INSTITUTION'
      })
    });
    const data = await res.json().catch(() => ({}));
    const pass = res.status === 201 && data.success === true && Boolean(data.document?.id);
    if (pass) {
      uploadedDocId = data.document.id;
      uploadedDownloadUrl = data.document.downloadUrl;
    }
    results.push({
      id: 4,
      testCase: 'Upload Valid PDF Document to Vault with Magic Bytes & Checksum',
      expected: 'HTTP 201, success: true, document record returned with downloadUrl',
      actual: `HTTP ${res.status}, success: ${data.success}, docId: ${data.document?.id}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 5: Verify Document Record Persistence & SHA256 Checksum Integrity
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let dbMatch = false;
    let actualChecksum = '';

    if (db.engine === 'PostgreSQL' && uploadedDocId) {
      try {
        const rows = await db.query('SELECT sha256_checksum, size_bytes FROM documents WHERE id = $1', [uploadedDocId]);
        if (rows.length > 0) {
          actualChecksum = rows[0].sha256_checksum;
          dbMatch = actualChecksum === expectedSha256;
        }
      } catch (e: any) {
        console.warn('Postgres doc verify note:', e.message);
      }
    } else if (uploadedDocId) {
      const curState = db.getLocalState();
      const doc = (curState.documents || []).find((d: any) => d.id === uploadedDocId);
      actualChecksum = doc?.sha256_checksum || '';
      dbMatch = actualChecksum === expectedSha256;
    }

    results.push({
      id: 5,
      testCase: 'Verify Database Persistence & SHA256 Integrity Checksum Match',
      expected: `sha256: ${expectedSha256}`,
      actual: `sha256: ${actualChecksum}, match: ${dbMatch}`,
      status: dbMatch ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 6: Download Document Binary Content via Signed URL
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const downloadEndpoint = `${baseUrl}${uploadedDownloadUrl}`;
    const res = await fetch(downloadEndpoint);
    const downloadedBuf = Buffer.from(await res.arrayBuffer());
    const pass = res.status === 200 && downloadedBuf.length === validPdfBuffer.length && downloadedBuf.toString('ascii').startsWith('%PDF');
    results.push({
      id: 6,
      testCase: 'Download Real Document Bytes via Cryptographically Signed URL',
      expected: 'HTTP 200, matching byte length and %PDF header',
      actual: `HTTP ${res.status}, bytes received: ${downloadedBuf.length}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 7: Reject Tampered / Forged Download Signature
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const tamperedEndpoint = `${baseUrl}${uploadedDownloadUrl.replace(/sig=[a-f0-9]+/i, 'sig=forged_invalid_signature_xyz')}`;
    const res = await fetch(tamperedEndpoint);
    const pass = res.status === 403;
    results.push({
      id: 7,
      testCase: 'Reject Download Access with Tampered / Forged Cryptographic Signature',
      expected: 'HTTP 403 Forbidden (Tampered Signature Rejected)',
      actual: `HTTP ${res.status}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // Close server
  server.close();

  // Print results summary
  console.log('------------------------------------------------------------------------');
  console.log('TEST CASE EXECUTION SUMMARY:');
  console.log('------------------------------------------------------------------------');
  let passCount = 0;
  for (const r of results) {
    if (r.status === 'PASS') passCount++;
    console.log(`[${r.status}] #${r.id} ${r.testCase} (${r.durationMs}ms)`);
    console.log(`       Expected: ${r.expected}`);
    console.log(`       Actual:   ${r.actual}`);
  }
  console.log('------------------------------------------------------------------------');
  console.log(`Total: ${results.length} | Passed: ${passCount} | Failed: ${results.length - passCount}`);
  console.log('========================================================================\n');

  if (passCount !== results.length) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
