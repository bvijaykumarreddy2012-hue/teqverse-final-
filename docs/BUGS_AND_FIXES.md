# TEQVERSE School Management ERP — Confirmed Defects & Fixes Log

**Document Reference:** `docs/BUGS_AND_FIXES.md`  
**Execution Date:** 2026-10-23  
**Status:** All 10 Confirmed Defects Remediated and Verified via Automated Regression Tests  

---

## Master Defect Summary

| Bug ID | Component | Severity | Description | Status | Regression Test File |
|---|---|---|---|---|---|
| `BUG-01` | `src/components/DataTableView.tsx` & `StudentsView.tsx` | High | Runtime crash calling `.toLowerCase()` on undefined or numeric `rollNo` | **FIXED** | `tests/test-students-directory-regression.ts` |
| `BUG-02` | `desktop-server.cjs` | High | 404 on `/api/sync/status`, untruthful claims of cloud health in standalone mode | **FIXED** | `tests/test-desktop-server-endpoints.ts` |
| `BUG-03` | `src/services/permissionService.ts` | Critical | Fail-open RBAC vulnerability returning `true` for unknown roles/modules | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-04` | `server/routes/identityRoutes.ts` | Critical | Privilege escalation & unauthorized Super Admin role assignment | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-05` | `server/routes/syncRoutes.ts` & `erpRoutes.ts` | Critical | Cross-tenant row overwrite on ID collision during PostgreSQL `ON CONFLICT` | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-06` | `server/routes/erpRoutes.ts` | High | Missing student institution ownership check in attendance & fees | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-07` | `server/routes/syncRoutes.ts` | Critical | Cross-tenant data leak via fallback `!item.institution_id ||` queries | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-08` | `src/services/syncEngine.ts` & `LoginPage.tsx` | High | Hardcoded `Admin@1234` evaluation bypasses and password leak in UI | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-09` | `server/routes/erpRoutes.ts` | Critical | Database connection string credential leak in `GET /diagnostics` | **FIXED** | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-10` | `src/views/AttendanceView.tsx` | Medium | Missing biometric sync progress bar and 'Last Sync' timestamp | **FIXED** | `tests/test-biometric-sync-progress.ts` |

---

## Detailed Root Cause Analysis & Code Corrections

### Bug 1: Students Directory `.toLowerCase()` Runtime Crash
- **Location:** `src/components/DataTableView.tsx` & `src/views/StudentsView.tsx`
- **Severity:** High (Frontend Runtime Crash)
- **Root Cause:** When typing into the Students Directory search bar, the search engine executed `val.toLowerCase()`. For students where `rollNo` is stored as a number (e.g., `101`), or where optional fields (`fatherName`, `mobileNumber`, `emergencyContact`) were `undefined` or `null`, a fatal unhandled TypeError occurred: `TypeError: s.rollNo.toLowerCase is not a function`.
- **Fix Applied:**
  1. In `DataTableView.tsx`, wrapped all searchable field extractions with defensive coercion:
     ```typescript
     const strVal = val === null || val === undefined ? '' : String(val).toLowerCase();
     return strVal.includes(query);
     ```
  2. In `StudentsView.tsx`, converted all multi-attribute search lookups to defensive string coercion:
     ```typescript
     const roll = s.rollNo === null || s.rollNo === undefined ? '' : String(s.rollNo).toLowerCase();
     ```
- **Verification Evidence:** `tests/test-students-directory-regression.ts` passed 3/3 test suites covering undefined, null, numeric roll numbers, and multi-column sorting.

---

### Bug 2: Desktop Server Missing Sync Endpoints & Untruthful Cloud Status
- **Location:** `desktop-server.cjs`
- **Severity:** High (Data Loss Risk & Silent Sync Failure)
- **Root Cause:** When running the packaged Windows desktop application in offline mode, client sync queries to `/api/sync/status` or `/api/v1/sync/status` failed with HTTP 404. Furthermore, the previous UI displayed `Database Sync Engine: ONLINE` even when no internet connection existed.
- **Fix Applied:**
  1. Added dedicated truthful route handlers in `desktop-server.cjs` returning `status: "OFFLINE_STANDALONE"`, `online: false`, and `database: "LOCAL_SQLITE"`.
  2. Implemented strict protection on `/api/v1/sync/push` in desktop mode to reject sync requests with HTTP 503 `DESKTOP_OFFLINE_MODE`, preventing premature outbox purging and ensuring offline edits are durably preserved until real cloud connectivity is restored.
- **Verification Evidence:** `tests/test-desktop-server-endpoints.ts` passed all 7 contract tests.

---

### Bug 3: Fail-Open Permission Checks in `permissionService.ts`
- **Location:** `src/services/permissionService.ts`
- **Severity:** Critical (Authorization Bypass)
- **Root Cause:** The previous implementation defaulted to returning `true` whenever custom store roles were undefined, or when an unlisted role/module was queried. This violated the least-privilege principle, potentially giving unauthorized roles full write access to administrative screens.
- **Fix Applied:**
  1. Rewrote `hasPermission` to implement a strict Fail-Closed model. Unknown roles or unlisted modules return `false` by default.
  2. Declared an authoritative `DEFAULT_ROLE_PERMISSIONS` matrix for all 15 institutional roles.
  3. Added overload support and alias normalization (`'read'` -> `'view'`, `'write'` -> `'create'`, `'update'` -> `'edit'`).
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Tests 1.1 to 1.6) verified fail-closed access for all roles.

---

### Bug 4: Privilege Escalation & Role Hierarchy Violations
- **Location:** `server/routes/identityRoutes.ts`
- **Severity:** Critical (Privilege Escalation)
- **Root Cause:** In user creation (`POST /users`), bulk user import (`POST /users/bulk-commit`), and role updates (`PUT /users/:userId/role`), the backend only validated that the caller had administrative privileges, but did not enforce role hierarchy boundaries. A School Admin or Principal could assign the `Super Admin` role, or an actor could elevate their own privileges.
- **Fix Applied:**
  1. Implemented a numeric `ROLE_HIERARCHY` map (`Super Admin: 100`, `School Admin: 90`, `Principal: 80`, etc.).
  2. Prevented self-role modification: callers cannot edit their own role via administrative APIs.
  3. Restricted assigning `Super Admin` strictly to existing `Super Admin` actors.
  4. Blocked non-Super Admins from creating or updating accounts equal to or higher than their own hierarchy level.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Tests 2.1 to 2.3) passed.

---

### Bug 5: Cross-Tenant Row Overwrite via PostgreSQL Upserts
- **Location:** `server/routes/syncRoutes.ts` & `server/routes/erpRoutes.ts`
- **Severity:** Critical (Cross-Tenant Data Tampering)
- **Root Cause:** Database upserts for `students`, `staff`, `classes`, and `exams` used unconstrained `ON CONFLICT (id) DO UPDATE` clauses. If an attacker or misconfigured client supplied an existing UUID belonging to another institution, PostgreSQL would overwrite the foreign institution's row.
- **Fix Applied:**
  1. Added an upfront tenant ownership verification query:
     ```typescript
     const existing = await client.query('SELECT institution_id FROM {table} WHERE id = $1', [item.id]);
     if (existing.rows.length > 0 && existing.rows[0].institution_id !== user.institutionId) {
       return res.status(403).json({ error: 'Tenant ownership violation', code: 'TENANT_VIOLATION' });
     }
     ```
  2. Appended `WHERE {table}.institution_id = EXCLUDED.institution_id` to all `ON CONFLICT` update clauses.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 3.1) passed.

---

### Bug 6: Missing Student Institution Ownership in Attendance & Fees
- **Location:** `server/routes/erpRoutes.ts`
- **Severity:** High (Unauthorized Cross-Tenant Ledger Alteration)
- **Root Cause:** Endpoints `POST /attendance/mark` and `POST /fees/collect` accepted `student_id` without verifying that the targeted student belonged to the authenticated caller's `user.institutionId`.
- **Fix Applied:**
  1. In `POST /attendance/mark`, added a lookup verifying that `student.institution_id === user.institutionId` before inserting attendance punches.
  2. In `POST /fees/collect`, added student ownership validation before recording fee payments and adjusting balances.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 3.3) passed.

---

### Bug 7: Cross-Tenant Data Leak in Sync Pull & Conflict Queries
- **Location:** `server/routes/syncRoutes.ts`
- **Severity:** Critical (Information Disclosure)
- **Root Cause:** In `GET /pull`, `GET /status`, and `GET /conflicts`, queries utilized fallback filters: `!item.institution_id || item.institution_id === user.institutionId`. If any legacy or null record existed in the database, it was leaked to every requesting institution.
- **Fix Applied:**
  - Removed all null-fallback clauses. Enforced strict scoping: `item.institution_id === user.institutionId` across all sync operations.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 3.2) passed.

---

### Bug 8: Evaluation Password Bypasses & Credentials Leak
- **Location:** `src/services/syncEngine.ts` & `src/components/LoginPage.tsx`
- **Severity:** High (Credential Exposure & Insecure Authentication)
- **Root Cause:**
  1. `syncEngine.ts` contained lines 181-188 attempting to auto-authenticate with hardcoded `Admin@1234` when credentials were missing.
  2. `LoginPage.tsx` contained an automatic substitution exchanging `TeqVerse@2026!` for `Admin@1234` on server 401, and error messages exposed the default Super Admin password hint (`Default Super Admin password is Admin@1234`).
- **Fix Applied:**
  1. Removed hardcoded fallback authentication from `syncEngine.ts`.
  2. Removed password exchange and default password hints from `LoginPage.tsx`.
  3. Bound dynamic version metadata via `APP_VERSION.versionName` rather than static hardcoded strings.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 4.2) and compilation checks passed.

---

### Bug 9: Database Connection String Leak in Diagnostics
- **Location:** `server/routes/erpRoutes.ts`
- **Severity:** Critical (Infrastructure Exposure)
- **Root Cause:** The `GET /diagnostics` administrative endpoint included `connectionString: process.env.DATABASE_URL` in its JSON response, leaking the PostgreSQL host, username, and password.
- **Fix Applied:**
  - Removed `connectionString` from the diagnostics response object. Only non-sensitive status indicators (`connected: true`, `provider: "postgresql"`) are returned.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 4.1) passed.

---

### Bug 10: Missing Biometric Sync Progress Bar & 'Last Sync' Timestamp
- **Location:** `src/views/AttendanceView.tsx`
- **Severity:** Medium (User Experience & Telemetry)
- **Root Cause:** Attendance administrators had no visual feedback indicating whether biometric hardware punches had successfully synchronized to the server, or when the last sync occurred.
- **Fix Applied:**
  1. Added a visual progress bar with standard accessibility attributes (`role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`).
  2. Added persistent storage for `teqverse_biometric_last_sync_timestamp`.
  3. Added human-friendly relative formatting ("Just now", "5m ago") with full ISO datetime tooltip.
  4. Added telemetry indicators for pending biometric outbox punches.
- **Verification Evidence:** `tests/test-biometric-sync-progress.ts` passed 9/9 regression assertions.
