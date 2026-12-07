export interface ClassStructureValidationInput {
  name: string;
  sections: string[];
  capacity: number;
  activeStudentCount: number;
  existingClassNames: string[];
  currentClassName?: string;
  assignedTeacher?: string;
  activeTeacherNames: string[];
  removedSectionsWithStudents?: string[];
}

export function normalizeSectionNames(sections: string[]): string[] {
  return [...new Set((sections || []).map(section => String(section).trim().toUpperCase()).filter(Boolean))];
}

export function validateClassStructure(input: ClassStructureValidationInput): string | null {
  const name = input.name.trim();
  if (!name) return 'Enter a class or grade name.';

  const duplicate = input.existingClassNames.some(existing =>
    existing.trim().toLowerCase() === name.toLowerCase() &&
    existing.trim().toLowerCase() !== (input.currentClassName || '').trim().toLowerCase()
  );
  if (duplicate) return `Class "${name}" already exists.`;

  if (input.sections.length === 0) return 'A class must have at least one section.';
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 150) {
    return 'Class capacity must be a whole number between 1 and 150.';
  }
  if (input.capacity < input.activeStudentCount) {
    return `Capacity cannot be lower than the ${input.activeStudentCount} active students already enrolled.`;
  }
  if (input.assignedTeacher && !input.activeTeacherNames.includes(input.assignedTeacher)) {
    return 'The assigned class teacher is not active. Select an active teacher or clear the assignment.';
  }
  if ((input.removedSectionsWithStudents || []).length > 0) {
    return `Cannot remove section(s) ${input.removedSectionsWithStudents!.join(', ')} while students are assigned. Move those students first.`;
  }
  return null;
}
