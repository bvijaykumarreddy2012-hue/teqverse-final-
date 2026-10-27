import { AuditLogEntry, SchoolStoreData, UserRole } from '../types';
import { loadSchoolStore, saveSchoolStore } from './schoolStore';
import {
  permissionAuditLogService,
  PermissionAuditLogEntry,
  PermissionAuditActionType,
  PERMISSION_JUSTIFICATION_STRINGS
} from './permissionAuditLogService';
import type { HardwarePermissionType, PermissionState } from './androidPermissionService';

const STORAGE_KEY_AUDIT_LOGS = 'teqverse_audit_logs_v1';

export interface CreateAuditEntryParams {
  userId?: string;
  userName?: string;
  userRole?: string;
  action: AuditLogEntry['action'] | string;
  module: string;
  recordId: string;
  recordName: string;
  changesSummary?: string;
  oldData?: any;
  newData?: any;
  reversible?: boolean;
}

export function createAuditEntry(
  userIdOrParams: string | CreateAuditEntryParams,
  userName?: string,
  userRole?: UserRole | string,
  action?: AuditLogEntry['action'] | string,
  module?: string,
  recordId?: string,
  recordName?: string,
  oldData?: any,
  newData?: any,
  reversible?: boolean
): AuditLogEntry {
  if (typeof userIdOrParams === 'object' && userIdOrParams !== null) {
    const p = userIdOrParams;
    return {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: p.userId || 'usr-admin',
      userName: p.userName || 'System Administrator',
      userRole: (p.userRole as UserRole) || 'Super Admin',
      action: (p.action as AuditLogEntry['action']) || 'UPDATE',
      module: p.module,
      recordId: p.recordId,
      recordName: p.recordName,
      oldData: p.oldData,
      newData: p.newData,
      changesSummary: p.changesSummary,
      timestamp: new Date().toISOString(),
      reversible: Boolean(p.reversible),
      isReversed: false
    };
  }

  return {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: userIdOrParams || 'usr-admin',
    userName: userName || 'System Administrator',
    userRole: (userRole as UserRole) || 'Super Admin',
    action: (action as AuditLogEntry['action']) || 'UPDATE',
    module: module || 'system',
    recordId: recordId || 'unknown',
    recordName: recordName || 'Record',
    oldData,
    newData,
    changesSummary: `${action || 'UPDATE'} on ${recordName || 'Record'} in ${module || 'system'}`,
    timestamp: new Date().toISOString(),
    reversible: Boolean(reversible),
    isReversed: false
  };
}

export function saveAuditLogs(logs: AuditLogEntry[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_AUDIT_LOGS, JSON.stringify(logs.slice(0, 500)));
    }
    const store = loadSchoolStore();
    store.auditLogs = logs.slice(0, 500);
    saveSchoolStore(store);
  } catch (err) {
    console.warn('[AuditService] Failed to save audit logs:', err);
  }
}

export function loadAuditLogs(): AuditLogEntry[] {
  try {
    const store = loadSchoolStore();
    if (Array.isArray(store.auditLogs) && store.auditLogs.length > 0) {
      return store.auditLogs;
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_AUDIT_LOGS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch (err) {
    console.warn('[AuditService] Failed to load audit logs:', err);
  }
  return [];
}

export function recordAuditLog(
  storeOrParams: SchoolStoreData | CreateAuditEntryParams,
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void,
  userId?: string,
  userName?: string,
  userRole?: UserRole | string,
  action?: AuditLogEntry['action'] | string,
  module?: string,
  recordId?: string,
  recordName?: string,
  oldData?: any,
  newData?: any,
  reversible?: boolean
): AuditLogEntry {
  if (!onUpdateStore && 'action' in storeOrParams && 'module' in storeOrParams) {
    const entry = createAuditEntry(storeOrParams as CreateAuditEntryParams);
    const current = loadAuditLogs();
    saveAuditLogs([entry, ...current]);
    return entry;
  }

  const entry = createAuditEntry(
    userId || 'usr-admin',
    userName,
    userRole,
    action,
    module,
    recordId,
    recordName,
    oldData,
    newData,
    reversible
  );

  const current = loadAuditLogs();
  const updatedLogs = [entry, ...current].slice(0, 500);
  saveAuditLogs(updatedLogs);

  if (onUpdateStore) {
    onUpdateStore(prev => ({
      ...prev,
      auditLogs: [entry, ...(prev.auditLogs || [])].slice(0, 500)
    }));
  }

  return entry;
}

export function recordDevicePermissionAudit(params: {
  permissionType: HardwarePermissionType;
  actionType: PermissionAuditActionType;
  responseState: PermissionState;
  contextModule?: string;
  errorCode?: string;
  message?: string;
  userRole?: string;
  justification?: string;
}): PermissionAuditLogEntry {
  return permissionAuditLogService.recordPermissionEvent(params);
}

export function getDevicePermissionAuditLogs(
  filterType?: HardwarePermissionType
): PermissionAuditLogEntry[] {
  return permissionAuditLogService.getAuditLogs(filterType);
}

export { permissionAuditLogService, PERMISSION_JUSTIFICATION_STRINGS };
export type { PermissionAuditLogEntry, PermissionAuditActionType };

export function getReversibleActions(store?: SchoolStoreData): AuditLogEntry[] {
  const sourceLogs =
    store && Array.isArray(store.auditLogs) && store.auditLogs.length > 0
      ? store.auditLogs
      : loadAuditLogs();
  return sourceLogs.filter(l => l.reversible && !l.isReversed);
}

export function undoAction(
  auditId: string,
  store?: SchoolStoreData,
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void
): boolean {
  const logs =
    store && Array.isArray(store.auditLogs) && store.auditLogs.length > 0
      ? store.auditLogs
      : loadAuditLogs();
  const target = logs.find(l => l.id === auditId);
  if (!target) return false;

  const updated = logs.map(l => (l.id === auditId ? { ...l, isReversed: true } : l));
  saveAuditLogs(updated);

  if (onUpdateStore) {
    onUpdateStore(prev => {
      const next = {
        ...prev,
        auditLogs: (prev.auditLogs || []).map(l =>
          l.id === auditId ? { ...l, isReversed: true } : l
        )
      };
      if (target.action === 'DELETE' && target.oldData && target.module === 'students') {
        next.students = [target.oldData, ...(prev.students || [])];
      }
      return next;
    });
  }
  return true;
}
