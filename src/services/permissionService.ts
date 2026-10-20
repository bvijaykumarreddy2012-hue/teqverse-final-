import { SchoolStoreData, UserRole } from '../types';
import { NavItemKey } from '../components/Sidebar';

export type PermissionActionType = 'view' | 'edit' | 'delete' | 'export' | string;

export function hasPermission(
  store: SchoolStoreData,
  role: UserRole,
  tab: NavItemKey | string,
  action: 'view' | 'edit' | 'delete' | 'export' | string = 'view'
): boolean {
  void action;
  if (role === 'Super Admin') return true;
  if (!store.roles) return true;
  const roleObj = store.roles.find(r => r.name === role);
  if (!roleObj) return true;
  if (roleObj.permissions && Array.isArray(roleObj.permissions)) {
    return roleObj.permissions.includes(tab as any) || roleObj.permissions.includes('all' as any);
  }
  return true;
}
