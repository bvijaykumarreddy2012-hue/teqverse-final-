import assert from 'node:assert/strict';
import { normalizeSectionNames, validateClassStructure } from '../src/utils/classStructure';

assert.deepEqual(normalizeSectionNames([' a ', 'B', 'A', '', 'b']), ['A', 'B']);

const base = {
  name: 'Grade 8',
  sections: ['A', 'B'],
  capacity: 40,
  activeStudentCount: 30,
  existingClassNames: ['Grade 7'],
  activeTeacherNames: ['Teacher One']
};
assert.equal(validateClassStructure(base), null);
assert.match(validateClassStructure({ ...base, existingClassNames: ['grade 8'] }) || '', /already exists/i);
assert.match(validateClassStructure({ ...base, sections: [] }) || '', /at least one section/i);
assert.match(validateClassStructure({ ...base, capacity: 20 }) || '', /lower than/i);
assert.match(validateClassStructure({ ...base, capacity: 0 }) || '', /between 1 and 150/i);
assert.match(validateClassStructure({ ...base, assignedTeacher: 'Inactive Teacher' }) || '', /not active/i);
assert.match(validateClassStructure({ ...base, removedSectionsWithStudents: ['B'] }) || '', /students are assigned/i);

console.log('Class structure validation: 8 assertions passed.');
