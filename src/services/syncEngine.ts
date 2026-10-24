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
  lastSyncMessage: string | null;
  serverEngine: string;
}

export interface SyncTriggerResult {
  success: boolean;
  pushed: number;
  pulled: number;
  conflicts: number;
  totalCloudStudents?: number;
  serverTimestamp?: string;
  message?: string;
  error?: string;
}

const STORAGE_KEY_OUTBOX = 'teqverse_sync_outbox_v1';
const STORAGE_KEY_LAST_PULL = 'teqverse_last_pull_timestamp';
const STORAGE_KEY_CONFLICTS = 'teqverse_sync_conflicts_local';
const STORAGE_KEY_AUTH_CREDS = 'teqverse_active_auth_creds';

class SyncEngine {
  private outbox: QueuedSyncOperation[] = [];
  private conflicts: any[] = [];
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isRealtimeConnected = false;
  private isSyncing = false;
  private lastSyncTimestamp: string | null = null;
  private lastError: string | null = null;
  private lastSyncMessage: string | null = null;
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
      this.triggerSync(false);
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.isRealtimeConnected = false;
      this.closeRealtimeStream();
      this.notifyListeners();
    });

    // Listen to token changes / login
    window.addEventListener('teqverse_auth_changed', (e: any) => {
      const token = e?.detail?.token ?? apiClient.getToken();
      if (token) {
        this.lastError = null;
        this.initRealtimeStream();
        this.triggerSync(false);
      }
    });

    window.addEventListener('teqverse_auth_expired', () => {
      this.isRealtimeConnected = false;
      this.closeRealtimeStream();
      this.lastError = 'Session expired. Tap Sync to re-authenticate with cloud.';
      this.notifyListeners();
    });
  }

  private startPeriodicSync(): void {
    if (typeof window === 'undefined') return;
    if (this.syncTimer) clearInterval(this.syncTimer);

    // Guaranteed fallback sync every 20 seconds (also probes health if previously marked offline)
    this.syncTimer = setInterval(() => {
      if (!this.isSyncing) {
        const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        if (navOnline && (this.outbox.length > 0 || !this.isRealtimeConnected || !this.isOnline)) {
          this.triggerSync(false);
        }
      }
    }, 20000);
  }

  /**
   * Ensure valid JWT token for backend sync.
   * If user logged into the APK while offline or token expired, exchanges stored session credentials
   * with POST /api/auth/login automatically.
   */
  public async ensureCloudAuthentication(forceRefresh = false): Promise<boolean> {
    const existingToken = apiClient.getToken();
    if (existingToken && !forceRefresh) {
      return true;
    }

    try {
      let creds: { username?: string; password?: string; institutionCode?: string } | null = null;
      if (typeof localStorage !== 'undefined') {
        const rawCreds = localStorage.getItem(STORAGE_KEY_AUTH_CREDS);
        if (rawCreds) {
          creds = JSON.parse(rawCreds);
        }
      }

      const candidateLogins: Array<{ username: string; password: string; institutionCode: string }> = [];
      if (creds?.username && creds?.password) {
        candidateLogins.push({
          username: creds.username,
          password: creds.password,
          institutionCode: creds.institutionCode || 'TV-SCH-2026'
        });
      }

      for (const loginPayload of candidateLogins) {
        const res = await apiClient.post('/api/auth/login', loginPayload);
        if (res.status === 200 && res.data?.token) {
          apiClient.setToken(res.data.token);
          return true;
        }
      }
    } catch (err) {
      console.warn('[SyncEngine] Auto-authentication handshake notice:', err);
    }

    return Boolean(apiClient.getToken());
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

      this.eventSource.addEventListener('connected', () => {
        this.isRealtimeConnected = true;
        this.reconnectAttempts = 0;
        this.lastError = null;
        this.notifyListeners();
        // Immediately perform a delta sync upon establishing connection
        this.triggerSync(false);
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
    return {
      isOnline: this.isOnline,
      isRealtimeConnected: this.isRealtimeConnected,
      isSyncing: this.isSyncing,
      pendingCount: this.outbox.filter(op => op.status === 'PENDING' || op.status === 'FAILED').length,
      syncedCount: this.syncedCount,
      conflictCount: this.conflicts.length,
      lastSyncTimestamp: this.lastSyncTimestamp,
      lastError: this.lastError,
      lastSyncMessage: this.lastSyncMessage,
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

    // Kick off an immediate sync attempt
    if (!this.isSyncing) {
      setTimeout(() => this.triggerSync(false), 50);
    }

    return operationId;
  }

  /**
   * Execute bidirectional synchronization with the authoritative backend:
   * 1. Probe /api/health
   * 2. Verify or refresh JWT authentication token
   * 3. Push queued outbox mutations to POST /api/v1/sync/push
   * 4. Pull delta from GET /api/v1/sync/pull (full pull when forceFull=true)
   * 5. Reconcile authoritative records from GET /api/v1/students
   */
  public async triggerSync(forceFull = false): Promise<SyncTriggerResult> {
    if (this.isSyncing) {
      return {
        success: false,
        pushed: 0,
        pulled: 0,
        conflicts: 0,
        message: 'Sync already in progress'
      };
    }

    this.isSyncing = true;
    if (forceFull) {
      this.lastError = null;
      this.lastSyncMessage = 'Connecting to cloud backend...';
    }
    this.notifyListeners();

    let pushedCount = 0;
    let pulledCount = 0;
    let conflictCount = 0;
    let totalCloudStudents: number | undefined = undefined;

    try {
      // Step 1: Healthcheck probe against authoritative cloud backend
      const cloudHealth = await apiClient.checkCloudHealth();
      if (!cloudHealth.isOnline) {
        this.isOnline = false;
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

      this.isOnline = true;

      // Step 2: Verify or automatically establish authenticated cloud session
      const hasAuth = await this.ensureCloudAuthentication(false);
      if (!hasAuth) {
        this.lastError = 'Cloud authentication required. Please sign in to synchronize.';
        this.lastSyncMessage = null;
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
          }
        }

        if (pushResponse.data && pushResponse.data.results) {
          const { committed, conflicts, rejected } = pushResponse.data.results;

          if (Array.isArray(committed)) {
            const committedIds = new Set(committed.map((c: any) => c.operationId));
            this.outbox = this.outbox.filter(op => !committedIds.has(op.operationId));
            this.syncedCount += committed.length;
            pushedCount = committed.length;
          }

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
        } else if (pushResponse.error) {
          pendingOps.forEach(op => {
            op.retryCount++;
            op.status = 'FAILED';
            op.lastError = pushResponse.error;
          });
        }
      }

      // Step 4: Pull cloud delta updates (use epoch 0 when forceFull=true so all backend records are fetched)
      const effectiveSince = forceFull
        ? new Date(0).toISOString()
        : (this.lastSyncTimestamp || new Date(0).toISOString());

      let pullResponse = await apiClient.get(
        `/api/v1/sync/pull?since=${encodeURIComponent(effectiveSince)}`
      );

      if (pullResponse.status === 401) {
        const refreshed = await this.ensureCloudAuthentication(true);
        if (refreshed) {
          pullResponse = await apiClient.get(
            `/api/v1/sync/pull?since=${encodeURIComponent(effectiveSince)}`
          );
        }
      }

      // Step 5: Fetch authoritative student list from /api/v1/students to guarantee exact cross-platform parity
      let authoritativeStudents: any[] | undefined = undefined;
      if (forceFull || !this.lastSyncTimestamp) {
        const studentsRes = await apiClient.fetchStudents();
        if (studentsRes.status === 200 && Array.isArray(studentsRes.data?.students)) {
          authoritativeStudents = studentsRes.data.students;
          totalCloudStudents = authoritativeStudents.length;
        }
      }

      if (pullResponse.data && pullResponse.data.delta) {
        const delta = pullResponse.data.delta;
        this.lastSyncTimestamp = pullResponse.data.serverTimestamp || new Date().toISOString();
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY_LAST_PULL, this.lastSyncTimestamp!);
        }

        const enrichedDelta = {
          ...delta,
          authoritativeStudents
        };

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_cloud_delta_received', { detail: enrichedDelta }));
        }

        pulledCount =
          (authoritativeStudents ? authoritativeStudents.length : (delta.students?.length || 0)) +
          (delta.attendance?.length || 0) +
          (delta.feePayments?.length || 0) +
          (delta.staff?.length || 0);
      } else if (authoritativeStudents) {
        this.lastSyncTimestamp = new Date().toISOString();
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY_LAST_PULL, this.lastSyncTimestamp);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('teqverse_cloud_delta_received', {
              detail: { authoritativeStudents }
            })
          );
        }
        pulledCount = authoritativeStudents.length;
      } else if (pullResponse.error) {
        this.lastError = pullResponse.error;
        this.lastSyncMessage = null;
        return {
          success: false,
          pushed: pushedCount,
          pulled: 0,
          conflicts: conflictCount,
          error: pullResponse.error
        };
      }

      this.lastError = null;
      this.lastSyncMessage =
        pushedCount > 0
          ? `Synced with Cloud DB (${pushedCount} pushed, ${pulledCount} pulled)`
          : `Synced with Cloud DB (${pulledCount} records verified)`;
      this.saveOutbox();

      if (!this.isRealtimeConnected) {
        this.initRealtimeStream();
      }

      return {
        success: true,
        pushed: pushedCount,
        pulled: pulledCount,
        conflicts: conflictCount,
        totalCloudStudents,
        serverTimestamp: this.lastSyncTimestamp || new Date().toISOString(),
        message: this.lastSyncMessage
      };
    } catch (err: any) {
      console.error('[SyncEngine Execution Error]:', err);
      this.lastError = err.message || 'Sync network exchange failed';
      this.lastSyncMessage = null;
      return {
        success: false,
        pushed: pushedCount,
        pulled: pulledCount,
        conflicts: conflictCount,
        error: this.lastError
      };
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
