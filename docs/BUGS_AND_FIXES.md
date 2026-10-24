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

---

### Bug 6: Student Directory Delete Button Inoperative in Embedded & Webview Frames
- **Severity**: High (P1)
- **Component**: `src/views/StudentsView.tsx`, `server/routes/erpRoutes.ts`, `server/routes/syncRoutes.ts`
- **Symptom**: Clicking the delete/trash icon on a scholar row did not trigger deletion; dialog failed to show and record was not deleted.
- **Root Cause**:
  1. Reliance on native `window.confirm()`, which is blocked or non-functional inside iframes and Android/Windows webviews.
  2. Handler was not dispatching an authenticated server `DELETE /api/v1/students/:id` or enqueuing to `syncEngine`.
  3. Server did not have soft-delete or restore endpoints implemented.
- **Fix Applied**:
  1. Replaced `window.confirm` with accessible React inline confirmation modals displaying scholar name, admission number, class, and guardian info.
  2. Implemented `DELETE /api/v1/students/:id` (soft-delete), `POST /api/v1/students/:id/restore`, and permanent purge (`?permanent=true`).
  3. Added Undo toast notification allowing immediate one-tap restoration.
  4. Wired syncEngine outbox operations and deterministic sync conflict resolution (`KEEP_SERVER`, `APPLY_LOCAL`).
- **Verification**: All 12 tests in `tests/test-student-deletion-and-conflicts.ts` passed.

---

### Bug 7: Fake Supporting Documents Attached to Admission Dossier
- **Severity**: Medium (P2)
- **Component**: `src/components/AdmissionApplicationForm.tsx`, `server/routes/erpRoutes.ts`
- **Symptom**: New admissions dossier contained hardcoded sample documents (`Aadhaar_Card_Candidate.pdf`, `Certificate_Document_2.pdf`) whose binary bytes did not exist in storage.
- **Root Cause**: Hardcoded demo attachments in initial component state; lack of real binary file picker and upload vault integration.
- **Fix Applied**:
  1. Purged hardcoded documents from production initial state (clean empty array `[]`).
  2. Implemented "No supporting documents uploaded yet" empty state.
  3. Built multi-step upload modal with category picker, 15MB file size validation, magic byte checking, live progress bar, and server upload to `/api/v1/documents/upload`.
  4. Server persists genuine files in storage vault with SHA-256 integrity hash and time-limited cryptographically signed URLs.
- **Verification**: All 7 tests in `tests/test-real-document-uploads.ts` passed.

---

### Bug 8: Post-Login Non-Admin Roles Landed on Secondary Modules Instead of Dashboard
- **Severity**: Medium (P2)
- **Component**: `src/App.tsx`, `tests/test-login-dashboard-routing.ts`
- **Symptom**: Financial and teaching roles landed on Fees or Accounts upon logging in instead of the central dashboard overview.
- **Root Cause**: Candidate fallback tabs array in `handleLogin` placed `'fees'` before `'dashboard'`, causing roles with fee view permissions to bypass the dashboard home.
- **Fix Applied**:
  1. Prioritized `'dashboard'` as primary post-login landing tab for all roles having dashboard view permissions.
  2. Added support for valid, authorized deep links (`?tab=...`), falling back to `'dashboard'` if unauthorized.
  3. Reset active view tab to `'dashboard'` upon session logout and 15-minute inactivity auto-logout.
- **Verification**: All 18 tests in `tests/test-login-dashboard-routing.ts` passed across all 15 system roles.

