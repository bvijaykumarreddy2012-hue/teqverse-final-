import fs from 'node:fs';
import assert from 'node:assert/strict';

const store = fs.readFileSync('src/services/schoolStore.ts', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const sync = fs.readFileSync('src/services/syncEngine.ts', 'utf8');

assert.match(store, /const schoolStoreMemory = new Map<string, \{ data: SchoolStoreData; savedAt: string \}>\(\)/);
assert.match(store, /schoolStoreMemory\.get\(storageKey\)/);
assert.match(store, /schoolStoreMemory\.set\(storageKey, \{ data, savedAt: nowIso \}\)/);
assert.match(store, /Operational school data is held in memory only/);
assert.doesNotMatch(store, /localStorage\.(getItem|setItem)\(/, 'School operational records must not be persisted in browser storage');
assert.match(app, /syncEngine\.setTenantContext\(authenticatedInstitutionId\)/);
assert.match(app, /loadSchoolStore\(authenticatedInstitutionId\)/);
assert.match(app, /syncAuthoritativeStudents\(\)/, 'Authenticated app must reconcile the in-memory UI store from the cloud API');
assert.match(sync, /apiClient\.get\(/, 'Sync engine must pull authoritative records from the cloud API');
assert.match(sync, /\/api\/v1\/sync\/pull/, 'Cloud API delta pull must remain the data refresh path');
assert.match(sync, /\/api\/v1\/sync\/push/, 'Cloud API push must remain the mutation persistence path');

console.log('✓ School operational records are never loaded from browser localStorage');
console.log('✓ School operational records are held in memory only for the active UI session');
console.log('✓ Tenant context is set from the authenticated server identity');
console.log('✓ Cloud API remains the persistence and refresh authority');
console.log('ALL CLOUD-AUTHORITATIVE STORE CONTRACT TESTS PASSED');
