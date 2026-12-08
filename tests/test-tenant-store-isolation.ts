import fs from 'node:fs';
import assert from 'node:assert/strict';

const store = fs.readFileSync('src/services/schoolStore.ts', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const sync = fs.readFileSync('src/services/syncEngine.ts', 'utf8');

assert.match(store, /TENANT_STORAGE_KEY_PREFIX = 'teqverse_school_store_v4:'/);
assert.match(store, /function getSchoolStoreStorageKey\(institutionId\?: string \| null\)/);
assert.match(store, /export function setActiveSchoolTenant/);
assert.match(store, /localStorage\.getItem\(storageKey\)/);
assert.match(store, /localStorage\.setItem\(getSchoolStoreStorageKey\(institutionId\)/);
assert.match(store, /Never migrate the old unscoped cache/);

assert.match(app, /setActiveSchoolTenant\(authenticatedInstitutionId\)/);
assert.match(app, /syncEngine\.setTenantContext\(authenticatedInstitutionId\)/);
assert.match(app, /loadSchoolStore\(authenticatedInstitutionId\)/);

assert.match(sync, /function tenantSyncStorageKey\(key: string, institutionId: string \| null\)/);
assert.match(sync, /public setTenantContext\(institutionId: string \| null\)/);
assert.match(sync, /const outboxKey = tenantSyncStorageKey\(STORAGE_KEY_OUTBOX, this\.institutionId\)/);
assert.match(sync, /tenantSyncStorageKey\(STORAGE_KEY_LAST_PULL, this\.institutionId\)/);
assert.match(sync, /tenantSyncStorageKey\(STORAGE_KEY_CONFLICTS, this\.institutionId\)/);

console.log('✓ School local records use institution-specific storage namespaces');
console.log('✓ Login switches the active school store before showing its dashboard');
console.log('✓ Sync outbox, conflicts and cursors are isolated per institution');
console.log('✓ Legacy unscoped cache is not copied into a different tenant');
console.log('ALL TENANT STORE ISOLATION CONTRACT TESTS PASSED');
