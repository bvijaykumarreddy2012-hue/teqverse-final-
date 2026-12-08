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
assert.ok(protection.includes('AS $function
assert.ok(protection.includes('DO $do

assert.match(backup, /async function createPlatformBackup/i);
assert.match(backup, /scope: 'PLATFORM'/);
assert.match(backup, /teqverse_data_change_events/);
assert.match(backup, /PLATFORM_BACKUP_READBACK_CHECKSUM_MISMATCH/);
assert.ok(backup.includes("/owner/backups/platform/:snapshotId/restore"));
assert.match(backup, /MISSING_ROWS_ONLY/);
assert.match(backup, /skippedTablesWithoutPrimaryKey/);
assert.match(backup, /institution_id IS NULL/);
assert.match(backup, /ensurePlatformDataProtectionSchema\(\)/);
assert.doesNotMatch(backup, /DELETE FROM developer_backup_runs/i);
assert.doesNotMatch(backup, /deleteBackupObject\(storage, item\.key\)/i);

assert.match(licensing, /ON CONFLICT \(institution_id\) DO UPDATE SET/i);
assert.match(licensing, /SET status = 'EXPIRED'/i);
assert.doesNotMatch(licensing, /DELETE\s+FROM\s+institutions/i);
assert.match(registration, /await db\.withTransaction/);
assert.match(registration, /INSERT INTO institutions/);
assert.match(startup, /await ensurePlatformDataProtectionSchema\(\)/);

console.log('✅ Platform-wide change journal, immutable backup history, demo continuity, and deletion guards verified.');
));

assert.match(protection, /DO \\$do\\$/i);

assert.match(backup, /async function createPlatformBackup/i);
assert.match(backup, /scope: 'PLATFORM'/);
assert.match(backup, /teqverse_data_change_events/);
assert.match(backup, /PLATFORM_BACKUP_READBACK_CHECKSUM_MISMATCH/);
assert.match(backup, /owner\\/backups\\/platform\\/:snapshotId\\/restore/);
assert.match(backup, /MISSING_ROWS_ONLY/);
assert.match(backup, /skippedTablesWithoutPrimaryKey/);
assert.match(backup, /institution_id IS NULL/);
assert.match(backup, /ensurePlatformDataProtectionSchema\(\)/);
assert.doesNotMatch(backup, /DELETE FROM developer_backup_runs/i);
assert.doesNotMatch(backup, /deleteBackupObject\(storage, item\.key\)/i);

assert.match(licensing, /ON CONFLICT \(institution_id\) DO UPDATE SET/i);
assert.match(licensing, /SET status = 'EXPIRED'/i);
assert.doesNotMatch(licensing, /DELETE\s+FROM\s+institutions/i);
assert.match(registration, /await db\.withTransaction/);
assert.match(registration, /INSERT INTO institutions/);
assert.match(startup, /await ensurePlatformDataProtectionSchema\(\)/);

console.log('✅ Platform-wide change journal, immutable backup history, demo continuity, and deletion guards verified.');
));


assert.match(backup, /async function createPlatformBackup/i);
assert.match(backup, /scope: 'PLATFORM'/);
assert.match(backup, /teqverse_data_change_events/);
assert.match(backup, /PLATFORM_BACKUP_READBACK_CHECKSUM_MISMATCH/);
assert.match(backup, /owner\\/backups\\/platform\\/:snapshotId\\/restore/);
assert.match(backup, /MISSING_ROWS_ONLY/);
assert.match(backup, /skippedTablesWithoutPrimaryKey/);
assert.match(backup, /institution_id IS NULL/);
assert.match(backup, /ensurePlatformDataProtectionSchema\(\)/);
assert.doesNotMatch(backup, /DELETE FROM developer_backup_runs/i);
assert.doesNotMatch(backup, /deleteBackupObject\(storage, item\.key\)/i);

assert.match(licensing, /ON CONFLICT \(institution_id\) DO UPDATE SET/i);
assert.match(licensing, /SET status = 'EXPIRED'/i);
assert.doesNotMatch(licensing, /DELETE\s+FROM\s+institutions/i);
assert.match(registration, /await db\.withTransaction/);
assert.match(registration, /INSERT INTO institutions/);
assert.match(startup, /await ensurePlatformDataProtectionSchema\(\)/);

console.log('✅ Platform-wide change journal, immutable backup history, demo continuity, and deletion guards verified.');
));

assert.match(protection, /DO \\$do\\$/i);

assert.match(backup, /async function createPlatformBackup/i);
assert.match(backup, /scope: 'PLATFORM'/);
assert.match(backup, /teqverse_data_change_events/);
assert.match(backup, /PLATFORM_BACKUP_READBACK_CHECKSUM_MISMATCH/);
assert.match(backup, /owner\\/backups\\/platform\\/:snapshotId\\/restore/);
assert.match(backup, /MISSING_ROWS_ONLY/);
assert.match(backup, /skippedTablesWithoutPrimaryKey/);
assert.match(backup, /institution_id IS NULL/);
assert.match(backup, /ensurePlatformDataProtectionSchema\(\)/);
assert.doesNotMatch(backup, /DELETE FROM developer_backup_runs/i);
assert.doesNotMatch(backup, /deleteBackupObject\(storage, item\.key\)/i);

assert.match(licensing, /ON CONFLICT \(institution_id\) DO UPDATE SET/i);
assert.match(licensing, /SET status = 'EXPIRED'/i);
assert.doesNotMatch(licensing, /DELETE\s+FROM\s+institutions/i);
assert.match(registration, /await db\.withTransaction/);
assert.match(registration, /INSERT INTO institutions/);
assert.match(startup, /await ensurePlatformDataProtectionSchema\(\)/);

console.log('✅ Platform-wide change journal, immutable backup history, demo continuity, and deletion guards verified.');
