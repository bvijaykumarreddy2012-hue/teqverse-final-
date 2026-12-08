import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('server/services/institutionRoleBootstrap.ts', 'utf8');
const expected = [
  'School Admin',
  'Principal',
  'Teacher',
  'Parent'
];
const match = source.match(/export const CANONICAL_SCHOOL_ROLES = \[([\s\S]*?)\] as const/);
assert.ok(match, 'Canonical school role list must be exported');
const actual = Array.from(match[1].matchAll(/'([^']+)'/g), item => item[1]);
assert.deepEqual(actual, expected, 'Only the four school-scoped roles may be bootstrapped');
assert.match(source, /const SCHOOL_ROLE_NAMES = \[\.\.\.CANONICAL_SCHOOL_ROLES\]/);
assert.doesNotMatch(source, /Object\.keys\(DEFAULT_ROLE_PERMISSIONS\)\.filter/, 'Legacy role matrices must not auto-provision school roles');
assert.ok(!actual.includes('Developer'), 'Developer must remain a platform-level role, not a school role');
console.log('✓ New institutions receive only School Admin, Principal, Teacher and Parent role definitions');
console.log('✓ Developer remains platform-scoped and is not provisioned inside schools');
console.log('ALL CANONICAL ROLE BOOTSTRAP TESTS PASSED');
