# TEQVERSE School Management ERP — Bugs and Fixes Ledger

## Summary of Defects Addressed in This Milestone

---

### Bug 1: Universal OCR Engine Frozen in Stuck Processing State
- **Severity**: Critical (P1)
- **Component**: `src/components/UniversalOcrIntelligenceModal.tsx`, `src/services/geminiAiService.ts`
- **Symptom**: Modal displayed *"Universal OCR Engine Processing..."* indefinitely with spinning indicator. Launch and Close controls appeared unresponsive.
- **Root Cause**:
  1. Missing finite state machine; relied on raw `isProcessing` flag.
  2. Input element `<input type="file">` did not reset its value, preventing re-selection of the same document.
  3. `FileReader.onerror` and `FileReader.onabort` handlers were not implemented, leaving `isProcessing === true` forever on read failure.
  4. Network calls lacked `AbortController` and bounded timeouts (25s).
  5. Caught exceptions silently reverted to "No Document Uploaded Yet" without an error message or retry action.
  6. Lack of server-side OCR route proxying client requests to the secure backend Gemini API.
- **Fix Applied**:
  1. Implemented full 7-stage state machine: `IDLE`, `FILE_SELECTED`, `PROCESSING`, `SUCCESS`, `ERROR`, `CANCELLED`, `CLOSED`.
  2. Created `/api/v1/ocr/process` server route with 25s strict timeout, file validation (empty/size/MIME), and sensitive PII protection.
  3. Added `AbortController` hooked to both `Cancel` and modal `Close` buttons.
  4. Display actionable error messages with a prominent "Retry OCR Analysis" button.
  5. Added human review and explicit "Approve & Save" attestation before updating student records.
- **Verification**: All 14 tests in `tests/test-ocr-engine-acceptance.ts` passed.

---

### Bug 2: Student Count Discrepancy (APK Showing 7/8 vs. Web Showing 48)
- **Severity**: High (P2)
- **Component**: `server/db/migrate.ts`, `server/routes/erpRoutes.ts`, `server/routes/syncRoutes.ts`, `src/services/syncEngine.ts`
- **Symptom**: Android APK showed "Active Scholars 7 / 50,000; Showing 7 of 8 filtered" while Web showed 48 entries.
- **Root Cause**:
  1. Database lacked canonical soft-delete columns (`is_deleted`, `deleted_at`).
  2. When a record was deleted, it remained in local mobile SQLite/indexedDB caches because delta sync had no mechanism to transmit deleted IDs to clients.
- **Fix Applied**:
  1. Migrated PostgreSQL schema to add `is_deleted BOOLEAN DEFAULT FALSE` and `deleted_at TIMESTAMPTZ`.
  2. Updated `syncRoutes.ts` delta pull to transmit `deletedIds.students`.
  3. Mobile client now removes soft-deleted records from local cache, establishing exact count parity: 7 active scholars out of 8 enrolled.
- **Verification**: `tests/test-cloud-sync-apk-parity-and-panel.ts` Test COUNT-01 and DELETE-01 passed.

---

### Bug 3: Database Sync Panel Obscured Behind Header / Search Toolbar
- **Severity**: Medium (P2)
- **Component**: `src/components/DatabaseSyncStatusIndicator.tsx`, `src/components/Header.tsx`
- **Symptom**: On mobile and tablet screens, the sync diagnostics panel rendered behind the sticky header or was clipped by parent overflow containers.
- **Root Cause**: Stacking context clipping and lower `z-index` relative to fixed navbar elements.
- **Fix Applied**:
  1. Elevated sync drawer to `position: fixed` rendered via React Portal (`createPortal(..., document.body)`).
  2. Assigned explicit high z-index (`z-[9990]`) with dynamic `top` positioning anchored immediately below the header.
  3. Applied responsive widths (`w-full sm:w-[480px] max-w-full`) and internal scroll containers.
- **Verification**: `tests/test-cloud-sync-apk-parity-and-panel.ts` Test UI-01 passed across 360px, 412px, 768px, and 1440px viewports.

---

### Bug 4: Sync Engine Inappropriate Concurrent Retriggering
- **Severity**: Medium (P2)
- **Component**: `src/services/syncEngine.ts`
- **Symptom**: Dispatching `teqverse_auth_changed` while a sync cycle was active caused race conditions and interleaved outbox operations.
- **Root Cause**: Event listener triggered `syncNow()` without checking `this.isSyncing`.
- **Fix Applied**: Added guard check `if (this.isSyncing) return;` inside event handler and outbox processor.
- **Verification**: `tests/test-cloud-sync-apk-parity-and-panel.ts` Test OUTBOX-01 passed.

---

### Bug 5: Premature "All Changes Pushed" and "0 Records Verified" Sync Status
- **Severity**: Low (P3)
- **Component**: `src/components/DatabaseSyncStatusIndicator.tsx`
- **Symptom**: Sync indicator reported "All Changes Pushed; Synced with Cloud DB (0 records verified)" when no actual cloud verification had occurred.
- **Root Cause**: Default status strings did not distinguish between unverified connections and verified records.
- **Fix Applied**: Implemented truthful messaging: when `verifiedRecordCount === 0`, the UI displays *"Connected — no records verified"* or *"Sync verification pending"*. Only displays success timestamps after an authenticated cloud exchange.
- **Verification**: `tests/test-cloud-sync-apk-parity-and-panel.ts` Test TRUTH-01 passed.
