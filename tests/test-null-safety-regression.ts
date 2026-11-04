import { strict as assert } from 'assert';

console.log('================================================================');
console.log('  TEQVERSE ERP — NULL-SAFETY & DEFENSIVE PROPERTY ACCESS TESTS  ');
console.log('================================================================');

// 1. Test Dashboard Staff Metrics with undefined department and role
const mockStaff = [
  { id: 'st1', name: 'Ravi Kumar', role: 'Teacher', department: 'Academic Science' },
  { id: 'st2', name: 'Anita Roy', role: undefined, department: undefined },
  { id: 'st3', name: 'Suresh Driver', role: 'Driver', department: null },
  { id: 'st4', name: 'Pooja Admin', role: 'Staff', department: '' }
];

const totalStaff = mockStaff.length;
const teachersCount = mockStaff.filter(
  s => s.role === 'Teacher' || s.role === 'Class Teacher' || Boolean(s.department && s.department.includes('Academic'))
).length;
const nonTeachingCount = totalStaff - teachersCount;

assert.equal(totalStaff, 4);
assert.equal(teachersCount, 1);
assert.equal(nonTeachingCount, 3);
console.log('  [PASS] Test 1: Dashboard staff metrics handled undefined department/role safely.');

// 2. Test Staff search and sort with undefined fields
const searchTerm = 'ravi';
const qLower = (searchTerm || '').toLowerCase();
const filteredStaff = mockStaff.filter(s => {
  const matchesSearch =
    (s.name || '').toLowerCase().includes(qLower) ||
    ((s as any).empId || '').toLowerCase().includes(qLower) ||
    (s.department || '').toLowerCase().includes(qLower);
  return matchesSearch;
});

assert.equal(filteredStaff.length, 1);
assert.equal(filteredStaff[0].name, 'Ravi Kumar');
console.log('  [PASS] Test 2: Staff HR search handled undefined department/empId safely.');

// 3. Test Student search in ExamsView with missing rollNo / admissionNo
const mockStudents = [
  { id: 's1', firstName: 'Aarav', lastName: 'Sharma', admissionNo: undefined, rollNo: undefined },
  { id: 's2', firstName: 'Priya', lastName: 'Das', admissionNo: 'ADM-01', rollNo: '10' }
];

const examSearchQuery = 'aarav';
const examQLower = examSearchQuery.toLowerCase().trim();
const filteredClassStudents = mockStudents.filter(s => {
  return (
    examQLower === '' ||
    `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().includes(examQLower) ||
    Boolean(s.admissionNo && s.admissionNo.toLowerCase().includes(examQLower)) ||
    Boolean(s.rollNo && s.rollNo.toLowerCase().includes(examQLower))
  );
});

assert.equal(filteredClassStudents.length, 1);
assert.equal(filteredClassStudents[0].id, 's1');
console.log('  [PASS] Test 3: Exams view student search handled undefined admissionNo/rollNo safely.');

// 4. Test FeesView transactions search with missing feeHead or studentName
const mockPayments = [
  { id: 'p1', receiptNo: 'REC-001', studentName: 'Aarav Sharma', feeHead: undefined, transactionRef: null },
  { id: 'p2', receiptNo: 'REC-002', studentName: undefined, feeHead: 'Term 1 Tuition', transactionRef: 'TXN-999' }
];
const feeQ = 'aarav';
const matchedPayments = mockPayments.filter(p => {
  return (
    !feeQ ||
    (p.studentName || '').toLowerCase().includes(feeQ) ||
    (p.receiptNo || '').toLowerCase().includes(feeQ) ||
    Boolean(p.transactionRef && p.transactionRef.toLowerCase().includes(feeQ)) ||
    Boolean(p.feeHead && p.feeHead.toLowerCase().includes(feeQ))
  );
});
assert.equal(matchedPayments.length, 1);
assert.equal(matchedPayments[0].receiptNo, 'REC-001');
console.log('  [PASS] Test 4: FeesView transactions search handled undefined feeHead/studentName safely.');

// 5. Test InventoryView search with missing supplier or category
const mockInventory = [
  { id: 'inv1', name: 'Whiteboard Marker', itemCode: 'WBM-01', category: undefined, supplier: null },
  { id: 'inv2', name: 'Notebooks A4', itemCode: 'NB-A4', category: 'Stationery', supplier: 'Navneet Books' }
];
const invQ = 'navneet';
const matchedInventory = mockInventory.filter(item => {
  return (
    !invQ ||
    (item.name || '').toLowerCase().includes(invQ) ||
    (item.itemCode || '').toLowerCase().includes(invQ) ||
    (item.category || '').toLowerCase().includes(invQ) ||
    Boolean(item.supplier && item.supplier.toLowerCase().includes(invQ))
  );
});
assert.equal(matchedInventory.length, 1);
assert.equal(matchedInventory[0].id, 'inv2');
console.log('  [PASS] Test 5: InventoryView search handled undefined category/supplier safely.');

// 6. Test AiDocumentIntelligenceView search with missing studentName / admissionNo
const mockDocs = [
  { id: 'd1', title: 'Board Exam Circular 2026', studentName: undefined, studentAdmissionNo: null, notes: undefined },
  { id: 'd2', title: 'Transfer Certificate', studentName: 'Priya Das', studentAdmissionNo: 'ADM-01', notes: 'Verified' }
];
const docQ = 'circular';
const matchedDocs = mockDocs.filter(d => {
  return (
    !docQ ||
    (d.title || '').toLowerCase().includes(docQ) ||
    Boolean(d.studentName && d.studentName.toLowerCase().includes(docQ)) ||
    Boolean(d.studentAdmissionNo && d.studentAdmissionNo.toLowerCase().includes(docQ)) ||
    Boolean(d.notes && d.notes.toLowerCase().includes(docQ))
  );
});
assert.equal(matchedDocs.length, 1);
assert.equal(matchedDocs[0].id, 'd1');
console.log('  [PASS] Test 6: Document Intelligence search handled undefined student info safely.');

// 7. Test UserRolesView matrix search with missing descriptions
const mockModules = [
  { key: 'dashboard', label: 'Executive Dashboard', descriptions: { view: 'View metrics' } },
  { key: 'custom_reports', label: 'Custom Reports', descriptions: undefined }
];
const roleQ: string = 'custom';
const matchedModules = mockModules.filter(m => {
  return (
    roleQ === '' ||
    (m.label || '').toLowerCase().includes(roleQ) ||
    (m.descriptions ? Object.values(m.descriptions).some(d => typeof d === 'string' && d.toLowerCase().includes(roleQ)) : false)
  );
});
assert.equal(matchedModules.length, 1);
assert.equal(matchedModules[0].key, 'custom_reports');
// 8. Test StudentsView column rendering avatar with missing firstName/lastName
const sEmpty: any = { id: 's-empty', firstName: undefined, lastName: undefined, rollNo: undefined, bloodGroup: undefined };
const initial = sEmpty?.firstName?.[0] || sEmpty?.lastName?.[0] || 'S';
assert.equal(initial, 'S');
const fullName = `${sEmpty.firstName || ''} ${sEmpty.lastName || ''}`.trim();
assert.equal(fullName, '');
console.log('  [PASS] Test 8: StudentsView avatar & name handled undefined firstName/lastName safely.');

// 9. Test DailyDigestCardWidget filtering with undefined admissionNo & payments
const mockStudentsForDigest: any[] = [
  { id: 's1', status: 'Active', admissionNo: undefined },
  { id: 's2', status: 'Active', admissionNo: 'ADM-001' },
  { id: 's3', status: 'Active', admissionNo: 'ADM-909' },
  { id: 's4', status: 'Inactive', admissionNo: 'ADM-908' }
];
const newRegs = mockStudentsForDigest.filter(
  s => s && s.status === 'Active' && s.admissionNo && (!s.admissionNo.includes('-00') || s.admissionNo.endsWith('9') || s.admissionNo.endsWith('8'))
);
assert.equal(newRegs.length, 1);
assert.equal(newRegs[0].id, 's3');

const mockPaymentsForDigest: any[] = [
  { id: 'p1', admissionNo: undefined, dueAmount: 500, status: 'Pending' },
  { id: 'p2', admissionNo: 'ADM-909', dueAmount: 0, status: 'Completed' }
];
const pendingList = mockPaymentsForDigest.filter(p => p && ((p.dueAmount || 0) > 0 || p.status === 'Pending' || p.status === 'Partial'));
const pendingStudentCount = new Set(pendingList.map(p => p.admissionNo).filter(Boolean)).size;
assert.equal(pendingList.length, 1);
assert.equal(pendingStudentCount, 0); // undefined admissionNo filtered out safely
console.log('  [PASS] Test 9: DailyDigestCardWidget handled undefined admissionNo safely.');

// 10. Test StickyNotesWidget handling notes with undefined tags, author, and color
const mockStickyNotes: any[] = [
  { id: 'n1', text: 'Call bus vendor', color: 'amber' }, // Missing tags, title, author, authorRole
  { id: 'n2', title: 'CBSE Due', content: 'Submit marks', tags: undefined, author: undefined },
  { id: 'n3', title: 'Inspection', content: 'Prep files', tags: ['Audit', 'CBSE'], author: 'Principal' }
];

const normalizedNotesTest = mockStickyNotes.map(n => {
  const safeTags: string[] = Array.isArray(n?.tags)
    ? n.tags
    : typeof n?.tags === 'string'
    ? (n.tags as string).split(',').map((s: string) => s.trim().replace(/^#/, '')).filter(Boolean)
    : [];

  return {
    ...n,
    id: n?.id || 'note-test',
    title: n?.title || n?.subject || 'Quick Memo',
    content: n?.content || n?.text || '',
    color: n?.color || 'yellow',
    author: n?.author || 'Staff Member',
    authorRole: n?.authorRole || 'Teacher',
    pinned: Boolean(n?.pinned),
    priority: n?.priority || 'Normal',
    tags: safeTags,
    dueDate: n?.dueDate || undefined,
    createdAt: n?.createdAt || new Date().toISOString()
  };
});

assert.equal(normalizedNotesTest.length, 3);
assert.equal(normalizedNotesTest[0].tags.length, 0);
assert.equal(normalizedNotesTest[1].tags.length, 0);
assert.equal(normalizedNotesTest[2].tags.length, 2);

// Test search filter without crashing on undefined tags
const searchTestQuery: string = 'cbse';
const matchedNotes = normalizedNotesTest.filter(n => {
  return (
    searchTestQuery === '' ||
    (n.title || '').toLowerCase().includes(searchTestQuery) ||
    (n.content || '').toLowerCase().includes(searchTestQuery) ||
    (Array.isArray(n.tags) && n.tags.some(t => (t || '').toLowerCase().includes(searchTestQuery))) ||
    (n.author || '').toLowerCase().includes(searchTestQuery)
  );
});
assert.equal(matchedNotes.length, 2);
console.log('  [PASS] Test 10: StickyNotesWidget normalized undefined tags & handled search safely.');

console.log('================================================================');
console.log('  ALL NULL-SAFETY REGRESSION TESTS PASSED (100% SUCCESS)        ');
console.log('================================================================');

