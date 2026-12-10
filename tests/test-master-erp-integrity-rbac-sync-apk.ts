/**
 * TEQVERSE School ERP — Master Integrity Regression Test Suite
 *
 * Verifies:
 * 1. Zero fake/dummy/fabricated data in charts, bars, KPIs, and operational views.
 * 2. Centralized RBAC fail-closed matrix across Platform Owner, Developer, School Admin, Principal, Teacher, Parent.
 * 3. Notification privacy sanitization (no financial/PII lock-screen leakage) and deduplication.
 * 4. Strict fail-closed SHA-256 APK checksum verification & Android in-place update infrastructure.
 * 5. Owner Central Dashboard live DB aggregates & non-disruptive Web refresh / pull-to-refresh wiring.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hasPermission } from '../src/services/permissionService';
import { verifyApkChecksum } from '../src/services/appUpdateService';
import { sanitizePushContent } from '../server/services/pushNotificationService';
import { createInAppNotification } from '../server/routes/serviceRequestRoutes';
import { db } from '../server/db/connection';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

async function runTests() {
  console.log('=== TEQVERSE Master ERP Integrity, RBAC, Sync, Notifications & APK Update Suite ===');

  // -------------------------------------------------------------------------
  // 1. ZERO FAKE / DUMMY DATA IN CHARTS, BARS & KPIs
  // -------------------------------------------------------------------------
  {
    const revenueWidget = readProjectFile('src/components/RevenueTrendChartWidget.tsx');
    assert.ok(!revenueWidget.includes('baselineMonthlyTarget'), 'RevenueTrendChartWidget must not fabricate baselineMonthlyTarget');
    assert.ok(!revenueWidget.includes('categoryFactor'), 'RevenueTrendChartWidget must not apply synthetic categoryFactor');

    const offlineAnalytics = readProjectFile('src/views/OfflineAnalyticsDashboardView.tsx');
    assert.ok(!offlineAnalytics.includes('428'), 'OfflineAnalyticsDashboardView must not fall back to fake 428 student count');
    assert.ok(!offlineAnalytics.includes('96.4%'), 'OfflineAnalyticsDashboardView must not hardcode 96.4% attendance');
    assert.ok(!offlineAnalytics.includes('0.915'), 'OfflineAnalyticsDashboardView must not fabricate 91.5% fee realization');
    assert.ok(!offlineAnalytics.includes('Oct 19'), 'OfflineAnalyticsDashboardView must not hardcode Oct 19..25 dates');

    const attendanceCard = readProjectFile('src/components/AttendanceRatioTrendCard.tsx');
    assert.ok(!attendanceCard.includes('+1.2% vs avg'), 'AttendanceRatioTrendCard must not hardcode +1.2% vs avg');
    assert.ok(!attendanceCard.includes('Full Shift'), 'AttendanceRatioTrendCard must not hardcode Full Shift');

    const quickStats = readProjectFile('src/components/QuickStatsCardWidget.tsx');
    assert.ok(!quickStats.includes('Mid-Term Examinations'), 'QuickStatsCardWidget must not fall back to fake Mid-Term Examinations');

    const execFee = readProjectFile('src/components/ExecutiveFeeDashboardWidget.tsx');
    assert.ok(!execFee.includes('60000'), 'ExecutiveFeeDashboardWidget must not multiply student count by synthetic 60000');

    const feesView = readProjectFile('src/views/FeesView.tsx');
    assert.ok(!feesView.includes('store.students.length * 60000'), 'FeesView must not synthesize fee totals from students * 60000');

    const examsView = readProjectFile('src/views/ExamsView.tsx');
    assert.ok(!examsView.includes('handleAutoFillSampleMarks'), 'ExamsView must not expose random sample score filler');

    const accountsView = readProjectFile('src/views/AccountsView.tsx');
    assert.ok(!accountsView.includes('1200000'), 'AccountsView must not hardcode synthetic departmental budget 1200000');

    const staffModal = readProjectFile('src/components/StaffProfileModal.tsx');
    assert.ok(!staffModal.includes('96.8% Present'), 'StaffProfileModal must not hardcode 96.8% Present');

    const biometricModal = readProjectFile('src/components/BiometricAttendanceModal.tsx');
    assert.ok(!biometricModal.includes("'98.5%'") && !biometricModal.includes("'98.7%'"), 'BiometricAttendanceModal must not hardcode fake match scores');

    console.log('  [PASS] 1. Zero fake/dummy data verified across all 10 chart/KPI/operational views');
  }

  // -------------------------------------------------------------------------
  // 2. CENTRALIZED RBAC MATRIX & FAIL-CLOSED AUTHORIZATION
  // -------------------------------------------------------------------------
  {
    // Platform Owner and Developer are isolated from direct school ERP modules
    assert.equal(hasPermission('Platform Owner', 'students', 'read'), false);
    assert.equal(hasPermission('Platform Owner', 'fees', 'create'), false);
    assert.equal(hasPermission('Developer', 'students', 'read'), false);
    assert.equal(hasPermission('Developer', 'fees', 'delete'), false);

    // School Admin has institutional authority
    assert.equal(hasPermission('School Admin', 'students', 'create'), true);
    assert.equal(hasPermission('School Admin', 'fees', 'update'), true);
    assert.equal(hasPermission('School Admin', 'roles', 'update'), true);

    // Principal has academic oversight and read-only financial visibility
    assert.equal(hasPermission('Principal', 'students', 'read'), true);
    assert.equal(hasPermission('Principal', 'exams', 'approve'), true);
    assert.equal(hasPermission('Principal', 'fees', 'delete'), false);

    // Teacher has academic read/write where appropriate, but cannot alter fees/payroll/roles
    assert.equal(hasPermission('Teacher', 'students', 'read'), true);
    assert.equal(hasPermission('Teacher', 'attendance', 'create'), true);
    assert.equal(hasPermission('Teacher', 'fees', 'delete'), false);
    assert.equal(hasPermission('Teacher', 'payroll', 'update'), false);
    assert.equal(hasPermission('Teacher', 'roles', 'create'), false);

    // Parent has read-only linked-child access, never mutating school records
    assert.equal(hasPermission('Parent', 'students', 'create'), false);
    assert.equal(hasPermission('Parent', 'students', 'delete'), false);
    assert.equal(hasPermission('Parent', 'fees', 'delete'), false);
    assert.equal(hasPermission('Parent', 'attendance', 'create'), false);

    // Unknown roles/modules fail closed
    assert.equal(hasPermission('UnknownRole' as any, 'students', 'read'), false);
    assert.equal(hasPermission('School Admin', 'non_existent_module' as any, 'read'), false);

    console.log('  [PASS] 2. Centralized RBAC fail-closed matrix verified for all roles');
  }

  // -------------------------------------------------------------------------
  // 3. NOTIFICATION PRIVACY SANITIZATION & DEDUPLICATION
  // -------------------------------------------------------------------------
  {
    const feePush = sanitizePushContent({
      title: 'Fee Receipt ₹45,000 paid',
      body: 'Student Aarav paid ₹45,000 via parent@school.com (+91 9876543210)',
      category: 'FEES'
    });
    assert.ok(!feePush.body.includes('45,000'), 'Sensitive FEES push must not leak rupee amounts');
    assert.ok(!feePush.body.includes('parent@school.com'), 'Push body must not leak email addresses');
    assert.ok(!feePush.body.includes('9876543210'), 'Push body must not leak phone numbers');

    const generalPush = sanitizePushContent({
      title: 'Parent Meeting Reminder',
      body: 'Contact principal@school.edu or 9876543210 regarding ₹1200 transport pass',
      category: 'GENERAL'
    });
    assert.ok(!generalPush.body.includes('principal@school.edu'), 'General push must redact emails');
    assert.ok(!generalPush.body.includes('9876543210'), 'General push must redact phone numbers');
    assert.ok(!generalPush.body.includes('1200'), 'General push must redact currency amounts');

    // Deduplication check in local state mode (non-destructive)
    const testInstId = `inst-test-${Date.now()}`;
    const testUserId = `user-test-${Date.now()}`;
    const dedupeKey = `fee-reminder-${Date.now()}`;
    const firstId = await createInAppNotification({
      institutionId: testInstId,
      recipientUserId: testUserId,
      recipientRole: 'Parent',
      title: 'Attendance Notice',
      body: 'Attendance has been updated.',
      category: 'ATTENDANCE',
      sendPush: false,
      dedupeKey,
      dedupeWindowMinutes: 30
    });
    const secondId = await createInAppNotification({
      institutionId: testInstId,
      recipientUserId: testUserId,
      recipientRole: 'Parent',
      title: 'Attendance Notice',
      body: 'Attendance has been updated.',
      category: 'ATTENDANCE',
      sendPush: false,
      dedupeKey,
      dedupeWindowMinutes: 30
    });
    assert.equal(secondId, firstId, 'Duplicate notification within dedupe window must return existing ID');

    // Cleanup local test entries if local mode was used
    const localState = db.getLocalState();
    if (Array.isArray(localState.notifications)) {
      localState.notifications = localState.notifications.filter((n: any) => n.institution_id !== testInstId);
    }

    console.log('  [PASS] 3. Notification privacy sanitization & deduplication verified');
  }

  // -------------------------------------------------------------------------
  // 4. APK CHECKSUM FAIL-CLOSED & ANDROID IN-PLACE UPDATE INFRASTRUCTURE
  // -------------------------------------------------------------------------
  {
    const samplePayload = new TextEncoder().encode('TEQVERSE-SIGNED-APK-TEST-PAYLOAD').buffer;
    const expectedHash = crypto.createHash('sha256').update(Buffer.from(samplePayload)).digest('hex');
    const wrongHash = '0'.repeat(64);

    assert.equal(await verifyApkChecksum(samplePayload, expectedHash), true, 'Valid SHA-256 checksum must pass');
    assert.equal(await verifyApkChecksum(samplePayload, wrongHash), false, 'Mismatched SHA-256 checksum must fail');
    assert.equal(await verifyApkChecksum(samplePayload, ''), false, 'Empty SHA-256 checksum must fail closed');
    assert.equal(await verifyApkChecksum(samplePayload, 'not-a-sha256'), false, 'Malformed SHA-256 checksum must fail closed');

    const manifestXml = readProjectFile('android/app/src/main/AndroidManifest.xml');
    assert.ok(manifestXml.includes('android.permission.REQUEST_INSTALL_PACKAGES'), 'AndroidManifest.xml must declare REQUEST_INSTALL_PACKAGES');

    const filePathsXml = readProjectFile('android/app/src/main/res/xml/file_paths.xml');
    assert.ok(filePathsXml.includes('apk_updates') && filePathsXml.includes('updates/'), 'file_paths.xml must expose cache updates/ for FileProvider');

    const buildGradle = readProjectFile('android/app/build.gradle');
    assert.ok(buildGradle.includes('applicationId "in.teqverse.erp"'), 'build.gradle must preserve stable applicationId in.teqverse.erp');

    const updaterJava = readProjectFile('android/app/src/main/java/in/teqverse/erp/updater/TeqverseAppUpdaterPlugin.java');
    assert.ok(updaterJava.includes('MessageDigest.getInstance("SHA-256")'), 'TeqverseAppUpdaterPlugin must verify SHA-256 natively');
    assert.ok(updaterJava.includes('FileProvider.getUriForFile'), 'TeqverseAppUpdaterPlugin must install via FileProvider');
    assert.ok(updaterJava.includes('getPackageArchiveInfo'), 'TeqverseAppUpdaterPlugin must validate package archive ID & versionCode');

    const mainActivityJava = readProjectFile('android/app/src/main/java/in/teqverse/erp/MainActivity.java');
    assert.ok(mainActivityJava.includes('registerPlugin(TeqverseAppUpdaterPlugin.class)'), 'MainActivity must register TeqverseAppUpdaterPlugin');

    console.log('  [PASS] 4. Strict APK checksum verification & Android in-place update stack verified');
  }

  // -------------------------------------------------------------------------
  // 5. OWNER CENTRAL DASHBOARD LIVE METRICS & WEB REFRESH / PULL-TO-REFRESH
  // -------------------------------------------------------------------------
  {
    const devCrmRoutes = readProjectFile('server/routes/developerCrmRoutes.ts');
    assert.ok(devCrmRoutes.includes('total_students') && devCrmRoutes.includes('total_fee_collected'), 'Owner overview API must compute real live DB metrics');
    assert.ok(devCrmRoutes.includes('platformHealth'), 'Owner overview API must include live platformHealth metadata');

    const ownerView = readProjectFile('src/views/dashboards/PlatformOwnerDashboardView.tsx');
    assert.ok(ownerView.includes('summary.total_students') && ownerView.includes('summary.pending_sync_conflicts'), 'PlatformOwnerDashboardView must display live cross-school metrics');

    const appInfoCard = readProjectFile('src/components/AppInformationUpdateCard.tsx');
    assert.ok(appInfoCard.includes('Check for Updates') && appInfoCard.includes('downloadAndInstallAndroidApk'), 'AppInformationUpdateCard must support Check for Updates and native Android in-place upgrade');

    const backupSettings = readProjectFile('src/views/BackupDataView.tsx');
    assert.ok(backupSettings.includes('AppInformationUpdateCard'), 'Settings (BackupDataView) must mount AppInformationUpdateCard');

    const updateChecker = readProjectFile('src/components/InAppUpdateChecker.tsx');
    assert.ok(updateChecker.includes('New version available') && updateChecker.includes('safeReloadPreservingSession'), 'InAppUpdateChecker must show non-disruptive Web refresh banner preserving sessions');

    const appTsx = readProjectFile('src/App.tsx');
    assert.ok(appTsx.includes('usePullToRefresh') && appTsx.includes('visibilitychange'), 'App.tsx must wire touch pull-to-refresh and throttled focus/visibilitychange sync');

    console.log('  [PASS] 5. Owner central metrics, Settings App Info updater & Web refresh verified');
  }

  console.log('\nALL MASTER ERP INTEGRITY CHECKS PASSED.');
}

runTests().catch((err) => {
  console.error('Master ERP integrity test failed:', err);
  process.exit(1);
});
