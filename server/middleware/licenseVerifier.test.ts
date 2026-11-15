import { licenseVerifier, LicenseVerifiedRequest } from './licenseVerifier';

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    testsFailed++;
  }
}

async function runTests(): Promise<void> {
  console.log('TEQVERSE CENTRAL LICENSE VERIFIER TESTS');

  let statusCode = 0;
  let responseBody: any = null;
  let nextCalled = false;
  const req: any = { headers: {}, query: {}, params: {}, body: {} };
  const res: any = {
    status(code: number) { statusCode = code; return this; },
    json(body: any) { responseBody = body; return this; }
  };

  await licenseVerifier(req as LicenseVerifiedRequest, res, () => { nextCalled = true; });
  assert(statusCode === 401, 'Unauthenticated requests are rejected');
  assert(responseBody?.code === 'AUTH_REQUIRED', 'Missing authentication returns AUTH_REQUIRED');
  assert(nextCalled === false, 'Unauthenticated request never reaches protected API');

  console.log(`TOTAL TESTS PASSED: ${testsPassed}`);
  console.log(`TOTAL TESTS FAILED: ${testsFailed}`);
  if (testsFailed > 0) process.exit(1);
}

runTests().catch(error => {
  console.error('License verifier tests failed:', error);
  process.exit(1);
});
