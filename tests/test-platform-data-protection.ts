import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const protection = read('server/services/platformDataProtection.ts');
const backup = read('server/routes/developerCrmRoutes.ts');
const licensing = read('server/services/licenseAuthority.ts');
const registration = read('server/routes/publicRegistrationRoutes.ts');
const startup = read('server/serverApp.ts');

assert.match(protection, /CREATE TABLE IF NOT EXISTS teqverse_data_change_events/i);
assert.match(protection, /AFTER INSERT OR UPDATE OR DELETE/i);
assert.match(protection, /old_row, new_row/i);
assert.match(protection, /trg_teqverse_block_institution_delete/i);
assert.match(protection, /trg_teqverse_block_institution_truncate/i);
assert.match(protection, /Institution hard deletion is disabled/i);
assert.ok(protection.includes('teqverse_block_institution_hard_delete'));
assert.match(protection, /teqverse_block_unjournaled_truncate/i);
assert.match(protection, /BEFORE TRUNCATE ON public\.%I/i);

assert.match(backup, /async function createPlatformBackup/i);
assert.match(backup, /scope\s*:\s*['\"]PLATFORM['\"]/);
assert.match(backup, /teqverse_data_change_events/);
assert.match(backup, /PLATFORM_BACKUP_READBACK_CHECKSUM_MISMATCH/);
assert.ok(backup.includes('/owner/backups/platform/:snapshotId/restore'));
assert.match(backup, /MISSING_ROWS_ONLY/);
assert.match(backup, /JSON\.stringify\(Buffer\).*bytea|JSON\.stringify\(Buffer\)/);
assert.match(backup, /value\.type === 'Buffer'.*Array\.isArray\(value\.data\)/);
assert.match(backup, /return Buffer\.from\(value\.data\)/);

const documentBytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x00, 0xff]);
const serializedBytea = JSON.parse(JSON.stringify(documentBytes));
assert.equal(serializedBytea.type, 'Buffer');
const restoredDocumentBytes = Buffer.from(serializedBytea.data);
assert.deepEqual(restoredDocumentBytes, documentBytes, 'Backup JSON round-trip must preserve exact document bytes');
assert.match(backup, /skippedTablesWithoutPrimaryKey/);
assert.match(backup, /institution_id IS NULL/);
assert.match(backup, /ensurePlatformDataProtectionSchema\(\)/);
assert.doesNotMatch(backup, /DELETE FROM developer_backup_runs/i);
assert.doesNotMatch(backup, /deleteBackupObject\(storage, item\.key\)/i);

assert.match(licensing, /ON CONFLICT \(institution_id\) DO UPDATE SET/i);
assert.match(licensing, /SET status = 'EXPIRED'/i);
const activation = licensing.slice(licensing.indexOf('export async function activateInstitutionLicense'), licensing.indexOf('export type LicenseCapacityKind'));
assert.match(activation, /SELECT id, name FROM institutions WHERE id = \$1 LIMIT 1/);
assert.match(activation, /ON CONFLICT \(institution_id\) DO UPDATE SET/);
assert.match(activation, /status = 'ACTIVE'/);
assert.match(activation, /is_evaluation = FALSE/);
assert.match(activation, /currentRows\[0\]\?\.status === 'SUSPENDED'.*currentRows\[0\]\?\.status === 'REVOKED'/);
assert.doesNotMatch(activation, /INSERT INTO institutions/i);
assert.doesNotMatch(activation, /DELETE FROM (institutions|students|staff|users|documents)/i);
assert.match(activation, /return getOrCreateInstitutionTrial\(institutionId\)/);

assert.doesNotMatch(licensing, /DELETE\s+FROM\s+institutions/i);
assert.match(registration, /await db\.withTransaction/);
assert.match(registration, /INSERT INTO institutions/);
assert.match(startup, /await ensurePlatformDataProtectionSchema\(\)/);


const developerRoutes = backup;
const globalLicenseRoutes = read('server/routes/licenseRoutes.ts');
const ownerDashboard = read('src/views/dashboards/PlatformOwnerDashboardView.tsx');
const developerDashboard = read('src/views/dashboards/DeveloperDashboardView.tsx');
const developerLicenseUi = read('src/components/DeveloperLicenseWorkspace.tsx');

assert.match(developerRoutes, /JOIN developer_client_grants g ON g\.institution_id=i\.id AND g\.is_active=TRUE/i);
assert.match(developerRoutes, /g\.permissions,g\.expires_at AS grant_expires_at/i);
assert.match(developerRoutes, /grantedPermissions\.includes\(permission\)/);
assert.match(developerRoutes, /client\.licenses\.manage/);
assert.match(developerRoutes, /router\.get\('\/owner\/licenses',requirePlatformOwner/);
assert.match(developerRoutes, /router\.post\('\/owner\/licenses\/:institutionId\/activate',requirePlatformOwner/);
assert.match(developerRoutes, /router\.patch\('\/owner\/licenses\/:institutionId\/:action',requirePlatformOwner/);
assert.match(developerRoutes, /\[3,6,12\]\.includes\(durationMonths\)/);
assert.match(developerRoutes, /INSTITUTION_LICENSE_ACTIVATED/);
assert.match(developerRoutes, /INSTITUTION_LICENSE_'\+action\.toUpperCase\(\)/);
assert.match(developerRoutes, /UPDATE user_sessions SET is_revoked=TRUE WHERE institution_id=\$1/);
assert.doesNotMatch(developerRoutes, /FULL_DEVELOPER_PERMISSIONS/);
assert.match(globalLicenseRoutes, /Only the configured TEQVERSE Platform Owner can manage global licenses/);
assert.doesNotMatch(globalLicenseRoutes, /Only institution administrators can activate/);
assert.match(ownerDashboard, /Central license management/);
assert.match(ownerDashboard, /Activate ' \+ licenseMonths \+ ' months/);
assert.match(developerDashboard, /client\.licenses\.manage/);
assert.match(developerDashboard, /DeveloperLicenseWorkspace/);
assert.match(developerLicenseUi, /durationMonths:months/);
assert.match(developerLicenseUi, /'suspend'\|'revoke'\|'reactivate'/);


const schoolDashboard = read('src/views/DashboardView.tsx');
const todayDashboard = read('src/views/TodayDashboardView.tsx');
const quickStats = read('src/components/QuickStatsCardWidget.tsx');
const attendanceTrend = read('src/components/AttendanceRatioTrendCard.tsx');
const authRoutes = read('server/routes/authRoutes.ts');

assert.match(schoolDashboard, /store\.attendanceRecords/);
assert.doesNotMatch(schoolDashboard, /96\.4%|Present: 96%|Absent: 3%|Late: 1%|Optimal \(96\.4%\)/);
assert.match(todayDashboard, /paymentDate \|\| p\.payment_date \|\| p\.paidAt/);
assert.doesNotMatch(todayDashboard, /0\.964|0\.08\) \|\| 38500|98\.2%/);
assert.match(quickStats, /Only recorded attendance is charted/);
assert.doesNotMatch(quickStats, /const attendanceRate = 96\.4|95\.8|97\.2|98\.1|store\.events\?\.length \|\| 3/);
assert.match(attendanceTrend, /store\.attendanceRecords/);
assert.doesNotMatch(attendanceTrend, /Oct 07|Sep 01 - Sep 07|Term 1.*Apr - Jul|96\.4/);
assert.match(ownerDashboard, /School lifecycle &amp; sales funnel/);
assert.match(ownerDashboard, /Follow-up required/);
assert.match(ownerDashboard, /monthly registration target/i);
assert.match(ownerDashboard, /owner\/targets/);
assert.match(ownerDashboard, /Current month registrations/);
assert.match(ownerDashboard, /schoolTarget === '' \? 'Target not set' : schoolTarget/);
assert.match(ownerDashboard, /TeqverseLogo/);
assert.match(ownerDashboard, /owner\/security-alerts/);
assert.match(developerDashboard, /security-alerts/);
assert.match(developerDashboard, /client\.audit\.view/);
assert.match(authRoutes, /teqverse_login_security_alerts/);
assert.match(authRoutes, /INVALID_USERNAME/);
assert.match(authRoutes, /INVALID_PASSWORD/);

assert.match(backup, /router\.get\('\/owner\/targets', requirePlatformOwner/);
assert.match(backup, /router\.put\('\/owner\/targets', requirePlatformOwner/);
assert.match(backup, /monthly_school_registrations/);
assert.match(backup, /router\.get\('\/owner\/security-alerts', requirePlatformOwner/);
assert.match(backup, /\/me\/clients\/\:institutionId\/security-alerts/);
assert.match(ownerDashboard, /monthly_school_registrations|owner\/targets/);
assert.match(ownerDashboard, /monthly school registration target/i);
assert.match(developerDashboard, /Login security alerts/);
assert.match(authRoutes, /TEQVERSE_ENABLE_DEMO_SEEDING === 'true'/);


console.log('Platform-wide data protection contracts verified.');