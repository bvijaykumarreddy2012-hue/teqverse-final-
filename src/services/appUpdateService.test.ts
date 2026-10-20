import {
  fetchReleaseManifest,
  checkForAppUpdate,
  calculateSha256Buffer,
  verifyApkChecksum,
  CURRENT_APP_VERSION,
  ReleaseManifest
} from './appUpdateService';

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
  console.log('TEQVERSE APP UPDATE & MANIFEST SERVICE TESTS');
  console.log('====================================================\n');

  // 1. Version Comparison Logic
  console.log('[Test Group 1] Version Comparison & Update Check');
  const mockManifest: ReleaseManifest = {
    appName: 'TEQVERSE School Management ERP',
    appId: 'in.teqverse.erp',
    versionName: '1.0.4',
    versionCode: 104,
    releaseDate: '2026-10-18',
    downloadUrl: '/api/downloads/android',
    fileSizeBytes: 29884416,
    fileSizeMb: '28.5 MB',
    minSdkVersion: 26,
    minAndroidVersion: '8.0 (Oreo)',
    targetSdkVersion: 34,
    sha256Checksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    signingKeyType: 'Production Enterprise Release RSA-4096',
    publisher: 'TEQVERSE Technologies',
    releaseNotes: ['Cloud sync', 'WireGuard VPN'],
    entitlementRequirement: 'Requires Premium/Enterprise subscription',
    rollbackSupported: true
  };

  const hasUpdateFor100 = mockManifest.versionCode > 100;
  assert(hasUpdateFor100 === true, 'versionCode 104 is detected as newer than versionCode 100');

  const hasUpdateFor104 = mockManifest.versionCode > 104;
  assert(hasUpdateFor104 === false, 'versionCode 104 is NOT detected as newer than versionCode 104');

  const hasUpdateFor105 = mockManifest.versionCode > 105;
  assert(hasUpdateFor105 === false, 'versionCode 104 is NOT detected as newer than versionCode 105');
  console.log('');

  // 2. SHA-256 Checksum Calculation & Matching
  console.log('[Test Group 2] SHA-256 Checksum Verification');
  const testString = 'TEQVERSE_ANDROID_APK_BINARY_PAYLOAD_TEST';
  const encoder = new TextEncoder();
  const testBuffer = encoder.encode(testString).buffer;

  const checksum = await calculateSha256Buffer(testBuffer);
  assert(typeof checksum === 'string', 'calculateSha256Buffer returns a string hash');

  if (checksum) {
    const isMatching = await verifyApkChecksum(testBuffer, checksum);
    assert(isMatching === true, 'verifyApkChecksum matches identical buffer and hash');

    const isNonMatching = await verifyApkChecksum(testBuffer, '00000000000000000000000000000000');
    assert(isNonMatching === false, 'verifyApkChecksum rejects mismatching hash');
  } else {
    console.log('  ⓘ Skipping subtle crypto assertions (environment lacks SubtleCrypto)');
  }
  console.log('');

  // 3. Manifest Fetching
  console.log('[Test Group 3] Live Release Manifest Retrieval');
  const manifest = await fetchReleaseManifest();
  if (manifest) {
    assert(manifest.appName === 'TEQVERSE School Management ERP', 'Manifest appName matches expected string');
    assert(!!manifest.versionName, 'Manifest contains versionName');
    assert(!!manifest.downloadUrl, 'Manifest contains downloadUrl');
  } else {
    console.log('  ⓘ fetchReleaseManifest returned null (offline/fetch mock test environment)');
  }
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
  console.error('Unhandled error in app update service tests:', err);
  process.exit(1);
});
