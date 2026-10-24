# TEQVERSE School Management ERP — Student Deletion & Sync Conflict Resolution Architecture

## 1. Executive Summary & Root Cause Analysis

### A. The Defect
When users clicked the delete (trash) icon in the Scholar Directory table row, the deletion failed to complete. 

### B. Root Causes Discovered
1. **Window.confirm Blockage**: The previous implementation relied on native `window.confirm()`. In embedded iframes, sandboxed environments, and native webviews (such as Android/Windows desktop wraps), `window.confirm()` is suppressed, blocked, or returns `false` silently.
2. **Missing Server API & Sync Ingestion**: The client handler was previously only mutating local client state (`onUpdateStore`) without dispatching an authenticated `DELETE /api/v1/students/:id` HTTP request to the backend or enqueuing a `DELETE` action into the `syncEngine`.
3. **Absence of Server-Side Soft-Delete & Restore Endpoints**:
   - `DELETE /api/v1/students/:id` previously was not wired with soft-delete semantics (`is_deleted = TRUE, deleted_at = NOW()`).
   - `POST /api/v1/students/:id/restore` did not exist on the server.
   - Permanent purge (`?permanent=true`) was not supported with role-based restriction.
4. **Sync Conflict Resolution Column Inconsistency**:
   In authoritative PostgreSQL instances, the `sync_conflicts` table schema stores conflict metadata across `id`, `institution_id`, `operation_id`, `local_version`, `server_version`, `conflict_reason`, and `resolution_status`. Attempting to set an unindexed optional `resolution_strategy` column without fallback previously caused server-side unhandled rejections during conflict resolution.

---

## 2. End-to-End Solution Architecture

### A. Accessible Inline Confirmation Dialogs (No window.confirm)
In `src/views/StudentsView.tsx`:
- **Soft-Delete Confirmation Modal**: Replaced `window.confirm` with a rich, accessible React modal (`studentToDelete`). Shows scholar details:
  - Full Name
  - Admission Number
  - Class & Section
  - Parent / Guardian details
  - Explanatory note: "This will move the student to the Deleted Archive (Soft-Delete). The record can be restored at any time, and historical fees/attendance records are preserved."
- **Permanent Purge Modal**: A secondary modal (`studentToPurge`) that requires explicit confirmation before irreversible eradication from persistent storage.
- **Undo Toast Notification**: When a student is soft-deleted, a non-intrusive floating toast appears with an immediate **"Undo"** action button, allowing the user to restore the scholar in a single tap.

### B. Client-Side API & Sync Engine Orchestration
When confirmed:
```typescript
// 1. Dispatch authenticated tenant-scoped DELETE
await apiClient.delete(`/api/v1/students/${student.id}`);

// 2. Enqueue idempotent operation into offline sync outbox
await syncEngine.enqueueOperation('student', 'DELETE', student.id, {
  id: student.id,
  isDeleted: true,
  deletedAt: new Date().toISOString()
});

// 3. Update active UI lists and recalculate directory metrics
```

### C. Server-Side Soft-Delete & Restore (`server/routes/erpRoutes.ts`)
- **Soft Deletion (`DELETE /api/v1/students/:id`)**:
  - Validates JWT session and enforces RBAC (Super Admin, School Admin, Principal).
  - Updates PostgreSQL: `UPDATE students SET is_deleted = TRUE, deleted_at = NOW(), version = version + 1 WHERE id = $1 AND institution_id = $2`.
  - Ingests into `sync_operations_log` with status `'COMMITTED'`.
  - Broadcasts delta update to connected clients.
- **Restoration (`POST /api/v1/students/:id/restore`)**:
  - Updates PostgreSQL: `UPDATE students SET is_deleted = FALSE, deleted_at = NULL, version = version + 1 WHERE id = $1 AND institution_id = $2`.
  - Ingests into `sync_operations_log` with status `'COMMITTED'`.
  - Returns `{ success: true, restoredId: id, isDeleted: false }`.
- **Permanent Purge (`DELETE /api/v1/students/:id?permanent=true`)**:
  - Strictly restricted to `Super Admin` and `School Admin`.
  - Deletes student attachments, conflict records, and the primary row.

### D. Deterministic Sync Conflict Resolution (`server/routes/syncRoutes.ts`)
- Implemented `POST /api/v1/sync/conflicts/:id/resolve`:
  - Supports documented policies:
    - `KEEP_SERVER` (Authoritative server record retained, conflict marked resolved).
    - `APPLY_LOCAL` (Local payload re-applied with server version increment).
    - `MANUAL_MERGE` (Field-by-field merge with tenant verification).
  - Handles schema compatibility seamlessly: updates `resolution_status = 'RESOLVED'`, `resolved_by`, and `resolved_at` across both Neon Cloud PostgreSQL and local offline stores.

---

## 3. Automated Test Verification Results

All 12 automated test cases in `tests/test-student-deletion-and-conflicts.ts` were executed against the live server and Cloud PostgreSQL database:

| Test ID | Test Description | Expected Result | Actual Result | Status |
| :---: | :--- | :--- | :--- | :---: |
| **#1** | Reject Student Deletion Without Authentication Token | HTTP 401 Unauthorized | HTTP 401 | **PASS** |
| **#2** | Reject Student Deletion by Parent / Unauthorized Role | HTTP 403 Forbidden | HTTP 403 | **PASS** |
| **#3** | Prevent Cross-Institution Student Deletion | HTTP 404/403 Tenant Isolation | HTTP 404 | **PASS** |
| **#4** | Handle Deletion of Non-Existent Scholar ID Gracefully | HTTP 404 Not Found | HTTP 404 | **PASS** |
| **#5** | Authorized Soft-Delete of Scholar Record | HTTP 200, success: true, isDeleted: true | HTTP 200, isDeleted: true | **PASS** |
| **#6** | Verify Soft-Delete Persistence and `deleted_at` Timestamp | `is_deleted = true`, timestamp set | `is_deleted = true`, timestamp set | **PASS** |
| **#7** | Idempotency: Repeated Delete Request on Soft-Deleted Scholar | HTTP 200, idempotent success | HTTP 200, success: true | **PASS** |
| **#8** | Restore Soft-Deleted Scholar Record via `POST /restore` | HTTP 200, isDeleted: false | HTTP 200, isDeleted: false | **PASS** |
| **#9** | Verify Scholar Restoration in Database (`is_deleted = false`) | `is_deleted = false` in storage | `is_deleted = false` | **PASS** |
| **#10** | Permanent Purge with `?permanent=true` Parameter | HTTP 200, permanent: true | HTTP 200, permanent: true | **PASS** |
| **#11** | Verify Scholar Record Completely Removed After Permanent Purge | Record not found (0 rows) | Record not found | **PASS** |
| **#12** | Deterministic Sync Conflict Resolution (`KEEP_SERVER` Policy) | HTTP 200, strategy: KEEP_SERVER | HTTP 200, strategy: KEEP_SERVER | **PASS** |

**Summary**: 12/12 Tests Passing (100% Pass Rate). Soft deletion, data integrity, audit logs, and conflict resolution are fully operational.
