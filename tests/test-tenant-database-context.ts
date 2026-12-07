import assert from 'node:assert/strict';
import { db } from '../server/db/connection';

async function run(): Promise<void> {
  assert.equal(db.getCurrentTenantContext(), null, 'No tenant context should exist outside an authenticated request');

  const results = await Promise.all([
    db.runWithTenantContext('TENANT-ALPHA', async () => {
      await Promise.resolve();
      assert.equal(db.getCurrentTenantContext(), 'TENANT-ALPHA');
      await Promise.resolve();
      return db.getCurrentTenantContext();
    }),
    db.runWithTenantContext('TENANT-BETA', async () => {
      await Promise.resolve();
      assert.equal(db.getCurrentTenantContext(), 'TENANT-BETA');
      await Promise.resolve();
      return db.getCurrentTenantContext();
    })
  ]);

  assert.deepEqual(results, ['TENANT-ALPHA', 'TENANT-BETA'], 'Concurrent requests must not share tenant context');
  assert.equal(db.getCurrentTenantContext(), null, 'Tenant context must not leak outside its async request scope');

  assert.throws(
    () => db.runWithTenantContext('', () => undefined),
    /non-empty institutionId/,
    'Empty tenant identifiers must be rejected'
  );

  console.log('Tenant database context tests: 5 passed, 0 failed');
}

run().catch(error => {
  console.error('Tenant database context tests failed:', error);
  process.exitCode = 1;
});
