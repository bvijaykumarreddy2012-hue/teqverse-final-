export type SortOrder = 'asc' | 'desc';

export interface SortConfig<T> {
  field: keyof T | string;
  order: SortOrder;
}

/**
 * Generic reusable sorting utility function for list-based data views.
 *
 * @param data Array of records to sort
 * @param field The field name or custom property path to sort by
 * @param order 'asc' or 'desc'
 * @param customExtractors Optional map of field keys to custom value extractor functions
 * @returns A new sorted array (does not mutate original)
 */
export function sortData<T>(
  data: T[],
  field: keyof T | string,
  order: SortOrder = 'asc',
  customExtractors?: Record<string, (item: T) => any>
): T[] {
  if (!data || !Array.isArray(data) || data.length <= 1) return data ? [...data] : [];

  return [...data].sort((a, b) => {
    let valA: any;
    let valB: any;

    const fieldKey = String(field);

    if (customExtractors && customExtractors[fieldKey]) {
      valA = customExtractors[fieldKey](a);
      valB = customExtractors[fieldKey](b);
    } else {
      valA = (a as any)[fieldKey];
      valB = (b as any)[fieldKey];
    }

    // Convert strings to lowercase for case-insensitive comparison
    if (typeof valA === 'string') valA = valA.trim().toLowerCase();
    if (typeof valB === 'string') valB = valB.trim().toLowerCase();

    // Handle null / undefined values gracefully
    if (valA === null || valA === undefined || valA === '') valA = '';
    if (valB === null || valB === undefined || valB === '') valB = '';

    if (valA < valB) return order === 'asc' ? -1 : 1;
    if (valA > valB) return order === 'asc' ? 1 : -1;
    return 0;
  });
}

/**
 * Helper to toggle sort order or switch active sort field
 */
export function toggleSort<T>(
  currentField: keyof T | string,
  currentOrder: SortOrder,
  targetField: keyof T | string
): { field: keyof T | string; order: SortOrder } {
  if (currentField === targetField) {
    return {
      field: targetField,
      order: currentOrder === 'asc' ? 'desc' : 'asc'
    };
  }
  return {
    field: targetField,
    order: 'asc'
  };
}
