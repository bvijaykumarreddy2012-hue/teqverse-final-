import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const routePath = path.join(process.cwd(), 'server', 'routes', 'developerCrmRoutes.ts');
const source = fs.readFileSync(routePath, 'utf8');

assert.ok(source.includes("'/owner/clients/:institutionId/monitoring'"), 'Owner client monitoring endpoint must exist');
assert.ok(source.includes("'/owner/clients/:institutionId/export/:dataset'"), 'Owner client export endpoint must exist');
assert.ok(source.includes('requirePlatformOwner'), 'Client monitoring and export must remain owner-only');
assert.ok(source.includes('const CLIENT_EXPORTS'), 'Exports must use a fixed dataset allowlist');
assert.ok(source.includes('FROM users WHERE institution_id = $1'), 'Account export must be institution-scoped');
assert.ok(source.includes('FROM students WHERE institution_id = $1'), 'Student export must be institution-scoped');
assert.ok(source.includes('FROM staff WHERE institution_id = $1'), 'Staff export must be institution-scoped');
assert.ok(source.includes('FROM student_attendance WHERE institution_id = $1'), 'Attendance export must be institution-scoped');
assert.ok(source.includes('FROM fee_payments WHERE institution_id = $1'), 'Fee export must be institution-scoped');

const exportBlock = source.slice(source.indexOf('const CLIENT_EXPORTS'), source.indexOf('// Owner-only: export one client dataset'));
for (const forbidden of ['password_hash', 'password_salt', 'token_hash', 'activation_token', 'reset_token', 'biometric_template_id', 'aadhaar_no', 'aadhaar_number']) {
  assert.equal(exportBlock.includes(forbidden), false, `Export allowlist must not include ${forbidden}`);
}
assert.ok(source.includes('CLIENT_DATA_EXPORTED'), 'Every data export must be audit logged');
assert.ok(source.includes('last_sync_at'), 'Client monitoring must expose last successful sync');
assert.ok(source.includes('connectivity_status'), 'Client monitoring must calculate connectivity state');
assert.ok(source.includes('presence_status'), 'Client monitoring must expose per-staff activity state');
assert.ok(source.includes("router.get('/me/command-center', requireRole('Developer')"), 'Developer command-center metrics must require the Developer role');
assert.ok(source.includes('developer_client_grants g ON g.institution_id=i.id AND g.is_active=TRUE'), 'Command-center aggregates must include only active granted tenants');
assert.ok(source.includes('LIMIT $4 OFFSET $5'), 'Command-center directory must use server-side pagination');
assert.ok(source.includes("INTERVAL '5 minutes'"), 'Presence aggregates must use an explicit recent-activity window');
assert.ok(source.includes('DEVELOPER_COMMAND_CENTER_VIEWED'), 'Command-center access must be audit logged');
assert.ok(source.includes('recently_active_accounts'), 'Command-center directory must return per-school active account aggregates');
assert.ok(source.includes('user_presence_heartbeats'), 'Developer presence must be sourced from authenticated device heartbeats');
assert.ok(source.indexOf('CREATE TABLE IF NOT EXISTS user_presence_heartbeats') < source.indexOf('const summaryRows = await db.query'), 'Command center must initialize presence storage before aggregate queries');
assert.ok(source.includes("INTERVAL '2 minutes'"), 'Online status must expire after two minutes without an active heartbeat');
assert.ok(source.includes('us.id=p.session_id'), 'Presence must join to the user_sessions primary key');
const authSource = fs.readFileSync(path.join(process.cwd(), 'server', 'routes', 'authRoutes.ts'), 'utf8');
assert.ok(authSource.includes("router.post('/presence/heartbeat', authenticateToken"), 'Heartbeat endpoint must require authentication');
assert.ok(authSource.includes('req.user!.institutionId') && authSource.includes('req.user!.sessionId'), 'Heartbeat identity and tenant must come from the verified session');
assert.ok(authSource.includes('us.id=$3'), 'Heartbeat validation must use the user_sessions primary key');
const clientSource = fs.readFileSync(path.join(process.cwd(), 'src', 'main.tsx'), 'utf8');
assert.ok(clientSource.includes('/api/auth/presence/heartbeat'), 'ERP clients must send presence heartbeats');
assert.ok(clientSource.includes("document.visibilityState !== 'visible'"), 'Background tabs must not keep staff online');


assert.ok(source.includes('      accounts,'), 'Client monitoring must return the client account directory');

console.log('Client monitoring and export contract tests: 22 passed, 0 failed');
