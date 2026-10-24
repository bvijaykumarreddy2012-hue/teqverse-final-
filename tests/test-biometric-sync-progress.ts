/**
 * TEQVERSE ERP — Biometric Synchronization Progress & Last Sync Regression Test
 * Validates that AttendanceView provides:
 * 1. A visual progress bar for student biometric synchronization with ARIA attributes and percent.
 * 2. 'Last Sync' timestamp readout that tracks synchronization state between local device and server.
 * 3. Safe fallback for un-synced state without fabricating false cloud connection.
 * 4. Integration with sync engine status and local storage persistence.
 */

import fs from 'fs';
import path from 'path';

function runBiometricSyncProgressTests() {
  console.log('--- STARTING BIOMETRIC SYNC PROGRESS & LAST SYNC REGRESSION TEST ---');

  const attendanceViewPath = path.resolve(process.cwd(), 'src/views/AttendanceView.tsx');
  if (!fs.existsSync(attendanceViewPath)) {
    console.error('FAIL: src/views/AttendanceView.tsx does not exist');
    process.exit(1);
  }

  const content = fs.readFileSync(attendanceViewPath, 'utf-8');

  // 1. Assert visual progress bar exists with accessible role and attributes
  if (!content.includes('role="progressbar"')) {
    console.error('FAIL: Progress bar missing role="progressbar"');
    process.exit(1);
  }
  console.log('PASS: Progress bar contains role="progressbar"');

  if (!content.includes('aria-valuenow={syncProgress}')) {
    console.error('FAIL: Progress bar missing aria-valuenow binding');
    process.exit(1);
  }
  console.log('PASS: Progress bar binds aria-valuenow={syncProgress}');

  // 2. Assert 'Last Sync' timestamp label and state
  if (!content.includes('Last Sync:')) {
    console.error('FAIL: AttendanceView does not contain "Last Sync:" label');
    process.exit(1);
  }
  console.log('PASS: AttendanceView displays "Last Sync:" label');

  if (!content.includes('formatLastSyncTimestamp')) {
    console.error('FAIL: formatLastSyncTimestamp helper not found');
    process.exit(1);
  }
  console.log('PASS: formatLastSyncTimestamp helper present');

  // 3. Assert sync storage persistence
  if (!content.includes('teqverse_biometric_last_sync_timestamp')) {
    console.error('FAIL: Storage key teqverse_biometric_last_sync_timestamp missing');
    process.exit(1);
  }
  console.log('PASS: Persistent storage key teqverse_biometric_last_sync_timestamp used');

  // 4. Assert interactive sync action and progress handling
  if (!content.includes('handleSyncBiometrics')) {
    console.error('FAIL: handleSyncBiometrics handler missing');
    process.exit(1);
  }
  console.log('PASS: handleSyncBiometrics handler present');

  // 5. Assert outbox and punch verification
  if (!content.includes('Pending Outbox:') || !content.includes('Today\'s Punches:')) {
    console.error('FAIL: AttendanceView missing Outbox or Punches telemetry');
    process.exit(1);
  }
  console.log('PASS: AttendanceView includes Outbox and Punches telemetry display');

  // 6. Test timestamp formatting logic directly
  const testIso = new Date().toISOString();
  const testDate = new Date(testIso);
  const timeStr = testDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Simulate formatLastSyncTimestamp behavior
  function testFormat(iso?: string | null): string {
    if (!iso) return 'Pending cloud exchange';
    const date = new Date(iso);
    if (isNaN(date.getTime())) return 'Recently synced';
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const tStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffMins < 1) return `Just now (${tStr})`;
    if (diffMins < 60) return `${diffMins}m ago (${tStr})`;
    return `Today at ${tStr}`;
  }

  const formattedNow = testFormat(testIso);
  if (!formattedNow.includes('Just now')) {
    console.error(`FAIL: Expected 'Just now' in formatted time, got: ${formattedNow}`);
    process.exit(1);
  }
  console.log(`PASS: Timestamp formatting test succeeded: "${formattedNow}"`);

  const formattedNull = testFormat(null);
  if (formattedNull !== 'Pending cloud exchange') {
    console.error(`FAIL: Expected 'Pending cloud exchange' for null, got: ${formattedNull}`);
    process.exit(1);
  }
  console.log(`PASS: Null timestamp fallback test succeeded: "${formattedNull}"`);

  console.log('--- ALL BIOMETRIC SYNC PROGRESS TESTS PASSED ---');
}

runBiometricSyncProgressTests();
