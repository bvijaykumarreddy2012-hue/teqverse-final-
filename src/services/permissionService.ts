import { SchoolStoreData, UserRole } from '../types';
import { NavItemKey } from '../components/Sidebar';

export type PermissionActionType = 'view' | 'edit' | 'delete' | 'export' | string;

export function hasPermission(
  store: SchoolStoreData,
  role: UserRole,
  tab: NavItemKey | string,
  action: 'view' | 'edit' | 'delete' | 'export' | string = 'view'
): boolean {
  if (role === 'Super Admin') return true;
  if (!store || !store.roles) return true;
  const roleObj = store.roles.find(r => r.name === role);
  if (!roleObj) return true;
  if (roleObj.permissions && Array.isArray(roleObj.permissions)) {
    // 1. Direct string list check (e.g. ['dashboard', 'students', 'all'])
    if (roleObj.permissions.includes(tab as any) || roleObj.permissions.includes('all' as any)) {
      return true;
    }
    // 2. Granular module permission object check (e.g. [{ module: 'students', view: true }])
    const modPerm = roleObj.permissions.find(
      (p: any) => p && typeof p === 'object' && (p.module === tab || p.module === 'all')
    );
    if (modPerm) {
      if (typeof modPerm[action] === 'boolean') {
        return modPerm[action];
      }
      return Boolean(modPerm.view ?? true);
    }
    // If granular permissions exist for other modules but this module is absent, deny access
    const hasGranularObjects = roleObj.permissions.some((p: any) => p && typeof p === 'object' && p.module);
    if (hasGranularObjects) {
      return false;
    }
  }
  return true;
}
