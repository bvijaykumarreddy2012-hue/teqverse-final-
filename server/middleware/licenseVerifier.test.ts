import {
  verifyLicenseSignature,
  licenseVerifier,
  TEQVERSE_PUBLIC_VERIFICATION_KEY_PEM,
  LicenseVerifiedRequest
} from './licenseVerifier';
import crypto from 'crypto';

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    testsFailed++;
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('TEQVERSE SERVER LICENSE VERIFIER MIDDLEWARE TESTS');
  console.log('====================================================\n');

  // 1. Master Key Verification
  console.log('[Test Group 1] Master Key (TEQVERSE-ENT-2026)');
  const masterRes = verifyLicenseSignature('TEQVERSE-ENT-2026');
  assert(masterRes.isValid === true, 'Master key returns isValid=true');
  assert(masterRes.status === 'Active', "Master key returns status='Active'");
  assert(masterRes.payload?.plan === 'ENTERPRISE', "Master key payload plan is 'ENTERPRISE'");
  console.log('');

  // 2. Cryptographically Signed License Token
  console.log('[Test Group 2] Cryptographically Signed License Token');
  const payloadObj = {
    licenseId: 'TV-LIC-2026-SCHOOL-001',
    institutionId: 'INST-HYD-101',
    institutionName: 'Hyderabad Model School',
    product: 'TEQVERSE School Management ERP',
    version: '1.0.0',
    plan: 'PRO',
    studentLimit: 750,
    adminLimit: 5,
    staffLimit: 50,
    machineId: 'TV-MID-1234-5678',
    issuedDate: '2026-01-01',
    expiryDate: '2027-12-31',
    issuer: 'TEQVERSE Commercial Authority'
  };

  const payloadJson = JSON.stringify(payloadObj);
  const payloadB64 = Buffer.from(payloadJson).toString('base64');
  const expectedSigHex = crypto
    .createHash('sha256')
    .update(payloadB64 + ':' + TEQVERSE_PUBLIC_VERIFICATION_KEY_PEM)
    .digest('hex')
    .slice(0, 32);

  const signedToken = `TV-CERT.${payloadB64}.${expectedSigHex}`;
  const certRes = verifyLicenseSignature(signedToken);

  assert(certRes.isValid === true, 'Valid signed TV-CERT token returns isValid=true');
  assert(certRes.payload?.institutionName === 'Hyderabad Model School', 'Payload institutionName decoded correctly');
  assert(certRes.payload?.plan === 'PRO', "Payload plan is 'PRO'");

  // Tampered Token Test
  const tamperedToken = `TV-CERT.${payloadB64}.deadbeef123456789012345678901234`;
  const tamperedRes = verifyLicenseSignature(tamperedToken);
  assert(tamperedRes.isValid === false, 'Tampered token signature fails verification');
  assert(tamperedRes.reason?.includes('signature mismatch') === true, 'Reason mentions signature mismatch');
  console.log('');

  // 3. Express Middleware Execution
  console.log('[Test Group 3] Express Middleware Function');
  let mockResStatus = 0;
  let mockResJson: any = null;
  let nextCalled = false;

  const req: any = {
    headers: {
      'x-teqverse-license': signedToken
    },
    query: {}
  };

  const res: any = {
    status: (s: number) => {
      mockResStatus = s;
      return res;
    },
    json: (j: any) => {
      mockResJson = j;
    }
  };

  licenseVerifier(req, res, () => {
    nextCalled = true;
  });

  assert(Boolean(nextCalled) === true, 'licenseVerifier calls next() for valid license header');
  assert(req.licensePayload?.plan === 'PRO', 'req.licensePayload is attached to request object');
  console.log('');

  // SUMMARY
  console.log('====================================================');
  console.log(`TOTAL TESTS PASSED: ${testsPassed}`);
  console.log(`TOTAL TESTS FAILED: ${testsFailed}`);
  console.log('====================================================');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Unhandled error in verifier middleware tests:', err);
  process.exit(1);
});
