import assert from 'node:assert/strict';
import {
  loadSchoolStore,
  saveSchoolStore,
  setActiveSchoolTenant
} from '../src/services/schoolStore';

// A browser-storage trap proves the operational store never reads or writes localStorage.
const storageTrap = {
  getItem() { throw new Error('Unexpected localStorage read for school records'); },
  setItem() { throw new Error('Unexpected localStorage write for school records'); },
  removeItem() { throw new Error('Unexpected localStorage delete for school records'); }
};
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: storageTrap
});

const schoolA = loadSchoolStore('SCHOOL-A');
assert.equal(schoolA.students.length, 0);
assert.equal(schoolA.staff.length, 0);
assert.equal(schoolA.classes?.length, 0);

schoolA.students.push({
  id: 'A-STUDENT-1',
  firstName: 'Cloud',
  lastName: 'Authority',
  admissionNo: 'A-001',
  classGrade: '1',
  section: 'A'
});
schoolA.staff.push({ id: 'A-STAFF-1', name: 'School A Staff' });
schoolA.classes?.push({ id: 'A-CLASS-1', name: 'Grade 1' } as any);
saveSchoolStore(schoolA, 'SCHOOL-A');

const schoolB = loadSchoolStore('SCHOOL-B');
assert.equal(schoolB.students.length, 0, 'A new tenant must not inherit another tenant students');
assert.equal(schoolB.staff.length, 0, 'A new tenant must not inherit another tenant staff');
assert.equal(schoolB.classes?.length, 0, 'A new tenant must not inherit another tenant classes');

setActiveSchoolTenant('SCHOOL-A');
const restoredA = loadSchoolStore('SCHOOL-A');
assert.equal(restoredA.students.length, 1, 'In-session tenant state should remain isolated and available');
assert.equal(restoredA.students[0].id, 'A-STUDENT-1');

console.log('✓ School operational records are held only in memory, never browser localStorage');
console.log('✓ New tenant starts with zero students, staff, and classes');
console.log('✓ Switching tenants cannot expose another school records');
console.log('✓ Same tenant UI session retains its current in-memory state');
console.log('ALL CLOUD-AUTHORITATIVE TENANT STORE TESTS PASSED');
