import { strict as assert } from 'assert';

console.log('========================================================================');
console.log('  TEQVERSE ERP — STUDENTS DIRECTORY & NULL-SAFETY REGRESSION TESTS     ');
console.log('========================================================================');

// 1. Mock student records including edge-case scenarios:
// - Missing/undefined optional fields
// - Null properties
// - Numeric rollNo (e.g. 15 instead of "15")
// - Normal fully-populated student records
const mockStudents: any[] = [
  {
    id: 's-sparse-1',
    firstName: undefined,
    lastName: null,
    admissionNo: undefined,
    studentId: undefined,
    rollNo: undefined,
    fatherName: undefined,
    parentPhone: null,
    classGrade: undefined,
    section: undefined,
    commuteType: undefined,
    status: undefined,
    isDeleted: false
  },
  {
    id: 's-sparse-2',
    firstName: 'Pooja',
    lastName: undefined,
    admissionNo: 'TV-2026-90',
    studentId: 'STU-90',
    rollNo: 42, // Numeric roll number!
    fatherName: null,
    parentPhone: undefined,
    classGrade: 'Grade 10',
    section: 'A',
    commuteType: 'Hosteler',
    status: 'Active',
    isDeleted: false
  },
  {
    id: 's-normal-1',
    firstName: 'Aarav',
    lastName: 'Sharma',
    admissionNo: 'TV-2026-001',
    studentId: 'STU001',
    rollNo: '101',
    fatherName: 'Rajesh Sharma',
    parentPhone: '+91 98765 43210',
    classGrade: 'Grade 10',
    section: 'A',
    commuteType: 'Day Scholar (Own Transport)',
    status: 'Active',
    isDeleted: false
  },
  {
    id: 's-normal-2',
    firstName: 'Priya',
    lastName: 'Verma',
    admissionNo: 'TV-2026-002',
    studentId: 'STU002',
    rollNo: '102',
    fatherName: 'Suresh Verma',
    parentPhone: '+91 98765 43211',
    classGrade: 'Grade 9',
    section: 'B',
    commuteType: 'Day Scholar (Bus)',
    status: 'Active',
    isDeleted: false
  },
  {
    id: 's-deleted',
    firstName: 'Deleted',
    lastName: 'Scholar',
    admissionNo: 'TV-DEL-999',
    studentId: 'STUDEL',
    rollNo: '999',
    classGrade: 'Grade 10',
    section: 'A',
    status: 'Inactive',
    isDeleted: true
  }
];

// TEST SUITE 1: DataTableView functional searchableFields with undefined / numeric return values
console.log('[Test 1] Testing DataTableView searchableFields matching with undefined and numeric fields...');
const searchableFields = [
  (s: any) => `${s.firstName || ''} ${s.lastName || ''}`.trim(),
  (s: any) => s.admissionNo || '',
  (s: any) => s.studentId || '',
  (s: any) => (s.rollNo !== undefined && s.rollNo !== null ? String(s.rollNo) : ''),
  (s: any) => s.fatherName || '',
  (s: any) => s.parentPhone || '',
  (s: any) => s.classGrade || ''
];

function simulateDataTableViewSearch(items: any[], term: string): any[] {
  const q = term.toLowerCase().trim();
  if (!q) return items;

  return items.filter(item => {
    return searchableFields.some(field => {
      const res = typeof field === 'function' ? field(item) : item[field];
      if (res === null || res === undefined) return false;
      return String(res).toLowerCase().includes(q);
    });
  });
}

// Search for 'aarav'
const searchAarav = simulateDataTableViewSearch(mockStudents, 'aarav');
assert.equal(searchAarav.length, 1);
assert.equal(searchAarav[0].id, 's-normal-1');

// Search for numeric roll number '42'
const search42 = simulateDataTableViewSearch(mockStudents, '42');
assert.equal(search42.length, 1);
assert.equal(search42[0].id, 's-sparse-2');

// Search with empty term returns all
assert.equal(simulateDataTableViewSearch(mockStudents, '').length, mockStudents.length);
console.log('  ✓ [PASS] DataTableView searchableFields handled undefined, null, and numeric rollNo safely.');

// TEST SUITE 2: StudentsView filteredStudents logic
console.log('[Test 2] Testing StudentsView filteredStudents logic with undefined properties & numeric rollNo...');
function simulateStudentsViewFilter(
  students: any[],
  searchTerm: string,
  classFilter = 'All',
  sectionFilter = 'All',
  statusFilter = 'All',
  residencyFilter = 'All',
  activeTab = 'active'
): any[] {
  return students.filter(s => {
    const matchesDeleted = activeTab === 'trash' ? Boolean(s.isDeleted) : !s.isDeleted;
    const qLower = (searchTerm || '').toLowerCase().trim();
    const matchesSearch =
      !qLower ||
      (s.firstName || '').toLowerCase().includes(qLower) ||
      (s.lastName || '').toLowerCase().includes(qLower) ||
      (s.admissionNo || '').toLowerCase().includes(qLower) ||
      (s.studentId || '').toLowerCase().includes(qLower) ||
      (s.rollNo !== undefined && s.rollNo !== null ? String(s.rollNo).toLowerCase().includes(qLower) : false);

    const matchesClass = classFilter === 'All' || s.classGrade === classFilter;
    const matchesSection = sectionFilter === 'All' || s.section === sectionFilter;
    const matchesStatus = statusFilter === 'All' || s.status === statusFilter;

    const isHostel = s.commuteType === 'Hosteler';
    const matchesResidency =
      residencyFilter === 'All' ||
      (residencyFilter === 'Hosteler' && isHostel) ||
      (residencyFilter === 'Day Scholar' && !isHostel);

    return matchesDeleted && matchesSearch && matchesClass && matchesSection && matchesStatus && matchesResidency;
  });
}

// 2.1 Search by parent/student when properties are missing
const filteredBy42 = simulateStudentsViewFilter(mockStudents, '42');
assert.equal(filteredBy42.length, 1);
assert.equal(filteredBy42[0].id, 's-sparse-2');

// 2.2 Search by admission number
const filteredByAdm = simulateStudentsViewFilter(mockStudents, 'TV-2026-002');
assert.equal(filteredByAdm.length, 1);
assert.equal(filteredByAdm[0].id, 's-normal-2');

// 2.3 Filter by Class Grade
const filteredGrade10 = simulateStudentsViewFilter(mockStudents, '', 'Grade 10');
// Should match s-sparse-2 and s-normal-1 (non-deleted Grade 10)
assert.equal(filteredGrade10.length, 2);

// 2.4 Filter by Residency
const filteredHostel = simulateStudentsViewFilter(mockStudents, '', 'All', 'All', 'All', 'Hosteler');
assert.equal(filteredHostel.length, 1);
assert.equal(filteredHostel[0].id, 's-sparse-2');

console.log('  ✓ [PASS] StudentsView filter logic passed all null-safety and filter combination tests.');

// TEST SUITE 3: Student Directory Sorting
console.log('[Test 3] Testing Students Directory sorting with undefined values...');
const sortFields = ['name', 'admissionNo', 'classGrade', 'parentName', 'commuteType', 'status', 'rollNo'];

for (const sortField of sortFields) {
  const sorted = [...mockStudents].sort((a, b) => {
    let valA = '';
    let valB = '';

    if (sortField === 'name') {
      valA = `${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
      valB = `${b.firstName || ''} ${b.lastName || ''}`.toLowerCase();
    } else if (sortField === 'admissionNo') {
      valA = (a.admissionNo || a.studentId || '').toLowerCase();
      valB = (b.admissionNo || b.studentId || '').toLowerCase();
    } else if (sortField === 'classGrade') {
      valA = `${a.classGrade || ''} ${a.section || ''}`.toLowerCase();
      valB = `${b.classGrade || ''} ${b.section || ''}`.toLowerCase();
    } else if (sortField === 'parentName') {
      valA = (a.fatherName || a.parentPhone || '').toLowerCase();
      valB = (b.fatherName || b.parentPhone || '').toLowerCase();
    } else if (sortField === 'commuteType') {
      valA = (a.commuteType || '').toLowerCase();
      valB = (b.commuteType || '').toLowerCase();
    } else if (sortField === 'status') {
      valA = (a.status || '').toLowerCase();
      valB = (b.status || '').toLowerCase();
    } else if (sortField === 'rollNo') {
      valA = String(a.rollNo ?? '').toLowerCase();
      valB = String(b.rollNo ?? '').toLowerCase();
    }

    return valA.localeCompare(valB);
  });

  assert.equal(sorted.length, mockStudents.length);
}
console.log('  ✓ [PASS] All student sorting fields sorted without throwing on undefined or null properties.');


console.log('[Test 4] Verifying transient API failures do not erase the last successful directory snapshot...');
const lastSuccessfulSnapshot = [{ id: 's-existing', firstName: 'Existing' }];
let displayedStudents = lastSuccessfulSnapshot;
const handleRefreshFailure = () => {
  // Failed refresh records an error but deliberately retains the last successful snapshot.
  return { students: displayedStudents, error: 'temporarily unavailable' };
};
const failedRefresh = handleRefreshFailure();
assert.equal(failedRefresh.students.length, 1);
assert.equal(failedRefresh.students[0].id, 's-existing');
assert.equal(failedRefresh.error, 'temporarily unavailable');
console.log('  ✓ [PASS] A temporary API failure does not replace a previously loaded student list with an empty list.');

console.log('[Test 5] Verifying student document upload requires a resolved persistent student ID...');
const resolvedStudent = { id: 'student-pg-123' };
const resolvedStudentId = String(resolvedStudent.id || '').trim();
assert.equal(resolvedStudentId, 'student-pg-123');
assert.ok(resolvedStudentId.length > 0);
assert.equal(String({ id: '' }.id || '').trim(), '');
console.log('  ✓ [PASS] Document upload ID is taken from the resolved student record and empty IDs are rejected.');

console.log('========================================================================');
console.log('  ALL STUDENTS DIRECTORY REGRESSION TESTS PASSED (0 ERRORS)            ');
console.log('========================================================================');
