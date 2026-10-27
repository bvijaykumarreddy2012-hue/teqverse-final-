import { Capacitor } from '@capacitor/core';
import type { HardwarePermissionType, PermissionState } from './androidPermissionService';
import { loadSchoolStore, saveSchoolStore } from './schoolStore';
import { syncEngine } from './syncEngine';

export type PermissionAuditActionType =
  | 'CHECK'
  | 'REQUEST'
  | 'USER_RESPONSE'
  | 'FIRST_LAUNCH_PROMPT'
  | 'TEST_VERIFICATION'
  | 'FALLBACK_CAPTURE'
  | 'OPEN_SETTINGS';

export interface PermissionAuditLogEntry {
  id: string;
  timestamp: string;
  permissionType: HardwarePermissionType;
  actionType: PermissionAuditActionType;
  responseState: PermissionState;
  platform: string;
  isNative: boolean;
  justification: string;
  contextModule?: string;
  errorCode?: string;
  message?: string;
  userRole?: string;
}

export const PERMISSION_JUSTIFICATION_STRINGS: Record<HardwarePermissionType, string> = {
  camera:
    'TEQVERSE School ERP requires Camera access to scan student admission documents via OCR, capture scholar/staff profile photos, and verify QR/barcode ID cards and hall tickets.',
  microphone:
    'TEQVERSE School ERP requires Microphone access for two-way live virtual classroom audio, faculty broadcasts, and hands-free ERP voice assistant navigation.',
  location:
    'TEQVERSE School ERP requires Location (GPS) access to track active school bus fleet routes in real time and compute student pickup/drop proximity alerts.',
  notifications:
    'TEQVERSE School ERP requires Notification permission to deliver instant alerts for fee payment receipts, student attendance status, examination schedules, and emergency campus circulars.',
  storage:
    'TEQVERSE School ERP requires Storage access to cache encrypted academic records in the Document Vault and save generated PDF report cards, fee receipts, and transfer certificates offline.'
};

const STORAGE_KEY_PERMISSION_AUDIT_LOGS = 'teqverse_permission_audit_logs_v1';
const MAX_PERMISSION_AUDIT_LOGS = 500;

export class PermissionAuditLogService {
  private static instance: PermissionAuditLogService;

  public static getInstance(): PermissionAuditLogService {
    if (!PermissionAuditLogService.instance) {
      PermissionAuditLogService.instance = new PermissionAuditLogService();
    }
    return PermissionAuditLogService.instance;
  }

  /**
   * Captures and saves a device permission request or user response into both
   * the dedicated local audit store and the main SchoolStoreData (`permissionAuditLogs` & `auditLogs`).
   */
  public recordPermissionEvent(params: {
    permissionType: HardwarePermissionType;
    actionType: PermissionAuditActionType;
    responseState: PermissionState;
    contextModule?: string;
    errorCode?: string;
    message?: string;
    userRole?: string;
    justification?: string;
  }): PermissionAuditLogEntry {
    const nowIso = new Date().toISOString();
    const isNative = Capacitor.isNativePlatform();
    const currentPlatform = Capacitor.getPlatform();

    const entry: PermissionAuditLogEntry = {
      id: `perm-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: nowIso,
      permissionType: params.permissionType,
      actionType: params.actionType,
      responseState: params.responseState,
      platform: currentPlatform,
      isNative,
      justification:
        params.justification ||
        PERMISSION_JUSTIFICATION_STRINGS[params.permissionType] ||
        `Device ${params.permissionType} permission access for TEQVERSE ERP`,
      contextModule: params.contextModule || 'device-permissions',
      errorCode: params.errorCode,
      message:
        params.message ||
        `Permission '${params.permissionType}' ${params.actionType.toLowerCase()} completed with state '${params.responseState}'`,
      userRole: params.userRole || 'Authenticated User'
    };

    try {
      // 1. Persist in dedicated localStorage key for fast synchronous retrieval
      const existingLogs = this.getLogsFromLocalStorage();
      const updatedLogs = [entry, ...existingLogs].slice(0, MAX_PERMISSION_AUDIT_LOGS);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_PERMISSION_AUDIT_LOGS, JSON.stringify(updatedLogs));
      }

      // 2. Also synchronize into the application's authoritative local store (SchoolStoreData)
      try {
        const store = loadSchoolStore();
        const currentPermLogs = Array.isArray(store.permissionAuditLogs)
          ? store.permissionAuditLogs
          : [];
        store.permissionAuditLogs = [entry, ...currentPermLogs].slice(0, MAX_PERMISSION_AUDIT_LOGS);

        // Append a corresponding summary entry into general store.auditLogs for unified security auditing
        if (params.actionType !== 'CHECK') {
          const currentAuditLogs = Array.isArray(store.auditLogs) ? store.auditLogs : [];
          store.auditLogs = [
            {
              id: entry.id,
              userId: 'device-runtime',
              userName: `${entry.platform.toUpperCase()} Runtime (${entry.userRole})`,
              userRole: entry.userRole || 'System',
              action: `PERMISSION_${entry.actionType}`,
              module: entry.contextModule || 'device-permissions',
              recordId: `perm-${entry.permissionType}`,
              recordName: `${entry.permissionType.toUpperCase()} Permission`,
              changesSummary: `[${entry.responseState.toUpperCase()}] ${entry.message} — Justification: ${entry.justification}`,
              timestamp: entry.timestamp,
              reversible: false,
              isReversed: false
            },
            ...currentAuditLogs
          ].slice(0, MAX_PERMISSION_AUDIT_LOGS);
        }

        saveSchoolStore(store);

        // 2b. Enqueue cross-platform sync for non-check permission responses & settings changes
        if (params.actionType !== 'CHECK') {
          syncEngine.enqueueOperation(
            'permission_settings',
            'UPDATE',
            `perm-profile-${currentPlatform}`,
            {
              id: `perm-profile-${currentPlatform}`,
              platform: currentPlatform,
              isNative,
              lastPermissionEvent: entry,
              recentAuditLogs: store.permissionAuditLogs.slice(0, 50),
              updatedAt: nowIso
            },
            1
          );
        }
      } catch (storeErr) {
        console.warn('[PermissionAuditLog] Store sync warning:', storeErr);
      }

      // 3. Emit real-time DOM event for active audit viewers
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('teqverse_permission_audit_logged', { detail: entry })
        );
      }
    } catch (err) {
      console.warn('[PermissionAuditLog] Failed to persist permission audit entry:', err);
    }

    return entry;
  }

  private getLogsFromLocalStorage(): PermissionAuditLogEntry[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(STORAGE_KEY_PERMISSION_AUDIT_LOGS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Returns all captured device permission audit entries from the local store.
   */
  public getAuditLogs(filterType?: HardwarePermissionType): PermissionAuditLogEntry[] {
    let logs = this.getLogsFromLocalStorage();
    if (logs.length === 0) {
      try {
        const store = loadSchoolStore();
        if (Array.isArray(store.permissionAuditLogs)) {
          logs = store.permissionAuditLogs as PermissionAuditLogEntry[];
        }
      } catch {
        // Ignore fallback error
      }
    }
    if (filterType) {
      return logs.filter(l => l.permissionType === filterType);
    }
    return logs;
  }

  /**
   * Returns aggregated metrics across all recorded permission checks and user responses.
   */
  public getAuditSummary() {
    const logs = this.getAuditLogs();
    const totalEvents = logs.length;
    const requests = logs.filter(
      l =>
        l.actionType === 'REQUEST' ||
        l.actionType === 'USER_RESPONSE' ||
        l.actionType === 'FIRST_LAUNCH_PROMPT'
    );
    const grantedCount = logs.filter(l => l.responseState === 'granted').length;
    const deniedCount = logs.filter(
      l => l.responseState === 'denied' || l.responseState === 'permanently_denied'
    ).length;

    const byPermission: Record<
      HardwarePermissionType,
      { total: number; granted: number; denied: number; lastState?: PermissionState }
    > = {
      camera: { total: 0, granted: 0, denied: 0 },
      microphone: { total: 0, granted: 0, denied: 0 },
      location: { total: 0, granted: 0, denied: 0 },
      notifications: { total: 0, granted: 0, denied: 0 },
      storage: { total: 0, granted: 0, denied: 0 }
    };

    for (const log of logs) {
      const bucket = byPermission[log.permissionType];
      if (bucket) {
        bucket.total += 1;
        if (log.responseState === 'granted') bucket.granted += 1;
        if (log.responseState === 'denied' || log.responseState === 'permanently_denied') {
          bucket.denied += 1;
        }
        if (!bucket.lastState) {
          bucket.lastState = log.responseState;
        }
      }
    }

    return {
      totalEvents,
      totalRequests: requests.length,
      grantedCount,
      deniedCount,
      byPermission
    };
  }

  public clearAuditLogs(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY_PERMISSION_AUDIT_LOGS);
      }
      const store = loadSchoolStore();
      store.permissionAuditLogs = [];
      saveSchoolStore(store);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('teqverse_permission_audit_cleared'));
      }
    } catch (err) {
      console.warn('[PermissionAuditLog] Failed to clear permission audit logs:', err);
    }
  }
}

export const permissionAuditLogService = PermissionAuditLogService.getInstance();
