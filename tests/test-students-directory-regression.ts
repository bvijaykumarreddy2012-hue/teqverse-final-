import { strict as assert } from 'assert';

console.log('Running Students Directory regression test for undefined/missing property handling...');

// Mock student records with missing/undefined properties
const mockStudents = [
  {
    id: 's1',
    firstName: undefined,
    lastName: null,
    admissionNo: undefined,
    studentId: undefined,
    rollNo: undefined,
    classGrade: undefined,
    section: undefined,
    commuteType: undefined,
    status: undefined,
    isDeleted: false
  },
  {
    id: 's2',
    firstName: 'John',
    lastName: 'Doe',
    admissionNo: 'ADM001',
    studentId: 'STU001',
    rollNo: '101',
    classGrade: 'Grade 10',
    section: 'A',
    commuteType: 'Day Scholar',
    status: 'Active',
    isDeleted: false
  }
];

const searchTerm = 'john';

// Test search filter logic similar to StudentsView
try {
  const filtered = mockStudents.filter(s => {
    const qLower = (searchTerm || '').toLowerCase();
    const matchesSearch =
      (s.firstName || '').toLowerCase().includes(qLower) ||
      (s.lastName || '').toLowerCase().includes(qLower) ||
      (s.admissionNo || '').toLowerCase().includes(qLower) ||
      (s.studentId || '').toLowerCase().includes(qLower) ||
      (s.rollNo ? s.rollNo.toLowerCase().includes(qLower) : false);

    return matchesSearch;
  });

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 's2');
  console.log('PASSED: Search filter handled undefined properties without throwing.');

  // Test sorting logic
  const sorted = [...mockStudents].sort((a, b) => {
    let valA = `${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
    let valB = `${b.firstName || ''} ${b.lastName || ''}`.toLowerCase();
    return valA.localeCompare(valB);
  });

  assert.equal(sorted.length, 2);
  console.log('PASSED: Sorting handled undefined properties without throwing.');

  console.log('SUCCESS: All Students Directory regression tests passed!');
} catch (err) {
  console.error('FAILED Students Directory regression test:', err);
  process.exit(1);
}
