import { SchoolStoreData, UserRole } from '../types';
import { NavItemKey } from '../components/Sidebar';

export type PermissionActionType = 'view' | 'edit' | 'delete' | 'export' | 'print' | 'create' | string;

/**
 * Standard least-privilege default role permission matrix.
 * Used when a custom role does not specify granular permissions or during initialization.
 * Follows the Fail-Closed security principle: any unlisted module/action is strictly denied.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<string, Record<string, string[]>> = {
  'Super Admin': {
    all: ['view', 'create', 'edit', 'delete', 'export', 'print', 'approve']
  },
  'School Admin': {
    all: ['view', 'create', 'edit', 'delete', 'export', 'print', 'approve']
  },
  'Principal': {
    dashboard: ['view', 'print', 'export'],
    today: ['view', 'print', 'export'],
    students: ['view', 'create', 'edit', 'print', 'export'],
    admissions: ['view', 'create', 'edit', 'print', 'export'],
    'parent-portal': ['view', 'create', 'edit', 'print', 'export'],
    classes: ['view', 'create', 'edit', 'print', 'export'],
    attendance: ['view', 'create', 'edit', 'approve', 'print', 'export'],
    timetable: ['view', 'create', 'edit', 'print', 'export'],
    exams: ['view', 'create', 'edit', 'approve', 'print', 'export'],
    'hall-tickets': ['view', 'create', 'print', 'export'],
    'id-cards': ['view', 'create', 'print', 'export'],
    certificates: ['view', 'create', 'print', 'export'],
    invitations: ['view', 'create', 'print', 'export'],
    fees: ['view', 'print', 'export'],
    'fee-history': ['view', 'print', 'export'],
    'fee-statement': ['view', 'print', 'export'],
    'fee-reports': ['view', 'print', 'export'],
    accounts: ['view', 'print', 'export'],
    'basic-reports': ['view', 'print', 'export'],
    'advanced-reports': ['view', 'print', 'export'],
    analytics: ['view', 'print', 'export'],
    'ai-reports': ['view', 'print', 'export'],
    staff: ['view', 'create', 'edit', 'print', 'export'],
    payroll: ['view', 'print', 'export'],
    transport: ['view', 'print', 'export'],
    library: ['view', 'print', 'export'],
    hostel: ['view', 'print', 'export'],
    inventory: ['view', 'print', 'export'],
    meetings: ['view', 'create', 'edit', 'print', 'export'],
    events: ['view', 'create', 'edit', 'print', 'export'],
    requests: ['view', 'create', 'edit', 'approve', 'print', 'export'],
    sms: ['view', 'create'],
    whatsapp: ['view', 'create'],
    automation: ['view'],
    'teqverse-ai': ['view'],
    'ai-intelligence': ['view'],
    'ai-document-intelligence': ['view'],
    utilities: ['view'],
    'school-branding': ['view'],
    'subscription-license': ['view'],
    'integrations-support': ['view', 'create', 'edit'],
    'audit-history': ['view', 'export'],
    'lan-offline': ['view']
  },
  'Vice Principal': {
    dashboard: ['view', 'print', 'export'],
    today: ['view', 'print'],
    students: ['view', 'create', 'edit', 'print', 'export'],
    admissions: ['view', 'create', 'edit'],
    'parent-portal': ['view', 'create', 'edit'],
    classes: ['view', 'create', 'edit', 'print'],
    attendance: ['view', 'create', 'edit', 'approve', 'print'],
    timetable: ['view', 'create', 'edit', 'print'],
    exams: ['view', 'create', 'edit', 'approve', 'print'],
    'hall-tickets': ['view', 'create', 'print'],
    'id-cards': ['view', 'print'],
    certificates: ['view', 'create', 'print'],
    invitations: ['view', 'create', 'print'],
    'basic-reports': ['view', 'print'],
    staff: ['view', 'print'],
    meetings: ['view', 'create', 'print'],
    events: ['view', 'create', 'print'],
    requests: ['view', 'create', 'edit', 'print']
  },
  'Accountant': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    fees: ['view', 'create', 'edit', 'print', 'export'],
    'fee-history': ['view', 'print', 'export'],
    'fee-statement': ['view', 'print', 'export'],
    'fee-reports': ['view', 'print', 'export'],
    accounts: ['view', 'create', 'edit', 'print', 'export'],
    payroll: ['view', 'create', 'edit', 'print', 'export'],
    'basic-reports': ['view', 'print', 'export'],
    'advanced-reports': ['view', 'print', 'export'],
    analytics: ['view', 'print'],
    requests: ['view', 'edit', 'print']
  },
  'Cashier': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    fees: ['view', 'create', 'print'],
    'fee-history': ['view', 'print'],
    'fee-statement': ['view', 'print'],
    'fee-reports': ['view', 'print'],
    accounts: ['view', 'print'],
    requests: ['view', 'print']
  },
  'Teacher': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    'parent-portal': ['view', 'create', 'edit'],
    classes: ['view'],
    attendance: ['view', 'create', 'edit', 'print'],
    timetable: ['view', 'print'],
    exams: ['view', 'create', 'edit', 'print'],
    'hall-tickets': ['view', 'print'],
    meetings: ['view', 'print'],
    events: ['view', 'print'],
    library: ['view'],
    requests: ['view', 'edit']
  },
  'Class Teacher': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    'parent-portal': ['view', 'create', 'edit'],
    classes: ['view'],
    attendance: ['view', 'create', 'edit', 'print', 'export'],
    timetable: ['view', 'print'],
    exams: ['view', 'create', 'edit', 'print'],
    'hall-tickets': ['view', 'print'],
    'id-cards': ['view', 'print'],
    certificates: ['view', 'create', 'print'],
    meetings: ['view', 'create', 'print'],
    events: ['view', 'print'],
    library: ['view'],
    requests: ['view', 'edit']
  },
  'Staff': {
    dashboard: ['view'],
    today: ['view'],
    attendance: ['view'],
    meetings: ['view'],
    events: ['view'],
    payroll: ['view'],
    requests: ['view', 'create']
  },
  'Librarian': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    staff: ['view'],
    library: ['view', 'create', 'edit', 'delete', 'print', 'export']
  },
  'Transport Manager': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    transport: ['view', 'create', 'edit', 'delete', 'print', 'export']
  },
  'Driver': {
    dashboard: ['view'],
    today: ['view'],
    transport: ['view', 'print']
  },
  'Hostel Warden': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'print'],
    hostel: ['view', 'create', 'edit', 'print', 'export']
  },
  'Administrative Officer': {
    dashboard: ['view', 'print', 'export'],
    today: ['view', 'print'],
    students: ['view', 'create', 'edit', 'print', 'export'],
    admissions: ['view', 'create', 'edit', 'print', 'export'],
    'parent-portal': ['view', 'create', 'edit'],
    classes: ['view', 'create', 'edit', 'print'],
    attendance: ['view', 'create', 'edit', 'print', 'export'],
    staff: ['view', 'create', 'edit', 'print', 'export'],
    inventory: ['view', 'create', 'edit', 'print', 'export'],
    transport: ['view', 'print'],
    hostel: ['view', 'print'],
    meetings: ['view', 'create', 'edit', 'print'],
    events: ['view', 'create', 'edit', 'print'],
    certificates: ['view', 'create', 'print'],
    'integrations-support': ['view', 'create'],
    requests: ['view', 'create', 'edit', 'print', 'export']
  },
  'Admin': {
    all: ['view', 'create', 'edit', 'delete', 'export', 'print', 'approve']
  },
  'Receptionist': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view', 'create', 'print'],
    admissions: ['view', 'create', 'print'],
    meetings: ['view', 'create', 'print'],
    events: ['view', 'print'],
    'id-cards': ['view', 'print'],
    requests: ['view', 'create', 'print']
  },
  'Student': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view'],
    'parent-portal': ['view', 'create'],
    attendance: ['view'],
    timetable: ['view'],
    exams: ['view', 'print'],
    'hall-tickets': ['view', 'print'],
    'id-cards': ['view', 'print'],
    certificates: ['view', 'print'],
    fees: ['view', 'print'],
    'fee-statement': ['view', 'print'],
    library: ['view'],
    meetings: ['view'],
    events: ['view'],
    requests: ['view', 'create']
  },
  'Parent': {
    dashboard: ['view'],
    today: ['view'],
    students: ['view'],
    'parent-portal': ['view', 'create'],
    attendance: ['view'],
    timetable: ['view'],
    exams: ['view', 'print'],
    'hall-tickets': ['view', 'print'],
    'id-cards': ['view', 'print'],
    certificates: ['view', 'print'],
    fees: ['view', 'print'],
    'fee-statement': ['view', 'print'],
    meetings: ['view'],
    events: ['view'],
    transport: ['view'],
    requests: ['view', 'create']
  }
};

/**
 * Enforces server-aligned Role-Based Access Control on UI navigation and actions.
 * Guarantees Fail-Closed: returns FALSE if any check fails or entity is unauthorized.
 */
export function hasPermission(
  storeOrRole: SchoolStoreData | UserRole | string | undefined | null,
  roleOrTab?: UserRole | string | undefined | null,
  tabOrAction?: NavItemKey | string,
  rawAction?: PermissionActionType | string
): boolean {
  let store: SchoolStoreData | undefined | null = null;
  let role: string | undefined | null = null;
  let tab: string | undefined = undefined;
  let action: PermissionActionType = 'view';

  // Support both (store, role, tab, action) and (role, tab, action)
  if (typeof storeOrRole === 'string') {
    role = storeOrRole;
    tab = typeof roleOrTab === 'string' ? roleOrTab : undefined;
    action = (typeof tabOrAction === 'string' ? tabOrAction : 'view') as PermissionActionType;
  } else {
    store = storeOrRole;
    role = typeof roleOrTab === 'string' ? roleOrTab : null;
    tab = typeof tabOrAction === 'string' ? tabOrAction : undefined;
    action = (typeof rawAction === 'string' ? rawAction : 'view') as PermissionActionType;
  }

  // Normalize action aliases
  if ((action as string) === 'read') action = 'view';
  if ((action as string) === 'write') action = 'create';
  if ((action as string) === 'update') action = 'edit';

  if (!role || typeof role !== 'string' || !tab || typeof tab !== 'string') return false;

  // 1. Super Admin and School Admin have universal access
  if (role === 'Super Admin' || role === 'School Admin') {
    return true;
  }

  // 2. Custom Role permissions defined dynamically in the SchoolStore
  if (store && Array.isArray(store.roles)) {
    const roleObj = store.roles.find(r => r.name === role);
    if (roleObj && Array.isArray(roleObj.permissions) && roleObj.permissions.length > 0) {
      // Direct string list check (e.g. ['dashboard', 'students', 'all'])
      if (roleObj.permissions.includes(tab as any) || roleObj.permissions.includes('all' as any)) {
        return true;
      }
      // Granular module permission object check (e.g. [{ module: 'students', view: true }])
      const modPerm = roleObj.permissions.find(
        (p: any) => p && typeof p === 'object' && (p.module === tab || p.module === 'all')
      );
      if (modPerm) {
        if (typeof modPerm[action] === 'boolean') {
          return modPerm[action];
        }
        return Boolean(modPerm.view ?? false);
      }
      // If granular permission objects exist for this role, deny access to unlisted modules
      const hasGranularObjects = roleObj.permissions.some((p: any) => p && typeof p === 'object' && p.module);
      if (hasGranularObjects) {
        return false;
      }
    }
  }

  // 3. Fallback to authoritative Default Role Matrix (Fail-Closed)
  const roleMatrix = DEFAULT_ROLE_PERMISSIONS[role];
  if (!roleMatrix) {
    return false; // Unknown role: strictly deny
  }

  if (roleMatrix.all && roleMatrix.all.includes(action)) {
    return true;
  }

  const moduleActions = roleMatrix[tab];
  if (moduleActions && Array.isArray(moduleActions)) {
    return moduleActions.includes(action);
  }

  // Fail closed by default
  return false;
}
