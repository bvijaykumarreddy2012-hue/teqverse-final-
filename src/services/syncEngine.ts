/**
 * TEQVERSE ERP — Safe Bidirectional Synchronization Engine
 * Operates offline-first on Windows Desktop, Browser PWA, and Android APK.
 * Guarantees idempotency, audit trail persistence, near-real-time SSE streaming, and conflict quarantine.
 */

import { apiClient } from './apiClient';

export interface QueuedSyncOperation {
  operationId: string;
  idempotencyKey: string;
  entityType: 'student' | 'staff' | 'attendance' | 'fee_payment' | 'exam_mark' | 'class';
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  recordId: string;
  expectedVersion: number;
  clientTimestamp: string;
  payload: any;
  retryCount: number;
  lastError?: string;
  status: 'PENDING' | 'SYNCING' | 'FAILED' | 'CONFLICT';
}

export interface SyncEngineStatus {
  isOnline: boolean;
  isRealtimeConnected: boolean;
  isSyncing: boolean;
  pendingCount: number;
  syncedCount: number;
  conflictCount: number;
  lastSyncTimestamp: string | null;
  lastError: string | null;
  serverEngine: string;
}

const STORAGE_KEY_OUTBOX = 'teqverse_sync_outbox_v1';
const STORAGE_KEY_LAST_PULL = 'teqverse_last_pull_timestamp';
const STORAGE_KEY_CONFLICTS = 'teqverse_sync_conflicts_local';

class SyncEngine {
  private outbox: QueuedSyncOperation[] = [];
  private conflicts: any[] = [];
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isRealtimeConnected = false;
  private isSyncing = false;
  private lastSyncTimestamp: string | null = null;
  private lastError: string | null = null;
  private syncedCount = 0;
  private syncTimer: any = null;
  private eventSource: EventSource | null = null;
  private reconnectTimeout: any = null;
  private reconnectAttempts = 0;

  constructor() {
    this.loadOutbox();
    this.setupListeners();
    this.startPeriodicSync();
    this.initRealtimeStream();
  }

  private loadOutbox(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(STORAGE_KEY_OUTBOX);
      if (raw) {
        this.outbox = JSON.parse(raw);
      }
      const rawConf = localStorage.getItem(STORAGE_KEY_CONFLICTS);
      if (rawConf) {
        this.conflicts = JSON.parse(rawConf);
      }
      this.lastSyncTimestamp = localStorage.getItem(STORAGE_KEY_LAST_PULL);
    } catch (e) {
      console.error('[SyncEngine] Failed to load outbox:', e);
    }
  }

  private saveOutbox(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify(this.outbox));
      localStorage.setItem(STORAGE_KEY_CONFLICTS, JSON.stringify(this.conflicts));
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
      this.notifyListeners();
      this.initRealtimeStream();
      this.triggerSync();
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.isRealtimeConnected = false;
      this.closeRealtimeStream();
      this.notifyListeners();
    });

    // Listen to token changes / login
    window.addEventListener('teqverse_auth_changed', () => {
      this.initRealtimeStream();
      this.triggerSync();
    });

    window.addEventListener('teqverse_auth_expired', () => {
      this.isRealtimeConnected = false;
      this.closeRealtimeStream();
      this.lastError = 'Session expired. Re-authentication required to sync.';
      this.notifyListeners();
    });
  }

  private startPeriodicSync(): void {
    if (typeof window === 'undefined') return;
    if (this.syncTimer) clearInterval(this.syncTimer);

    // Guaranteed fallback sync every 20 seconds
    this.syncTimer = setInterval(() => {
      if (this.isOnline && !this.isSyncing) {
        // Trigger sync if we have pending outbox items OR to periodically refresh cloud delta
        if (this.outbox.length > 0 || !this.isRealtimeConnected) {
          this.triggerSync();
        }
      }
    }, 20000);
  }

  // =========================================================================
  // REAL-TIME SERVER-SENT EVENTS (SSE) STREAM
  // =========================================================================
  public initRealtimeStream(): void {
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
    const url = `${baseUrl}/api/v1/sync/events?token=${encodeURIComponent(token)}`;

    try {
      this.eventSource = new EventSource(url);

      this.eventSource.addEventListener('connected', (e: MessageEvent) => {
        this.isRealtimeConnected = true;
        this.reconnectAttempts = 0;
        this.lastError = null;
        this.notifyListeners();
        // Immediately perform a delta sync upon establishing connection
        this.triggerSync();
      });

      this.eventSource.addEventListener('sync_event', (e: MessageEvent) => {
        try {
          const eventData = JSON.parse(e.data);
          // When another client commits a change, trigger a delta pull immediately
          this.triggerSync();
        } catch (err) {
          console.error('[SyncEngine] Failed to parse sync_event:', err);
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
    // Exponential backoff with jitter: 2s, 4s, 8s, up to 30s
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
    return {
      isOnline: this.isOnline,
      isRealtimeConnected: this.isRealtimeConnected,
      isSyncing: this.isSyncing,
      pendingCount: this.outbox.filter(op => op.status === 'PENDING' || op.status === 'FAILED').length,
      syncedCount: this.syncedCount,
      conflictCount: this.conflicts.length,
      lastSyncTimestamp: this.lastSyncTimestamp,
      lastError: this.lastError,
      serverEngine: 'AuthoritativeCloud'
    };
  }

  /**
   * Enqueue a local mutation into the durable outbox queue.
   */
  public enqueueOperation(
    entityType: QueuedSyncOperation['entityType'],
    action: QueuedSyncOperation['action'],
    recordId: string,
    payload: any,
    expectedVersion = 1
  ): string {
    const operationId = `op-${crypto.randomUUID()}`;
    const idempotencyKey = `idemp-${entityType}-${recordId}-${action}-${Date.now()}`;

    const op: QueuedSyncOperation = {
      operationId,
      idempotencyKey,
      entityType,
      action,
      recordId,
      expectedVersion,
      clientTimestamp: new Date().toISOString(),
      payload,
      retryCount: 0,
      status: 'PENDING'
    };

    this.outbox.push(op);
    this.saveOutbox();

    // If online, kick off an immediate sync
    if (this.isOnline && !this.isSyncing) {
      setTimeout(() => this.triggerSync(), 50);
    }

    return operationId;
  }

  /**
   * Execute bidirectional synchronization: push outbox and pull cloud delta.
   */
  public async triggerSync(): Promise<{ success: boolean; pushed: number; pulled: number; conflicts: number }> {
    if (this.isSyncing) return { success: false, pushed: 0, pulled: 0, conflicts: 0 };
    this.isSyncing = true;
    this.notifyListeners();

    let pushedCount = 0;
    let pulledCount = 0;
    let conflictCount = 0;

    try {
      // Step 1: Healthcheck probe
      const isHealthy = await apiClient.checkHealth();
      if (!isHealthy) {
        this.isOnline = false;
        this.isSyncing = false;
        this.lastError = 'Authoritative cloud endpoint unreachable';
        this.notifyListeners();
        return { success: false, pushed: 0, pulled: 0, conflicts: 0 };
      }

      this.isOnline = true;

      // Step 1.5: Verify authenticated session
      if (!apiClient.getToken()) {
        this.lastError = 'Authentication required to synchronize with cloud database';
        this.isSyncing = false;
        this.notifyListeners();
        return { success: false, pushed: 0, pulled: 0, conflicts: 0 };
      }

      // Step 2: Push pending outbox operations
      const pendingOps = this.outbox.filter(op => op.status === 'PENDING' || op.status === 'FAILED');

      if (pendingOps.length > 0) {
        const batch = pendingOps.slice(0, 50); // Batch up to 50 operations at a time
        const response = await apiClient.post('/api/v1/sync/push', {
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

        if (response.data && response.data.results) {
          const { committed, conflicts, rejected } = response.data.results;

          // Remove committed operations from outbox
          if (Array.isArray(committed)) {
            const committedIds = new Set(committed.map((c: any) => c.operationId));
            this.outbox = this.outbox.filter(op => !committedIds.has(op.operationId));
            this.syncedCount += committed.length;
            pushedCount = committed.length;
          }

          // Handle quarantined conflicts
          if (Array.isArray(conflicts) && conflicts.length > 0) {
            this.conflicts.push(...conflicts);
            conflictCount = conflicts.length;
            const conflictOpIds = new Set(conflicts.map((c: any) => c.operationId));
            this.outbox.forEach(op => {
              if (conflictOpIds.has(op.operationId)) {
                op.status = 'CONFLICT';
              }
            });
          }

          // Handle rejected operations
          if (Array.isArray(rejected) && rejected.length > 0) {
            const rejectedOpIds = new Set(rejected.map((r: any) => r.operationId));
            this.outbox.forEach(op => {
              if (rejectedOpIds.has(op.operationId)) {
                const rej = rejected.find((r: any) => r.operationId === op.operationId);
                op.status = 'FAILED';
                op.lastError = rej?.reason || 'Operation rejected by server';
              }
            });
          }
        } else if (response.error) {
          // Increment retry counts on network failure
          pendingOps.forEach(op => {
            op.retryCount++;
            op.status = 'FAILED';
            op.lastError = response.error;
          });
        }
      }

      // Step 3: Pull cloud delta updates
      const pullResponse = await apiClient.get(
        `/api/v1/sync/pull?since=${encodeURIComponent(this.lastSyncTimestamp || new Date(0).toISOString())}`
      );

      if (pullResponse.data && pullResponse.data.delta) {
        const delta = pullResponse.data.delta;
        this.lastSyncTimestamp = pullResponse.data.serverTimestamp;
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY_LAST_PULL, this.lastSyncTimestamp!);
        }

        // Dispatch delta update event for schoolStore to merge
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_cloud_delta_received', { detail: delta }));
        }

        pulledCount =
          (delta.students?.length || 0) +
          (delta.attendance?.length || 0) +
          (delta.feePayments?.length || 0) +
          (delta.staff?.length || 0);
      }

      this.lastError = null;
      this.saveOutbox();
      return { success: true, pushed: pushedCount, pulled: pulledCount, conflicts: conflictCount };
    } catch (err: any) {
      console.error('[SyncEngine Execution Error]:', err);
      this.lastError = err.message || 'Sync network exchange failed';
      return { success: false, pushed: 0, pulled: 0, conflicts: 0 };
    } finally {
      this.isSyncing = false;
      this.notifyListeners();
    }
  }

  public getConflicts(): any[] {
    return this.conflicts;
  }

  public removeConflict(conflictId: string): void {
    this.conflicts = this.conflicts.filter(
      c => c.id !== conflictId && c.conflictId !== conflictId && c.operationId !== conflictId && c.operation_id !== conflictId
    );
    this.saveOutbox();
    this.notifyListeners();
  }

  public clearConflicts(): void {
    this.conflicts = [];
    this.saveOutbox();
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
