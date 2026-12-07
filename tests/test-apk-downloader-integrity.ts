import { verifyApkDownloadIntegrity } from '../src/utils/apkDownloader';
import { calculateSha256Buffer } from '../src/services/appUpdateService';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string): void {
  if (condition) {
    passed += 1;
    console.log(`[PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`[FAIL] ${label}`);
  }
}

async function expectReject(task: Promise<unknown>, label: string): Promise<void> {
  try {
    await task;
    assert(false, label);
  } catch {
    assert(true, label);
  }
}

async function run(): Promise<void> {
  const bytes = new Uint8Array(600_000);
  bytes.set([0x50, 0x4b, 0x03, 0x04], 0);
  for (let i = 4; i < bytes.length; i += 1) bytes[i] = i % 251;
  const buffer = bytes.buffer as ArrayBuffer;
  const checksum = await calculateSha256Buffer(buffer);

  assert(/^[a-f0-9]{64}$/i.test(checksum), 'SHA-256 calculation returns a 64-character digest');

  const verified = await verifyApkDownloadIntegrity(buffer, checksum, bytes.byteLength);
  assert(verified === checksum, 'Valid APK binary passes size and SHA-256 verification');

  await expectReject(
    verifyApkDownloadIntegrity(buffer, '0'.repeat(64), bytes.byteLength),
    'APK with mismatched SHA-256 is rejected'
  );
  await expectReject(
    verifyApkDownloadIntegrity(buffer, checksum, bytes.byteLength + 1),
    'APK with mismatched file size is rejected'
  );
  await expectReject(
    verifyApkDownloadIntegrity(buffer, '', bytes.byteLength),
    'APK without a release checksum is rejected'
  );

  const invalidBytes = new Uint8Array(bytes.byteLength);
  invalidBytes.fill(0x41);
  await expectReject(
    verifyApkDownloadIntegrity(invalidBytes.buffer as ArrayBuffer, checksum, invalidBytes.byteLength),
    'Non-APK binary is rejected even when its checksum matches'
  );

  console.log(`APK integrity tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch(error => {
  console.error('APK integrity test runner failed:', error);
  process.exit(1);
});
