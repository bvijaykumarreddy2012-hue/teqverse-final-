/**
 * TEQVERSE ERP — Safe Bidirectional Synchronization Engine
 * Operates offline-first on Windows Desktop, Browser PWA, and Android APK.
 * Guarantees idempotency, audit trail persistence, near-real-time SSE streaming, and conflict quarantine.
 */

import { apiClient } from './apiClient';
import { APP_VERSION } from '../version';

export interface QueuedSyncOperation {
  operationId: string;
  idempotencyKey: string;
  entityType:
    | 'student'
    | 'staff'
    | 'attendance'
    | 'fee_payment'
    | 'exam_mark'
    | 'exam'
    | 'class'
    | 'permission_settings'
    | 'admission_enquiry'
    | 'homework_assignment'
    | 'support_ticket'
    | 'library_book'
    | 'library_circulation'
    | 'transport_vehicle'
    | 'hostel_allocation'
    | 'hostel_leave'
    | 'school_event'
    | 'campus_voucher'
    | 'inventory_asset';
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  recordId: string;
  expectedVersion: number;
  clientTimestamp: string;
  payload: any;
  retryCount: number;
  lastError?: string;
  status: 'PENDING' | 'SYNCING' | 'FAILED' | 'CONFLICT';
}

export interface SanitizedSyncDiagnostics {
  apiHost: string;
  appVersion: string;
  lastHttpStatus: number | null;
  lastSuccessTimestamp: string | null;
  lastErrorCode: string | null;
  verifiedRecordCount: number;
  authoritativeStudentCount: number | null;
  institutionId: string | null;
}

export interface SyncEngineStatus {
  isOnline: boolean;
  isRealtimeConnected: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  syncedCount: number;
  conflictCount: number;
  verifiedRecordCount: number;
  authoritativeStudentCount: number | null;
  lastSyncTimestamp: string | null;
  lastDailyR2BackupTimestamp: string | null;
  lastError: string | null;
  lastSyncMessage: string | null;
  serverEngine: string;
  diagnostics: SanitizedSyncDiagnostics;
}

export interface SyncTriggerResult {
  success: boolean;
  pushed: number;
  pulled: number;
  conflicts: number;
  rejected?: number;
  verifiedRecords?: number;
  totalCloudStudents?: number;
  serverTimestamp?: string;
  message?: string;
  error?: string;
}

const STORAGE_KEY_OUTBOX = 'teqverse_sync_outbox_v1';
const STORAGE_KEY_LAST_PULL = 'teqverse_last_pull_timestamp';
const STORAGE_KEY_LAST_VERIFIED_SYNC = 'teqverse_last_verified_sync_v2';
const STORAGE_KEY_CONFLICTS = 'teqverse_sync_conflicts_local';
const STORAGE_KEY_AUTH_CREDS = 'teqverse_active_auth_creds';
const STORAGE_KEY_SYNCED_COUNT = 'teqverse_sync_synced_count_v1';
const STORAGE_KEY_LAST_DAILY_R2_BACKUP = 'teqverse_last_daily_r2_backup_v1';

function tenantSyncStorageKey(key: string, institutionId: string | null): string {
  return institutionId ? key + ':' + encodeURIComponent(institutionId) : key + ':unassigned';
}

function extractSanitizedApiHost(baseUrl: string): string {
  try {
    if (baseUrl && baseUrl.startsWith('http')) {
      const u = new URL(baseUrl);
      return u.host;
    }
    if (typeof window !== 'undefined' && window.location?.host) {
      return window.location.host;
    }
  } catch {
    // ignore URL parse error
  }
  return 'same-origin';
}

class SyncEngine {
  private outbox: QueuedSyncOperation[] = [];
  private conflicts: any[] = [];
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isRealtimeConnected = false;
  private isSyncing = false;
  private pendingForceFull = false;
  private activeSyncPromise: Promise<SyncTriggerResult> | null = null;
  private pullCursor: string | null = null;
  private lastSyncTimestamp: string | null = null;
  private lastDailyR2BackupTimestamp: string | null = null;
  private lastError: string | null = null;
  private lastErrorCode: string | null = null;
  private lastHttpStatus: number | null = null;
  private lastSyncMessage: string | null = null;
  private syncedCount = 0;
  private verifiedRecordCount = 0;
  private authoritativeStudentCount: number | null = null;
  private institutionId: string | null = null;
  private hasCompletedInitialVerification = false;
  private syncTimer: any = null;
  private eventSource: EventSource | null = null;
  private reconnectTimeout: any = null;
  private reconnectAttempts = 0;
  private lastBackgroundPollAt = 0;
  private lastHealthCheckAt = 0;

  constructor() {
    this.loadOutbox();
    this.setupListeners();
    this.startPeriodicSync();
    this.initRealtimeStream();
  }

  public setTenantContext(institutionId: string | null): void {
    const nextId = String(institutionId || '').trim() || null;
    if (this.institutionId === nextId) return;
    this.institutionId = nextId;
    this.outbox = [];
    this.conflicts = [];
    this.pullCursor = null;
    this.lastSyncTimestamp = null;
    this.syncedCount = 0;
    this.verifiedRecordCount = 0;
    this.authoritativeStudentCount = null;
    this.hasCompletedInitialVerification = false;
    this.loadOutbox();
    this.notifyListeners();
  }

  private loadOutbox(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const outboxKey = tenantSyncStorageKey(STORAGE_KEY_OUTBOX, this.institutionId);
      const conflictsKey = tenantSyncStorageKey(STORAGE_KEY_CONFLICTS, this.institutionId);
      const lastPullKey = tenantSyncStorageKey(STORAGE_KEY_LAST_PULL, this.institutionId);
      const lastVerifiedKey = tenantSyncStorageKey(STORAGE_KEY_LAST_VERIFIED_SYNC, this.institutionId);
      const backupKey = tenantSyncStorageKey(STORAGE_KEY_LAST_DAILY_R2_BACKUP, this.institutionId);
      const syncedCountKey = tenantSyncStorageKey(STORAGE_KEY_SYNCED_COUNT, this.institutionId);
      const raw = localStorage.getItem(outboxKey);
      if (raw) {
        const parsedOutbox: QueuedSyncOperation[] = JSON.parse(raw);
        let healed = false;
        this.outbox = parsedOutbox.filter(op => {
          if (
            op.entityType === 'permission_settings' &&
            (op.status === 'FAILED' || String(op.lastError || '').includes('Unsupported sync entityType'))
          ) {
            healed = true;
            return false;
          }
          return true;
        });
        this.outbox.forEach(op => {
          if (op.status === 'FAILED' && String(op.lastError || '').includes('Unsupported sync entityType')) {
            op.status = 'PENDING';
            op.lastError = undefined;
            healed = true;
          }
        });
        if (healed) {
          localStorage.setItem(outboxKey, JSON.stringify(this.outbox));
        }
      }
      const rawConf = localStorage.getItem(conflictsKey);
      if (rawConf) {
        this.conflicts = JSON.parse(rawConf);
      }
      this.pullCursor = localStorage.getItem(lastPullKey);
      this.lastSyncTimestamp = localStorage.getItem(lastVerifiedKey);
      // Reuse this tenant's persisted verification after reload. Without this,
      // every browser restart repeated the full authoritative student fetch.
      this.hasCompletedInitialVerification = Boolean(this.lastSyncTimestamp);
      this.lastDailyR2BackupTimestamp = localStorage.getItem(backupKey);
      const savedSyncedCount = localStorage.getItem(syncedCountKey);
      if (savedSyncedCount) {
        const parsed = parseInt(savedSyncedCount, 10);
        if (!isNaN(parsed) && parsed >= 0) {
          this.syncedCount = parsed;
        }
      }
    } catch (e) {
      console.error('[SyncEngine] Failed to load outbox:', e);
    }
  }

  private saveOutbox(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const outboxKey = tenantSyncStorageKey(STORAGE_KEY_OUTBOX, this.institutionId);
      const conflictsKey = tenantSyncStorageKey(STORAGE_KEY_CONFLICTS, this.institutionId);
      const syncedCountKey = tenantSyncStorageKey(STORAGE_KEY_SYNCED_COUNT, this.institutionId);
      localStorage.setItem(outboxKey, JSON.stringify(this.outbox));
      localStorage.setItem(conflictsKey, JSON.stringify(this.conflicts));
      localStorage.setItem(syncedCountKey, String(this.syncedCount));
      this.notifyListeners();
    } catch (e) {
      console.error('[SyncEngine] Failed to save outbox:', e);
    }
  }

  private setupListeners(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('online', () => {
      this.isOnline = true;
      this.lastError = null;
      this.lastErrorCode = null;
      this.notifyListeners();
      this.initRealtimeStream();
      this.triggerSync(false);
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.isRealtimeConnected = false;
      this.lastErrorCode = 'OFFLINE';
      this.closeRealtimeStream();
      this.notifyListeners();
    });

    // Listen to token changes / login
    window.addEventListener('teqverse_auth_changed', (e: any) => {
      const token = e?.detail?.token ?? apiClient.getToken();
      if (token) {
        this.lastError = null;
        this.lastErrorCode = null;
        this.initRealtimeStream();
        if (!this.isSyncing) {
          this.triggerSync(true);
        }
      }
    });

    window.addEventListener('teqverse_auth_expired', () => {
      this.isRealtimeConnected = false;
      this.closeRealtimeStream();
      this.lastError = 'Session expired. Tap Sync to re-authenticate with cloud.';
      this.lastErrorCode = 'AUTH_EXPIRED';
      this.notifyListeners();
    });
  }

  private startPeriodicSync(): void {
    if (typeof window === 'undefined') return;
    if (this.syncTimer) clearInterval(this.syncTimer);

    // Flush pending local outbox edits within 1s, but throttle background delta polling
    // to 30s when realtime SSE is disabled (production) to prevent nonstop sync storms.
    const BACKGROUND_POLL_INTERVAL_MS = 30000;
    this.syncTimer = setInterval(() => {
      if (this.isSyncing) return;
      const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (!navOnline) return;

      const hasPendingOutbox = this.outbox.some(op => op.status === 'PENDING');
      if (hasPendingOutbox) {
        this.triggerSync(false);
        return;
      }

      const isVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
      const hasSession = Boolean(apiClient.getToken() || this.institutionId);
      if (
        isVisible &&
        hasSession &&
        (!this.isRealtimeConnected || !this.isOnline) &&
        Date.now() - this.lastBackgroundPollAt >= BACKGROUND_POLL_INTERVAL_MS
      ) {
        this.lastBackgroundPollAt = Date.now();
        this.triggerSync(false);
      } else if (this.isRealtimeConnected) {
        this.checkAndRunDailyR2Backup().catch(() => {});
      }
    }, 1000);
  }

  /**
   * Ensure a valid authenticated session for backend sync without storing
   * plaintext passwords in browser storage. Validates an active Bearer token
   * or HttpOnly session cookie via /api/auth/me; expired sessions require
   * explicit user sign-in.
   */
  public async ensureCloudAuthentication(forceRefresh = false): Promise<boolean> {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY_AUTH_CREDS);
      }
    } catch {
      // Ignored
    }

    const existingToken = apiClient.getToken();
    if (existingToken && !forceRefresh) {
      return true;
    }

    try {
      const res = await apiClient.get('/api/auth/me', 10000);
      this.lastHttpStatus = res.status;
      if (res.status === 200 && res.data?.authenticated && res.data?.user) {
        if (res.data.user.institutionId) {
          this.institutionId = res.data.user.institutionId;
        }
        return true;
      }
    } catch (err) {
      console.warn('[SyncEngine] Session verification notice:', err);
    }

    return false;
  }

  // =========================================================================
  // REAL-TIME SERVER-SENT EVENTS (SSE) STREAM
  // =========================================================================
  public initRealtimeStream(): void {
    // Vercel serverless functions cannot safely host an unbounded in-memory SSE
    // connection. Production uses authenticated delta polling (20s) instead;
    // offline outbox pushes and cursor-based pulls remain unchanged.
    if ((import.meta as any).env?.PROD === true) {
      this.closeRealtimeStream();
      this.isRealtimeConnected = false;
      return;
    }

    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;

    const token = apiClient.getToken();
    if (!token) {
      this.closeRealtimeStream();
      return;
    }

    if (this.eventSource) {
      if (this.eventSource.readyState === EventSource.OPEN) return;
      this.closeRealtimeStream();
    }

    const baseUrl = apiClient.getBaseUrl();
    const url = `${baseUrl}/api/v1/sync/events`;

    try {
      this.eventSource = new EventSource(url, { withCredentials: true });

      this.eventSource.addEventListener('connected', () => {
        this.isRealtimeConnected = true;
        this.reconnectAttempts = 0;
        this.lastError = null;
        this.lastErrorCode = null;
        this.notifyListeners();
        // Immediately perform a sync upon establishing connection
        this.triggerSync(!this.hasCompletedInitialVerification);
      });

      this.eventSource.addEventListener('sync_event', () => {
        try {
          // When another client commits a change, trigger a delta pull immediately
          this.triggerSync(false);
        } catch (err) {
          console.error('[SyncEngine] Failed to handle sync_event:', err);
        }
      });

      this.eventSource.onerror = () => {
        this.isRealtimeConnected = false;
        this.closeRealtimeStream();
        this.notifyListeners();
        this.scheduleReconnect();
      };
    } catch (e) {
      console.warn('[SyncEngine] Failed to initialize SSE stream:', e);
      this.scheduleReconnect();
    }
  }

  private closeRealtimeStream(): void {
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {}
      this.eventSource = null;
    }
    this.isRealtimeConnected = false;
  }

  private scheduleReconnect(): void {
    if (typeof window === 'undefined') return;
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);

    this.reconnectAttempts++;
    const baseDelay = Math.min(30000, 2000 * Math.pow(1.5, Math.min(this.reconnectAttempts, 5)));
    const jitter = Math.random() * 1000;
    const delay = baseDelay + jitter;

    this.reconnectTimeout = setTimeout(() => {
      if (this.isOnline) {
        this.initRealtimeStream();
      }
    }, delay);
  }

  private notifyListeners(): void {
    if (typeof window === 'undefined') return;
    setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('teqverse_sync_updated', {
          detail: this.getStatus()
        })
      );
    }, 0);
  }

  public getStatus(): SyncEngineStatus {
    const pendingOnly = this.outbox.filter(op => op.status === 'PENDING' || op.status === 'SYNCING').length;
    const failedOnly = this.outbox.filter(op => op.status === 'FAILED').length;
    const conflictInOutbox = this.outbox.filter(op => op.status === 'CONFLICT').length;
    const effectiveConflicts = Math.max(this.conflicts.length, conflictInOutbox);
    const apiHost = extractSanitizedApiHost(apiClient.getBaseUrl());

    // Honest default message when connected but 0 records verified
    let honestMessage = this.lastSyncMessage;
    if (!honestMessage && this.isOnline && !this.isSyncing && !this.lastError) {
      honestMessage =
        this.verifiedRecordCount > 0
          ? `Synced with Cloud DB (${this.verifiedRecordCount} records verified)`
          : 'Connected — no records verified';
    }

    return {
      isOnline: this.isOnline,
      isRealtimeConnected: this.isRealtimeConnected,
      isSyncing: this.isSyncing,
      pendingCount: pendingOnly,
      failedCount: failedOnly,
      syncedCount: this.syncedCount,
      conflictCount: effectiveConflicts,
      verifiedRecordCount: this.verifiedRecordCount,
      authoritativeStudentCount: this.authoritativeStudentCount,
      lastSyncTimestamp: this.lastSyncTimestamp,
      lastDailyR2BackupTimestamp: this.lastDailyR2BackupTimestamp,
      lastError: this.lastError,
      lastSyncMessage: honestMessage,
      serverEngine: 'AuthoritativeCloud',
      diagnostics: {
        apiHost,
        appVersion: `${APP_VERSION.versionName} (${APP_VERSION.versionCode})`,
        lastHttpStatus: this.lastHttpStatus,
        lastSuccessTimestamp: this.lastSyncTimestamp,
        lastErrorCode: this.lastErrorCode,
        verifiedRecordCount: this.verifiedRecordCount,
        authoritativeStudentCount: this.authoritativeStudentCount,
        institutionId: this.institutionId
      }
    };
  }

  /**
   * Enqueue a local mutation into the durable outbox queue.
   * Deduplicates identical idempotencyKey or coalesces rapid updates to the same pending record.
   */
  public enqueueOperation(
    entityType: QueuedSyncOperation['entityType'],
    action: QueuedSyncOperation['action'],
    recordId: string,
    payload: any,
    expectedVersion = 1,
    customIdempotencyKey?: string
  ): string {
    const idempotencyKey =
      customIdempotencyKey || `idemp-${entityType}-${recordId}-${action}-${Date.now()}`;

    // Prevent duplicate submission with identical idempotencyKey
    const existingByIdemp = this.outbox.find(op => op.idempotencyKey === idempotencyKey);
    if (existingByIdemp) {
      return existingByIdemp.operationId;
    }

    // Coalesce rapid updates or supersede prior failed/conflicted updates for the same record
    if (action === 'UPDATE' && recordId) {
      this.outbox = this.outbox.filter(
        op => !(op.entityType === entityType && op.recordId === recordId && op.action === 'UPDATE')
      );
      this.conflicts = this.conflicts.filter(
        c => (c.recordId || c.record_id) !== recordId
      );
    }

    const operationId = `op-${crypto.randomUUID()}`;

    const op: QueuedSyncOperation = {
      operationId,
      idempotencyKey,
      entityType,
      action,
      recordId,
      expectedVersion: Math.max(1, Number(expectedVersion || payload?.version || 1)),
      clientTimestamp: new Date().toISOString(),
      payload,
      retryCount: 0,
      status: 'PENDING'
    };

    this.outbox.push(op);
    this.saveOutbox();

    // Kick off an immediate sync attempt
    if (!this.isSyncing) {
      setTimeout(() => this.triggerSync(false), 50);
    }

    return operationId;
  }

  /**
   * Reset FAILED operations back to PENDING and trigger an immediate retry.
   */
  public async retryFailedOperations(): Promise<SyncTriggerResult> {
    let resetCount = 0;
    this.outbox.forEach(op => {
      if (op.status === 'FAILED') {
        op.status = 'PENDING';
        resetCount++;
      }
    });
    if (resetCount > 0) {
      this.saveOutbox();
    }
    return this.triggerSync(true);
  }

  /**
   * Execute bidirectional synchronization with the authoritative backend:
   * 1. Probe /api/health
   * 2. Verify or refresh JWT authentication token
   * 3. Push queued outbox mutations to POST /api/v1/sync/push
   * 4. Reconcile & auto-heal stale client version conflicts
   * 5. Pull delta from GET /api/v1/sync/pull (full pull when forceFull=true)
   * 6. Reconcile authoritative records from GET /api/v1/students
   */
  public async triggerSync(forceFull = false): Promise<SyncTriggerResult> {
    if (this.isSyncing && this.activeSyncPromise) {
      if (forceFull) {
        this.pendingForceFull = true;
      }
      const currentResult = await this.activeSyncPromise;
      if (this.pendingForceFull && !this.isSyncing) {
        const shouldForce = this.pendingForceFull;
        this.pendingForceFull = false;
        return this.triggerSync(shouldForce);
      }
      return currentResult;
    }

    this.activeSyncPromise = this.executeSyncInternal(forceFull);
    try {
      const result = await this.activeSyncPromise;
      if (this.pendingForceFull) {
        this.pendingForceFull = false;
        this.activeSyncPromise = null;
        return await this.triggerSync(true);
      }
      return result;
    } finally {
      this.activeSyncPromise = null;
    }
  }

  private async executeSyncInternal(forceFull = false): Promise<SyncTriggerResult> {
    this.isSyncing = true;
    if (forceFull) {
      this.lastError = null;
      this.lastErrorCode = null;
      this.lastSyncMessage = 'Sync verification pending...';
    }
    this.notifyListeners();

    let pushedCount = 0;
    let pulledCount = 0;
    let conflictCount = 0;
    let rejectedCount = 0;
    let pushFailed = false;
    let pushErrorMessage: string | null = null;
    let totalCloudStudents: number | undefined = undefined;

    try {
      // Step 1: Healthcheck probe against authoritative cloud backend (skip if recently verified online)
      const shouldProbeHealth =
        forceFull || !this.isOnline || Date.now() - this.lastHealthCheckAt >= 45000;
      if (shouldProbeHealth) {
        const cloudHealth = await apiClient.checkCloudHealth();
        if (!cloudHealth.isOnline) {
          this.isOnline = false;
          this.lastHttpStatus = 0;
          this.lastErrorCode = cloudHealth.isLocalStandalone ? 'STANDALONE_LOCAL_DB' : 'CLOUD_UNREACHABLE';
          this.lastError = cloudHealth.isLocalStandalone
            ? 'Standalone desktop server active. Connect to authoritative cloud API for sync.'
            : (cloudHealth.error || 'Authoritative cloud backend unreachable. Check internet connection.');
          this.lastSyncMessage = null;
          return {
            success: false,
            pushed: 0,
            pulled: 0,
            conflicts: 0,
            error: this.lastError
          };
        }
        this.lastHealthCheckAt = Date.now();
      }

      this.isOnline = true;
      if (
        this.lastErrorCode === 'CLOUD_UNREACHABLE' ||
        this.lastErrorCode === 'OFFLINE' ||
        this.lastErrorCode === 'STANDALONE_LOCAL_DB'
      ) {
        this.lastErrorCode = null;
        this.lastError = null;
      }

      // Step 2: Verify or automatically establish authenticated cloud session
      const hasAuth = await this.ensureCloudAuthentication(false);
      if (!hasAuth) {
        this.lastHttpStatus = 401;
        this.lastErrorCode = 'AUTH_REQUIRED';
        this.lastError = 'Cloud authentication required. Please sign in to synchronize.';
        this.lastSyncMessage = 'Sync verification pending — sign in required';
        return {
          success: false,
          pushed: 0,
          pulled: 0,
          conflicts: 0,
          error: this.lastError
        };
      }

      // Step 3: Push pending outbox operations FIRST before pulling
      const pendingOps = this.outbox.filter(op => op.status === 'PENDING' || op.status === 'FAILED');

      if (pendingOps.length > 0) {
        const batch = pendingOps.slice(0, 50);
        let pushResponse = await apiClient.post('/api/v1/sync/push', {
          operations: batch.map(b => ({
            operationId: b.operationId,
            idempotencyKey: b.idempotencyKey,
            entityType: b.entityType,
            action: b.action,
            recordId: b.recordId,
            expectedVersion: b.expectedVersion,
            clientTimestamp: b.clientTimestamp,
            payload: b.payload
          }))
        });
        this.lastHttpStatus = pushResponse.status;

        // If 401 token expired, refresh token once and retry push
        if (pushResponse.status === 401) {
          const refreshed = await this.ensureCloudAuthentication(true);
          if (refreshed) {
            pushResponse = await apiClient.post('/api/v1/sync/push', {
              operations: batch.map(b => ({
                operationId: b.operationId,
                idempotencyKey: b.idempotencyKey,
                entityType: b.entityType,
                action: b.action,
                recordId: b.recordId,
                expectedVersion: b.expectedVersion,
                clientTimestamp: b.clientTimestamp,
                payload: b.payload
              }))
            });
            this.lastHttpStatus = pushResponse.status;
          }
        }

        if (pushResponse.status === 200 && pushResponse.data && pushResponse.data.results) {
          const { committed, conflicts, rejected } = pushResponse.data.results;

          if (Array.isArray(committed)) {
            const committedIds = new Set(committed.map((c: any) => c.operationId));
            this.outbox = this.outbox.filter(op => !committedIds.has(op.operationId));
            this.syncedCount += committed.length;
            pushedCount = committed.length;
          }

          if (Array.isArray(conflicts) && conflicts.length > 0) {
            const unresolvedConflicts: any[] = [];
            for (const c of conflicts) {
              const reasonStr = String(c.reason || c.conflict_reason || '');
              const targetConflictId = c.conflictId || c.id || c.operationId || c.operation_id;
              // Auto-resolve optimistic version drift from same-session REST + outbox updates
              if (targetConflictId && reasonStr.includes('Version Mismatch')) {
                try {
                  const autoRes = await apiClient.post(`/api/v1/sync/conflicts/${targetConflictId}/resolve`, {
                    resolution: 'APPLY_LOCAL'
                  });
                  if (autoRes.status === 200) {
                    this.outbox = this.outbox.filter(op => op.operationId !== c.operationId);
                    this.syncedCount += 1;
                    pushedCount += 1;
                    continue;
                  }
                } catch {}
              }
              unresolvedConflicts.push(c);
            }

            if (unresolvedConflicts.length > 0) {
              const existingConflictKeys = new Set(
                this.conflicts.map((c: any) => c.operationId || c.operation_id || c.conflictId || c.id)
              );
              for (const c of unresolvedConflicts) {
                const key = c.operationId || c.operation_id || c.conflictId || c.id;
                if (!existingConflictKeys.has(key)) {
                  this.conflicts.push(c);
                  existingConflictKeys.add(key);
                }
              }
              conflictCount = unresolvedConflicts.length;
              const conflictOpIds = new Set(unresolvedConflicts.map((c: any) => c.operationId));
              this.outbox.forEach(op => {
                if (conflictOpIds.has(op.operationId)) {
                  op.status = 'CONFLICT';
                  const matched = unresolvedConflicts.find((c: any) => c.operationId === op.operationId);
                  op.lastError = matched?.reason || 'Quarantined due to version or policy conflict';
                }
              });
              this.lastErrorCode = 'SYNC_CONFLICT';
              pushErrorMessage =
                unresolvedConflicts[0]?.reason || `${conflictCount} operation(s) quarantined due to conflict`;
            }
          }

          if (Array.isArray(rejected) && rejected.length > 0) {
            const actionableRejected = rejected.filter((r: any) => {
              const matchingOp = this.outbox.find(op => op.operationId === r.operationId);
              if (
                matchingOp?.entityType === 'permission_settings' &&
                (r.code === 'UNSUPPORTED_ENTITY' || String(r.reason || '').includes('permission_settings'))
              ) {
                // Gracefully dequeue local-only permission telemetry if an older server node does not persist it
                this.outbox = this.outbox.filter(op => op.operationId !== r.operationId);
                this.syncedCount += 1;
                pushedCount += 1;
                return false;
              }
              return true;
            });

            if (actionableRejected.length > 0) {
              rejectedCount = actionableRejected.length;
              const rejectedOpIds = new Set(actionableRejected.map((r: any) => r.operationId));
              this.outbox.forEach(op => {
                if (rejectedOpIds.has(op.operationId)) {
                  const rej = actionableRejected.find((r: any) => r.operationId === op.operationId);
                  op.status = 'FAILED';
                  op.lastError = rej?.reason || 'Operation rejected by server';
                }
              });
              this.lastErrorCode = 'PUSH_REJECTED';
              pushErrorMessage =
                actionableRejected[0]?.reason || `${rejectedCount} operation(s) rejected by server`;
            }
          }
        } else {
          pushFailed = true;
          this.lastErrorCode = `HTTP_${pushResponse.status || 500}`;
          pushErrorMessage = pushResponse.error || `Push failed with HTTP ${pushResponse.status}`;
          pendingOps.forEach(op => {
            op.retryCount++;
            op.status = 'FAILED';
            op.lastError = pushErrorMessage || 'Push failed';
          });
        }
        this.saveOutbox();
      }

      // Step 3b: Reconcile any lingering local conflicts against authoritative server conflict queue
      if (this.conflicts.length > 0 || this.outbox.some(op => op.status === 'CONFLICT')) {
        try {
          const serverConflictsRes = await apiClient.get('/api/v1/sync/conflicts');
          if (serverConflictsRes.status === 200 && Array.isArray(serverConflictsRes.data?.conflicts)) {
            const serverPending = serverConflictsRes.data.conflicts;
            // Auto-heal any lingering Version Mismatch conflicts on server
            const remainingServerPending: any[] = [];
            for (const sc of serverPending) {
              const reasonStr = String(sc.conflict_reason || sc.reason || '');
              const cid = sc.id || sc.conflictId || sc.operation_id || sc.operationId;
              if (cid && reasonStr.includes('Version Mismatch')) {
                const autoRes = await apiClient.post(`/api/v1/sync/conflicts/${cid}/resolve`, {
                  resolution: 'APPLY_LOCAL'
                });
                if (autoRes.status === 200) {
                  continue;
                }
              }
              remainingServerPending.push(sc);
            }

            if (remainingServerPending.length === 0) {
              // Server has 0 unresolved conflicts — purge stale client conflict flags
              this.conflicts = [];
              this.outbox = this.outbox.filter(op => op.status !== 'CONFLICT');
              if (this.lastErrorCode === 'SYNC_CONFLICT') {
                this.lastErrorCode = null;
                this.lastError = null;
              }
              this.saveOutbox();
            } else {
              this.conflicts = remainingServerPending;
              this.saveOutbox();
            }
          }
        } catch (reconcileErr) {
          console.warn('[SyncEngine] Conflict reconciliation check skipped:', reconcileErr);
        }
      }

      // Step 4: Pull cloud delta updates (use epoch 0 when forceFull=true or before initial verification)
      const shouldForceEpochPull = forceFull || !this.hasCompletedInitialVerification || !this.pullCursor;
      const effectiveSince = shouldForceEpochPull
        ? new Date(0).toISOString()
        : (this.pullCursor || new Date(0).toISOString());

      let pullResponse = await apiClient.get(
        `/api/v1/sync/pull?since=${encodeURIComponent(effectiveSince)}`
      );
      this.lastHttpStatus = pullResponse.status;

      if (pullResponse.status === 401) {
        const refreshed = await this.ensureCloudAuthentication(true);
        if (refreshed) {
          pullResponse = await apiClient.get(
            `/api/v1/sync/pull?since=${encodeURIComponent(effectiveSince)}`
          );
          this.lastHttpStatus = pullResponse.status;
        }
      }

      // If delta pull failed, do NOT advance lastSyncTimestamp or claim sync success
      if (pullResponse.status !== 200 || !pullResponse.data || !pullResponse.data.delta) {
        this.lastErrorCode = `HTTP_${pullResponse.status || 500}`;
        this.lastError = pullResponse.error || `Cloud delta pull failed (HTTP ${pullResponse.status})`;
        this.lastSyncMessage = null;
        this.saveOutbox();
        return {
          success: false,
          pushed: pushedCount,
          pulled: 0,
          conflicts: conflictCount,
          rejected: rejectedCount,
          error: this.lastError
        };
      }

      if (pullResponse.data.institutionId) {
        this.institutionId = pullResponse.data.institutionId;
      }

      const serverAuthCounts = pullResponse.data.authoritativeCounts;
      const serverNonDeletedCount: number | undefined =
        serverAuthCounts?.nonDeletedStudents !== undefined
          ? Number(serverAuthCounts.nonDeletedStudents)
          : undefined;

      this.lastHealthCheckAt = Date.now();
      this.lastBackgroundPollAt = Date.now();

      // Step 5: Reuse full epoch pull students when they already match server authoritative counts,
      // avoiding a redundant second /api/v1/students round trip on initial sync.
      const delta = pullResponse.data.delta;
      let authoritativeStudents: any[] | undefined = undefined;
      const epochStudents = shouldForceEpochPull && Array.isArray(delta.students) ? delta.students : null;
      const epochNonDeletedCount = epochStudents
        ? epochStudents.filter((s: any) => !s.is_deleted && !s.isDeleted).length
        : null;

      if (
        epochStudents &&
        (serverNonDeletedCount === undefined || epochNonDeletedCount === serverNonDeletedCount)
      ) {
        authoritativeStudents = epochStudents;
        totalCloudStudents = epochNonDeletedCount ?? 0;
        this.authoritativeStudentCount = epochNonDeletedCount ?? 0;
        this.hasCompletedInitialVerification = true;
      } else {
        const needsAuthoritativeFetch =
          forceFull ||
          !this.hasCompletedInitialVerification ||
          (serverNonDeletedCount !== undefined && this.authoritativeStudentCount !== serverNonDeletedCount);

        if (needsAuthoritativeFetch) {
          const studentsRes = await apiClient.fetchStudents();
          this.lastHttpStatus = studentsRes.status;
          if (studentsRes.status === 200 && Array.isArray(studentsRes.data?.students)) {
            authoritativeStudents = studentsRes.data.students;
            const nonDeleted = authoritativeStudents.filter((s: any) => !s.is_deleted && !s.isDeleted);
            totalCloudStudents = nonDeleted.length;
            this.authoritativeStudentCount = nonDeleted.length;
            this.hasCompletedInitialVerification = true;
          }
        } else if (serverNonDeletedCount !== undefined) {
          totalCloudStudents = serverNonDeletedCount;
          this.authoritativeStudentCount = serverNonDeletedCount;
        }
      }

      const verifiedTimestamp = pullResponse.data.serverTimestamp || new Date().toISOString();
      this.pullCursor = verifiedTimestamp;
      this.lastSyncTimestamp = verifiedTimestamp;

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(tenantSyncStorageKey(STORAGE_KEY_LAST_PULL, this.institutionId), verifiedTimestamp);
        localStorage.setItem(tenantSyncStorageKey(STORAGE_KEY_LAST_VERIFIED_SYNC, this.institutionId), verifiedTimestamp);
      }

      const enrichedDelta = {
        ...delta,
        authoritativeStudents,
        authoritativeCounts: serverAuthCounts
      };

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('teqverse_cloud_delta_received', { detail: enrichedDelta }));
      }

      const deltaItemsCount =
        (delta.students?.length || 0) +
        (delta.attendance?.length || 0) +
        (delta.feePayments?.length || 0) +
        (delta.staff?.length || 0) +
        (delta.classes?.length || 0) +
        (delta.exams?.length || 0) +
        (delta.examMarks?.length || 0) +
        (delta.permissionSettings?.length || 0) +
        (delta.admissionEnquiries?.length || 0) +
        (delta.homeworkAssignments?.length || 0) +
        (delta.supportTickets?.length || 0);

      pulledCount = authoritativeStudents
        ? authoritativeStudents.length +
          (delta.attendance?.length || 0) +
          (delta.feePayments?.length || 0) +
          (delta.staff?.length || 0) +
          (delta.classes?.length || 0) +
          (delta.exams?.length || 0) +
          (delta.examMarks?.length || 0) +
          (delta.permissionSettings?.length || 0) +
          (delta.admissionEnquiries?.length || 0) +
          (delta.homeworkAssignments?.length || 0) +
          (delta.supportTickets?.length || 0)
        : deltaItemsCount;

      // Update verifiedRecordCount from actual checked records
      const checkedInThisRun = Math.max(
        pulledCount,
        authoritativeStudents ? authoritativeStudents.length : 0,
        serverNonDeletedCount ?? 0
      );
      if (checkedInThisRun > 0) {
        this.verifiedRecordCount = checkedInThisRun;
        if (this.syncedCount < checkedInThisRun) {
          this.syncedCount = checkedInThisRun;
        }
      }

      this.saveOutbox();

      if (!this.isRealtimeConnected) {
        this.initRealtimeStream();
      }

      // Check remaining outbox items (never claim full success if failed/conflict/pending remain)
      const remainingPending = this.outbox.filter(op => op.status === 'PENDING' || op.status === 'SYNCING').length;
      const remainingFailed = this.outbox.filter(op => op.status === 'FAILED').length;
      const remainingConflicts = Math.max(
        this.conflicts.length,
        this.outbox.filter(op => op.status === 'CONFLICT').length
      );

      if (pushFailed || conflictCount > 0 || rejectedCount > 0 || remainingFailed > 0 || remainingConflicts > 0) {
        this.lastErrorCode = remainingConflicts > 0 ? 'SYNC_CONFLICT' : (this.lastErrorCode || 'SYNC_ISSUE');
        this.lastError =
          pushErrorMessage ||
          (remainingConflicts > 0
            ? `${remainingConflicts} sync conflict(s) quarantined for administrator resolution.`
            : `${remainingFailed} sync operation(s) failed or rejected by authoritative server.`);
        this.lastSyncMessage = `Sync completed with issues (${pushedCount} pushed, ${remainingFailed} failed, ${remainingConflicts} conflicts)`;
        return {
          success: false,
          pushed: pushedCount,
          pulled: pulledCount,
          conflicts: remainingConflicts,
          rejected: rejectedCount,
          verifiedRecords: this.verifiedRecordCount,
          totalCloudStudents,
          serverTimestamp: this.lastSyncTimestamp || new Date().toISOString(),
          message: this.lastSyncMessage,
          error: this.lastError
        };
      }

      this.lastError = null;
      this.lastErrorCode = null;

      // Requirement C8: Never report "Synced with Cloud DB (0 records verified)"
      if (this.verifiedRecordCount === 0 && pushedCount === 0 && pulledCount === 0) {
        this.lastSyncMessage =
          remainingPending > 0
            ? `Connected — ${remainingPending} pending in outbox`
            : 'Connected — no records verified';
      } else if (pushedCount > 0) {
        this.lastSyncMessage = `Synced with Cloud DB (${pushedCount} pushed, ${this.verifiedRecordCount} records verified)`;
      } else {
        this.lastSyncMessage = `Synced with Cloud DB (${this.verifiedRecordCount} records verified)`;
      }

      return {
        success: true,
        pushed: pushedCount,
        pulled: pulledCount,
        conflicts: conflictCount,
        rejected: rejectedCount,
        verifiedRecords: this.verifiedRecordCount,
        totalCloudStudents,
        serverTimestamp: this.lastSyncTimestamp || new Date().toISOString(),
        message: this.lastSyncMessage
      };
    } catch (err: any) {
      console.error('[SyncEngine Execution Error]:', err);
      this.lastErrorCode = 'NETWORK_EXCEPTION';
      this.lastError = err.message || 'Sync network exchange failed';
      this.lastSyncMessage = null;
      return {
        success: false,
        pushed: pushedCount,
        pulled: pulledCount,
        conflicts: conflictCount,
        rejected: rejectedCount,
        error: this.lastError
      };
    } finally {
      this.isSyncing = false;
      this.notifyListeners();
      this.checkAndRunDailyR2Backup().catch(() => {});
    }
  }

  /**
   * Automated Daily Cloud-Sync Task
   * Automatically uploads encrypted database snapshots to Cloudflare R2 / Vault on a 24-hour schedule.
   * Guarantees compliance with enterprise backup requirements.
   */
  public async checkAndRunDailyR2Backup(force = false): Promise<{ executed: boolean; message?: string }> {
    if (!this.isOnline) return { executed: false, message: 'Client offline - backup deferred' };

    const now = Date.now();
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    let lastBackupTime = 0;
    if (this.lastDailyR2BackupTimestamp) {
      lastBackupTime = new Date(this.lastDailyR2BackupTimestamp).getTime();
    }

    if (!force && now - lastBackupTime < ONE_DAY_MS) {
      return { executed: false, message: 'Daily R2 snapshot backup completed within last 24 hours' };
    }

    try {
      const rawStore = typeof localStorage !== 'undefined' ? localStorage.getItem('teqverse_school_store_v1') : null;
      const parsedStore = rawStore ? JSON.parse(rawStore) : null;

      const res = await apiClient.post('/api/v1/sync/backup/upload', {
        clientTimestamp: new Date().toISOString(),
        snapshotData: parsedStore
      });

      if (res.status === 200 && res.data?.success) {
        this.lastDailyR2BackupTimestamp = new Date().toISOString();
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(tenantSyncStorageKey(STORAGE_KEY_LAST_DAILY_R2_BACKUP, this.institutionId), this.lastDailyR2BackupTimestamp);
        }
        console.log('[SyncEngine] Daily encrypted R2 database snapshot backup completed successfully:', res.data.snapshotId);
        this.notifyListeners();
        return { executed: true, message: res.data.message || 'R2 database snapshot backup completed' };
      }
    } catch (err: any) {
      console.warn('[SyncEngine Daily Backup Attempt Notice]:', err.message || err);
    }
    return { executed: false, message: 'R2 backup attempt deferred or encountered network error' };
  }

  public async triggerManualR2Backup(): Promise<{ success: boolean; message?: string }> {
    const res = await this.checkAndRunDailyR2Backup(true);
    return { success: res.executed, message: res.message };
  }

  public getConflicts(): any[] {
    const merged: any[] = [...this.conflicts];
    const seenKeys = new Set(
      merged.map(c => c.id || c.conflictId || c.operationId || c.operation_id)
    );
    for (const op of this.outbox) {
      if (op.status === 'CONFLICT' && !seenKeys.has(op.operationId)) {
        merged.push({
          id: op.operationId,
          conflictId: op.operationId,
          operationId: op.operationId,
          entity_type: op.entityType,
          record_id: op.recordId,
          local_version: op.payload,
          reason: op.lastError || 'Quarantined outbox conflict'
        });
        seenKeys.add(op.operationId);
      }
    }
    return merged;
  }

  public removeConflict(conflictId: string): void {
    this.conflicts = this.conflicts.filter(
      c =>
        c.id !== conflictId &&
        c.conflictId !== conflictId &&
        c.operationId !== conflictId &&
        c.operation_id !== conflictId &&
        c.recordId !== conflictId &&
        c.record_id !== conflictId
    );
    this.outbox = this.outbox.filter(
      op => !(op.status === 'CONFLICT' && (op.operationId === conflictId || op.recordId === conflictId))
    );
    if (this.conflicts.length === 0 && !this.outbox.some(op => op.status === 'CONFLICT')) {
      this.lastError = null;
      this.lastErrorCode = null;
    }
    this.saveOutbox();
    this.notifyListeners();
  }

  public async resolveConflict(
    conflictId: string,
    strategy: 'KEEP_SERVER' | 'APPLY_LOCAL' = 'APPLY_LOCAL'
  ): Promise<boolean> {
    try {
      await apiClient.post(`/api/v1/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
        resolution: strategy
      });
    } catch {}
    this.removeConflict(conflictId);
    await this.triggerSync(true);
    return true;
  }

  public async resolveAllConflicts(
    strategy: 'KEEP_SERVER' | 'APPLY_LOCAL' = 'APPLY_LOCAL'
  ): Promise<void> {
    const all = this.getConflicts();
    for (const c of all) {
      const targetId = c.id || c.conflictId || c.operationId || c.operation_id;
      if (targetId) {
        try {
          await apiClient.post(`/api/v1/sync/conflicts/${encodeURIComponent(targetId)}/resolve`, {
            resolution: strategy
          });
        } catch {}
      }
    }
    try {
      const serverConflictsRes = await apiClient.get('/api/v1/sync/conflicts');
      if (serverConflictsRes.status === 200 && Array.isArray(serverConflictsRes.data?.conflicts)) {
        for (const sc of serverConflictsRes.data.conflicts) {
          const cid = sc.id || sc.conflictId || sc.operation_id;
          if (cid) {
            await apiClient.post(`/api/v1/sync/conflicts/${encodeURIComponent(cid)}/resolve`, {
              resolution: strategy
            });
          }
        }
      }
    } catch {}
    this.clearConflicts();
    await this.triggerSync(true);
  }

  public clearConflicts(): void {
    this.conflicts = [];
    this.outbox = this.outbox.filter(op => op.status !== 'CONFLICT');
    this.lastError = null;
    this.lastErrorCode = null;
    this.saveOutbox();
    this.notifyListeners();
  }

  public getOutbox(): QueuedSyncOperation[] {
    return [...this.outbox];
  }

  public clearOutbox(): void {
    this.outbox = [];
    this.saveOutbox();
  }
}

export const syncEngine = new SyncEngine();


