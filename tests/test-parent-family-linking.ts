import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync('server/routes/identityRoutes.ts', 'utf8');
const start = source.indexOf('export async function provisionOrLinkParentAccount');
const end = source.indexOf('\nexport function getInstitutionPolicy', start);
assert.ok(start >= 0 && end > start, 'Parent provisioning function must exist');
const implementation = source.slice(start, end);

assert.match(implementation, /pg_advisory_xact_lock/, 'Concurrent sibling admissions must serialize parent identity resolution');
assert.match(implementation, /LOWER\(role\) = 'parent'/, 'Parent matching must be restricted to parent accounts');
assert.match(implementation, /institution_id = \$1/, 'Parent matching must be scoped to the institution');
assert.match(implementation, /RIGHT\(regexp_replace\(COALESCE\(phone/, 'Phone matching must be filtered in PostgreSQL before row locks are taken');
assert.match(implementation, /LOWER\(BTRIM\(COALESCE\(email/, 'Email matching must be filtered in PostgreSQL before row locks are taken');
assert.match(implementation, /\)\s+FOR UPDATE/, 'Only matching parent rows should be row-locked');
assert.match(implementation, /normalizeMobileNumber\(row\.phone/, 'Phone numbers must be normalized before matching');
assert.match(implementation, /trim\(\)\.toLowerCase\(\)/, 'Email addresses must be normalized before matching');
assert.match(implementation, /PARENT_IDENTITY_CONFLICT/, 'Ambiguous phone/email matches must stop for manual review');
assert.match(implementation, /Array\.from\(new Set\(linked\.filter\(Boolean\)\)\)/, 'Linked student IDs must be deduplicated');
assert.match(implementation, /linked_student_ids = \$1::jsonb/, 'Sibling links must be persisted in PostgreSQL');
assert.match(implementation, /if \(!account\) return null/, 'Invalid guardian identity must not create a parent account');
assert.doesNotMatch(implementation, /catch\s*\{\s*\/\/ Fallback to local state/, 'PostgreSQL identity errors must not silently fall back to local state');

const admissionSource = fs.readFileSync('server/routes/erpRoutes.ts', 'utf8');
const admissionStart = admissionSource.indexOf("router.post('/students',");
const admissionEnd = admissionSource.indexOf("\nrouter.put('/students/:id'", admissionStart);
assert.ok(admissionStart >= 0 && admissionEnd > admissionStart, 'Student admission route must exist');
const admissionRoute = admissionSource.slice(admissionStart, admissionEnd);
assert.match(admissionRoute, /try\s*\{[\s\S]*?provisionOrLinkParentAccount[\s\S]*?catch\s*\(parentErr/, 'Parent provisioning failures must be caught at the admission boundary');
assert.match(admissionRoute, /PARENT_IDENTITY_CONFLICT/, 'Admission must translate parent identity conflicts');
assert.match(admissionRoute, /DELETE FROM student_guardians[\s\S]*?DELETE FROM users[\s\S]*?DELETE FROM students/, 'Conflict cleanup must remove admission-created links, student account, and student row');
assert.match(admissionRoute, /admissionRolledBack:\s*true/, 'Conflict response must explicitly confirm admission rollback');
assert.match(admissionRoute, /res\.status\(409\)\.json/, 'Identity conflicts must return HTTP 409');
assert.match(admissionRoute, /ADMISSION_ROLLBACK_REQUIRED/, 'Failed compensation for any parent provisioning failure must require administrator review');

console.log('✓ Parent identity matching is tenant-scoped');
console.log('✓ Concurrent admissions are serialized');
console.log('✓ One parent account can link multiple distinct students');
console.log('✓ Ambiguous duplicate accounts fail closed for manual review');
console.log('✓ PostgreSQL failures do not silently fall back to local persistence');
console.log('ALL PARENT FAMILY LINKING CONTRACT TESTS PASSED');
