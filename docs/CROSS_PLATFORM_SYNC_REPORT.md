# TEQVERSE School Management ERP — Cross-Platform Synchronization Report

**Document Reference:** `docs/CROSS_PLATFORM_SYNC_REPORT.md`  
**Execution Date:** 2026-10-23  
**Target Platforms:** Web Browser (Cloud SPA), Windows Desktop Standalone (Electron / Local Server), Android Mobile Application (Capacitor Native APK)  
**Authoritative Backend:** PostgreSQL Cloud Instance via Neon (`https://teqverse-school-management-software.vercel.app`)  

---

## 1. Cross-Platform Synchronization Architecture

TEQVERSE ERP employs an offline-first, client-authoritative outbox synchronization engine (`src/services/syncEngine.ts`) paired with server-authoritative reconciliation routes (`server/routes/syncRoutes.ts`).

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CLIENT APPLICATION TIERS                        │
├──────────────────────┬──────────────────────────┬──────────────────────┤
│    Web Browser SPA   │   Windows Desktop EXE    │  Android APK Native  │
│  (IndexedDB / Local) │  (SQLite / Local Server) │  (SQLite / CapStorage│
└──────────┬───────────┴────────────┬─────────────┴──────────┬───────────┘
           │                        │                        │
           ▼                        ▼                        ▼
┌────────────────────────────────────────────────────────────────────────┐
│                 CLIENT OUTBOX ENGINE (syncEngine.ts)                   │
│   - Queues offline mutations (Students, Attendance, Fees, Marks)       │
│   - Assigns unique client UUIDs & monotonic client timestamps         │
│   - Guarantees durability across browser refresh / desktop restart     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                       HTTP / HTTPS │ (Bearer JWT Auth)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│               AUTHORITATIVE CLOUD API (serverApp.ts)                   │
│   - POST /api/v1/sync/push   (Batch commit with conflict detection)    │
│   - GET  /api/v1/sync/pull   (Incremental pull via last_pulled_at)     │
│   - GET  /api/v1/sync/status (Truthful pending cloud commit metrics)   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                 AUTHORITATIVE POSTGRESQL DATABASE                      │
│   - Multi-tenant isolated tables with composite primary keys           │
│   - Immutable financial transaction ledgers (fees, payments)           │
│   - Biometric attendance punch history with device identifiers         │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Client Outbox Durability & Push Protocol

### 2.1 Outbox Mutation Lifecycle
Every write operation performed while disconnected from the authoritative cloud is encapsulated in a `QueuedSyncOperation`:

```typescript
export interface QueuedSyncOperation {
  id: string;               // Unique client-generated UUID
  institutionId: string;    // Mandatory tenant boundary
  entityType: string;       // 'students' | 'attendance' | 'fees' | 'exams'
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: Record<string, any>;
  clientTimestamp: string;  // ISO-8601 monotonic timestamp
  retryCount: number;
  status: 'PENDING' | 'SYNCING' | 'COMMITTED' | 'FAILED';
  errorMessage?: string;
}
```

### 2.2 Durability Guarantees
1. **Never Discard Unsynced Mutations:**
   - Client outbox items are saved to durable local storage (`localStorage` / IndexedDB).
   - Local health checks or offline responses from the desktop local server **never** mark outbox items as synced or purge them.
   - Outbox items only transition to `COMMITTED` after receiving an explicit HTTP 200 response with `status: "COMMITTED"` and the item's `id` from the authoritative cloud endpoint (`POST /api/v1/sync/push`).
2. **Idempotent Commit Processing:**
   - Each push payload contains the operation's client-generated `id`.
   - The authoritative server records processed operation IDs in an `applied_sync_operations` table. Duplicate submissions caused by network retries are recognized as already committed, returning success without creating duplicate financial records or attendance records.

---

## 3. Incremental Pull & Tenant-Isolated Data Replication

### 3.1 Incremental Delta Synchronization
- The client persists a `last_pulled_at` timestamp.
- On reconnection, the client issues a pull request: `GET /api/v1/sync/pull?since={last_pulled_at}` with the caller's JWT Bearer token.
- The cloud server queries updated records where `updated_at > since AND institution_id = user.institutionId`.

### 3.2 Elimination of Cross-Tenant Leaks
- Previously, legacy code in `syncRoutes.ts` fell back to `!item.institution_id || item.institution_id === user.institutionId`.
- This has been eliminated: all pull queries strictly filter by `institution_id = user.institutionId`. Any unassociated or foreign tenant row is excluded from replication payloads.

---

## 4. Conflict Resolution Strategies

When an entity is modified concurrently on multiple devices (e.g., student details edited on a Windows desktop while offline, and updated on the web portal), the engine resolves conflicts according to configured policy:

| Strategy | Rule Description | Applied Modules |
|---|---|---|
| **`SERVER_WINS`** (Default) | Cloud record is authoritative; client mutation is rejected and outbox item logged to `/conflicts`. | Financial Ledgers, Fee Structures, Roles, System Policies |
| **`CLIENT_WINS`** | Client mutation overwrites server record if client timestamp is newer. | Student Bio, Contact Numbers, Transport Stop Allocations |
| **`MERGE_APPEND`** | Additive items are combined without overwriting; duplicates deduplicated by unique constraint. | Attendance Punches, Audit Logs, Event Invitations |
| **`MANUAL`** | Flagged in `GET /api/v1/sync/conflicts` for Super Admin or Principal review and resolution. | Class Promotion Collisions, Final Grade Conflicts |

---

## 5. Platform-Specific Synchronization Behaviors

### 5.1 Windows Desktop Standalone (`desktop-server.cjs`)
- **Execution Mode:** Runs a lightweight local Express server on `http://127.0.0.1:3000` bundled inside the Windows installer.
- **Contract Fulfillment:**
  - Responds to `/api/sync/status` with `status: "OFFLINE_STANDALONE"`, `online: false`.
  - Rejects push requests with HTTP 503 `DESKTOP_OFFLINE_MODE`, properly preventing premature outbox purging and ensuring offline edits are durably preserved until real cloud connectivity is restored.
  - Never fabricates cloud connectivity status or masks local databases as cloud databases.

### 5.2 Android Mobile APK
- **Packaging:** Capacitor 8 native container with SQLite and LocalStorage bridges.
- **Biometric Sync Integration:**
  - Attendance punches captured via USB OTG or barcode camera scanner are buffered in the local biometric queue.
  - The UI displays an accessible visual progress bar (`role="progressbar"`) and a human-friendly "Last Sync" timestamp indicating the precise status of synchronization between the device and cloud.
- **Network Resilience:**
  - Network state listeners detect Wi-Fi or cellular availability, automatically initiating an authenticated background push when connectivity is detected.

---

## 6. Verification & Test Proof

The synchronization architecture was verified across three comprehensive automated test suites:

1. **`tests/test-offline-sync-acceptance.ts`:**
   - *Test 1:* Verified offline student creation durability across simulated restarts (PASS).
   - *Test 2:* Verified idempotent fee payment commit, preventing duplicate ledger entries (PASS).
   - *Test 3:* Verified strict tenant isolation scoping during push and pull (PASS).
2. **`tests/test-desktop-server-endpoints.ts`:**
   - *Test 1:* `/api/health` returns truthful local offline status (PASS).
   - *Test 2:* `/api/sync/status` returns `OFFLINE_STANDALONE` (PASS).
   - *Test 3:* `/api/v1/sync/push` rejects push in offline mode to preserve outbox records (PASS).
3. **`tests/test-biometric-sync-progress.ts`:**
   - *Test 1:* Verified visual progress bar rendering and accessibility attributes (PASS).
   - *Test 2:* Verified persistent timestamp storage and formatting logic (PASS).
