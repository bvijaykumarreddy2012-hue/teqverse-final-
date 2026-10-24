# TEQVERSE School Management ERP — Confirmed Defects & Fixes Log

**Document Reference:** `docs/BUGS_AND_FIXES.md`  
**Execution Date:** 2026-10-24  
**Phase:** Phase 2 Complete Verification & Defect Remediation  
**Status:** All 20 Confirmed Defects (10 Phase 1 + 10 Phase 2 Audit Findings) Remediated and Verified via Real HTTP & PostgreSQL Automated Regression Tests  

---

## 1. Phase 1 Claim Verification & Discrepancy Audit

Before implementing Phase 2 fixes, every claim from the Phase 1 summary was audited against the working tree, packaged artifacts, and test assertions:

| Phase 1 Claim | Actual Verification Finding | Action Taken in Phase 2 |
|---|---|---|
| `tests/test-security-rbac-tenant-isolation.ts` tested 14 real security behaviors | **Discrepancy Found:** Suites 2, 3, and 4 in Phase 1 only asserted in-memory mock variables or inspected source text strings (`fs.readFileSync`) without invoking any Express routes, middleware, or PostgreSQL queries. | Rewrote `tests/test-security-rbac-tenant-isolation.ts` into a **24-test real HTTP + rolled-back PostgreSQL** suite (`http.createServer(app)` + real `pg` transaction rollback). |
| All 15 roles defined in `DEFAULT_ROLE_PERMISSIONS` (`src/services/permissionService.ts`) | **Discrepancy Found:** Only 12 roles were present; `'Driver'`, `'Hostel Warden'`, and `'Administrative Officer'` from `UserRole` were missing, and `server/middleware/auth.ts` maintained a separate 8-role `ROLE_PERMISSIONS` table that omitted `'School Admin'` from `requireRole`/`requirePermission` super-admin checks. | Added `'Driver'`, `'Hostel Warden'`, `'Administrative Officer'`, and `'Admin'` to `DEFAULT_ROLE_PERMISSIONS` and unified `server/middleware/auth.ts` to import `DEFAULT_ROLE_PERMISSIONS` directly. |
| Release manifest and APK size claims (`release.apk` reported as 8.3 MB / 4.1 MB in docs, manifest SHA mismatch for `v1.0.1.zip`) | **Discrepancy Found:** Actual `teqverse-school-erp-release.apk` is `4,445,076` bytes (`4.24 MB`, SHA-256 `0835eeb306c5e11a61e215c7baf1d95c69ba487fe4323b8dfc469630262154f9`). `public/release-manifest.json` and `public/downloads/health.json` had stale size/SHA for `TEQVERSE_School_ERP_v1.0.1_Windows_x64.zip` (`6,767,138` bytes, SHA-256 `2e1e8701efd1abf119b3d7fe5468510a3d8c94acdfa56417de03f22c82c89ca2`). Also `scripts/package-android-apk.cjs` risked overwriting the signed APK during `npm run build`. | Reconciled `public/release-manifest.json`, `public/downloads/health.json`, and all documentation with exact byte counts and SHA-256 digests; hardened `scripts/package-android-apk.cjs` to preserve the valid signed APK. |
| `npm run test:integrity` script | **Discrepancy Found:** Referenced non-existent `src/tests/integrity.test.ts` (Exit Code `1`). | Updated `package.json` `"test:integrity"` to execute the real security, null-safety, and student directory regression suites (Exit Code `0`). |

---

## 2. Master Defect Summary (Phase 1 + Phase 2)

| Bug ID | Component | Severity | Description | Status | Verification Test Suite |
|---|---|---|---|---|---|
| `BUG-01` | `src/components/DataTableView.tsx` & `StudentsView.tsx` | High | Runtime crash calling `.toLowerCase()` on undefined or numeric `rollNo` | `PASS` | `tests/test-students-directory-regression.ts` |
| `BUG-02` | `desktop-server.cjs` | High | 404 on `/api/sync/status`, untruthful claims of cloud health in standalone mode | `PASS` | `tests/test-desktop-server-endpoints.ts` |
| `BUG-03` | `src/services/permissionService.ts` | Critical | Fail-open RBAC vulnerability returning `true` for unknown roles/modules | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-04` | `server/routes/identityRoutes.ts` | Critical | Privilege escalation & unauthorized Super Admin role assignment | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-05` | `server/routes/syncRoutes.ts` & `erpRoutes.ts` | Critical | Cross-tenant row overwrite on ID collision during PostgreSQL `ON CONFLICT` | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-06` | `server/routes/erpRoutes.ts` | High | Missing student institution ownership check in attendance & fees | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-07` | `server/routes/syncRoutes.ts` & `server/db/connection.ts` | Critical | Cross-tenant data leak via fallback `!item.institution_id \|\|` queries | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-08` | `src/services/syncEngine.ts` & `LoginPage.tsx` | High | Hardcoded `Admin@1234` evaluation bypasses and password leak in UI | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-09` | `server/routes/erpRoutes.ts` | Critical | Unauthenticated `GET /diagnostics` & database fingerprint exposure | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-10` | `src/views/AttendanceView.tsx` | Medium | Missing biometric sync progress bar and 'Last Sync' timestamp | `PASS` | `tests/test-biometric-sync-progress.ts` |
| `BUG-11` | `src/services/permissionService.ts` & `server/middleware/auth.ts` | High | Split RBAC matrix missing `Driver`, `Hostel Warden`, `Administrative Officer` and rejecting `School Admin` on server routes | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-12` | `server/routes/identityRoutes.ts` | High | Principal could suspend/modify `School Admin` or `Super Admin` via `PUT /users/:userId/status` | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-13` | `server/routes/erpRoutes.ts` | High | Missing RBAC middleware and cross-tenant ID collision checks on `staff`, `classes`, `exams`, and `exam-marks` | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-14` | `server/routes/erpRoutes.ts` | Medium | `POST /api/v1/fees/collect` lacked receipt-level idempotency deduplication on network retry | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-15` | `server/routes/syncRoutes.ts` | Critical | `POST /api/v1/sync/push` in LocalPersistence mode failed to mirror committed records into entity collections (`students`, `fee_payments`, etc.) or block cross-tenant IDs | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-16` | `server/routes/syncRoutes.ts` | High | `POST /api/v1/sync/conflicts/:id/resolve` allowed cross-tenant conflict resolution without tenant filter and ignored `APPLY_LOCAL` payload | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-17` | `src/services/syncEngine.ts` | High | `triggerSync()` reported `success: true` when conflicts/rejections occurred and updated `lastSyncTimestamp` even when `GET /pull` failed | `PASS` | `tests/test-security-rbac-tenant-isolation.ts` |
| `BUG-18` | `src/views/MeetingsView.tsx`, `LibraryView.tsx`, `UserRolesView.tsx`, `FeesView.tsx` | Medium | Unprotected `.toLowerCase()` calls on optional `m.title`, `b.author`, `u.name`, and `f.studentId` | `PASS` | `tests/test-null-safety-regression.ts` |
| `BUG-19` | `scripts/package-android-apk.cjs`, `public/release-manifest.json`, `public/downloads/health.json` | High | Build script overwrote signed APK with synthetic placeholder; manifest SHA-256 mismatch on Windows v1.0.1 ZIP | `PASS` | `npm run build` + `sha256sum` check |
| `BUG-20` | `package.json` | Medium | `npm run test:integrity` failed with `ERR_MODULE_NOT_FOUND` (`src/tests/integrity.test.ts`) | `PASS` | `npm run test:integrity` |

---

## 3. Detailed Phase 2 Root Cause Analysis & Code Corrections

### Bug 11: Split RBAC Matrix & Missing Roles (`permissionService.ts` & `server/middleware/auth.ts`)
- **Location:** `src/services/permissionService.ts` (lines 20–120) & `server/middleware/auth.ts` (lines 76–135)
- **Severity:** High (RBAC Inconsistency)
- **Root Cause:** `UserRole` defines 15 distinct roles, but `DEFAULT_ROLE_PERMISSIONS` omitted `'Driver'`, `'Hostel Warden'`, and `'Administrative Officer'`. Meanwhile, `server/middleware/auth.ts` used a hardcoded 8-role `ROLE_PERMISSIONS` dictionary and only granted full wildcard bypass to `'Super Admin'` and `'Admin'`, causing `'School Admin'` accounts to receive unexpected 403 errors on permission-guarded routes.
- **Fix Applied:**
  1. Added explicit least-privilege entries for `'Driver'`, `'Hostel Warden'`, `'Administrative Officer'`, and `'Admin'` to `DEFAULT_ROLE_PERMISSIONS` in `src/services/permissionService.ts`.
  2. Imported `DEFAULT_ROLE_PERMISSIONS` in `server/middleware/auth.ts` and aligned `requireRole` / `requirePermission` so `'Super Admin'`, `'School Admin'`, and `'Admin'` are consistently recognized.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Suite 1: Tests 1.1–1.6).

### Bug 12: Role Hierarchy Bypass on User Status Modification (`server/routes/identityRoutes.ts`)
- **Location:** `server/routes/identityRoutes.ts` (lines 296–365)
- **Severity:** High (Privilege Escalation / Denial of Service against Super Admin)
- **Root Cause:** `PUT /api/v1/identity/users/:userId/status` verified that the target user belonged to the same institution, but did not check `ROLE_HIERARCHY` or prevent self-suspension. A `Principal` (hierarchy 80) could suspend a `School Admin` (90) or `Super Admin` (100).
- **Fix Applied:**
  1. Blocked self-status modification (`403 FORBIDDEN_SELF_MODIFICATION`).
  2. Enforced `ROLE_HIERARCHY` checks (`actorLevel <= targetLevel` returns `403 FORBIDDEN_TARGET_ROLE` for non-Super Admins) on both `PUT /users/:userId/status` and `PUT /users/:userId/role`.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Suite 2: Tests 2.4–2.5).

### Bug 13: Missing RBAC & Cross-Tenant ID Collision Checks on ERP Routes (`server/routes/erpRoutes.ts`)
- **Location:** `server/routes/erpRoutes.ts` (lines 38–620)
- **Severity:** High (Cross-Tenant Tampering & Unauthorized Mutation)
- **Root Cause:**
  1. `GET /api/v1/diagnostics` was accessible without `requireRole('Super Admin', 'School Admin', 'Admin', 'Principal')` and exposed `safeDbFingerprint`.
  2. `POST /staff`, `POST /classes`, `POST /exams`, and `POST /exam-marks` lacked cross-tenant ID collision checks in `LocalPersistence` mode and missed `requirePermission` middleware on several endpoints.
  3. `GET /api/v1/students` in `LocalPersistence` mode returned raw snake_case rows instead of running `mapPgStudentToClient`.
- **Fix Applied:**
  1. Restricted `GET /api/v1/diagnostics` to administrative roles and stripped `safeDbFingerprint`.
  2. Added `requirePermission` guards across students, staff, classes, attendance, fees, exams, and exam-marks endpoints.
  3. Added explicit cross-tenant ID collision checks (`403 TENANT_VIOLATION`) across `POST /students`, `POST /staff`, `POST /classes`, `POST /exams`, and student/exam ownership checks (`403 TENANT_OR_INTEGRITY_VIOLATION`) on `POST /exam-marks`.
  4. Normalized `GET /api/v1/students` in `LocalPersistence` mode using `mapPgStudentToClient` (including `feeBalance`).
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Suites 2, 3, and 4).

### Bug 14: Duplicate Fee Ledger Entries on Repeated Receipt Submission (`server/routes/erpRoutes.ts`)
- **Location:** `server/routes/erpRoutes.ts` (`POST /api/v1/fees/collect`)
- **Severity:** Medium (Financial Ledger Integrity)
- **Root Cause:** Retrying a fee collection request with the same `receiptNo`/`receipt_no` within the same institution created duplicate fee payment rows and double-deducted the student's fee balance.
- **Fix Applied:** Added an idempotent lookup by `(receipt_no, institution_id)` before inserting into `fee_payments`. If the receipt already exists for that tenant, the server returns HTTP 200 with `duplicateSkipped: true, idempotentReplay: true` without double-deducting the student balance.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 4.4).

### Bug 15: Sync Push Local Mirroring & Tenant Ownership Enforcement (`server/routes/syncRoutes.ts`)
- **Location:** `server/routes/syncRoutes.ts` (`POST /api/v1/sync/push`)
- **Severity:** Critical (Cross-Platform Sync Completeness & Tenant Isolation)
- **Root Cause:** When running in `LocalPersistence` mode (or hybrid fallback), `POST /api/v1/sync/push` recorded operations in `applied_sync_operations` and `sync_events`, but did not mirror committed `CREATE`, `UPDATE`, and `DELETE` mutations into `state.students`, `state.staff`, `state.classes`, `state.exams`, `state.exam_marks`, `state.student_attendance`, or `state.fee_payments`. Furthermore, cross-tenant ID collisions and foreign `studentId` references in local mode were not rejected before commit.
- **Fix Applied:**
  1. Added cross-tenant primary key collision checks (`TENANT_VIOLATION`) and foreign key ownership checks for `studentId`/`examId` (`TENANT_OR_INTEGRITY_VIOLATION`) in both PostgreSQL and LocalPersistence modes.
  2. Added receipt deduplication for `fees` push mutations and mirrored all committed `CREATE`, `UPDATE`, and `DELETE` operations into the corresponding entity collections.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Suite 5: Tests 5.1–5.4).

### Bug 16: Cross-Tenant Conflict Resolution & `APPLY_LOCAL` Handling (`server/routes/syncRoutes.ts`)
- **Location:** `server/routes/syncRoutes.ts` (`POST /api/v1/sync/conflicts/:id/resolve`)
- **Severity:** High (Tenant Isolation & Conflict Recovery)
- **Root Cause:** Conflict lookup by `:id` did not filter by `institution_id === user.institutionId` in `LocalPersistence` mode, allowing a user from Institution Beta to resolve a conflict belonging to Institution Alpha. Additionally, resolving with `APPLY_LOCAL` marked the conflict resolved without applying `local_version` to the target entity collection.
- **Fix Applied:** Scoped conflict resolution strictly to `c.id === id && c.institution_id === user.institutionId` (returning `404 NOT_FOUND` otherwise) and applied `conflict.local_version` to the target entity table when `resolution === 'APPLY_LOCAL'`.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 5.5).

### Bug 17: Untruthful Client Sync Success & Premature `lastSyncTimestamp` Advancement (`src/services/syncEngine.ts`)
- **Location:** `src/services/syncEngine.ts` (`triggerSync`, `getStatus`, `resolveConflict`)
- **Severity:** High (Sync State Integrity)
- **Root Cause:**
  1. `triggerSync()` updated `this.lastSyncTimestamp` even when `GET /api/v1/sync/pull` returned an HTTP error (e.g., 401 or 500), causing the client to miss delta updates after re-authenticating.
  2. `triggerSync()` returned `success: !pushFailed` even when `conflictCount > 0` or `rejectedCount > 0`.
  3. Quarantined conflicts could be pushed repeatedly into `this.conflicts` without deduplication by ID.
- **Fix Applied:**
  1. `this.lastSyncTimestamp` is only updated when `pullResponse.ok` is true and no push/conflict/rejection failures occurred.
  2. `triggerSync()` returns `success: !pushFailed && conflictCount === 0 && rejectedCount === 0 && pullSucceeded`.
  3. Added deduplication for `this.conflicts`, exposed `failedCount` in `getStatus()`, and removed resolved conflict items from `this.outbox` in `resolveConflict()`.
- **Verification Evidence:** `tests/test-security-rbac-tenant-isolation.ts` (Test 5.6).

### Bug 18: Frontend Null-Safety Guards in Search Filters
- **Location:** `src/views/MeetingsView.tsx`, `src/views/LibraryView.tsx`, `src/views/UserRolesView.tsx`, `src/views/FeesView.tsx`
- **Severity:** Medium (UI Crash Prevention)
- **Root Cause:** Direct `.toLowerCase()` calls on `m.title`, `m.organizer`, `b.title`, `b.author`, `u.name`, `u.email`, and `f.studentId` could throw a `TypeError` if partial records were synced or imported.
- **Fix Applied:** Wrapped all searchable properties in `(field || '').toString().toLowerCase()` across all four views.
- **Verification Evidence:** `tests/test-null-safety-regression.ts` (9/9 assertions passed).

### Bug 21: PostgreSQL `users` Schema Column Missing (`student_id`, `is_active`)
- **Location:** `server/db/migrate.ts` & `server/routes/identityRoutes.ts`
- **Severity:** High (Database Persistence & Account Auto-Provisioning)
- **Root Cause:** In PostgreSQL, the `users` table lacked `student_id` and `is_active` columns. Auto-provisioning queries inserting parent accounts failed with `column "student_id" does not exist`, leaving records only in local memory.
- **Fix Applied:** Added `ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id VARCHAR(64)` and `is_active BOOLEAN DEFAULT TRUE`, and added runtime column patch migration in `migrate.ts`.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Tests P3-01 & P3-02).

### Bug 22: Multi-Identifier Login Missing Ambiguity Detection
- **Location:** `server/routes/authRoutes.ts` (`POST /api/auth/login`)
- **Severity:** High (Authentication & Identity Security)
- **Root Cause:** Login endpoint only inspected `username` and `password`, failing on phone-number login or shared mobile numbers between parents and children.
- **Fix Applied:** Integrated `parseLoginIdentifier()` and `normalizeMobileNumber()`. Enabled canonical mobile lookup in PostgreSQL and added `HTTP 409 AMBIGUOUS_IDENTITY` when multiple accounts in an institution share the same mobile number.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Tests P4-04 to P4-08).

### Bug 23: Student User Record Missing Contact Phone on Provisioning
- **Location:** `server/routes/erpRoutes.ts` (Student creation handler)
- **Severity:** Medium (Identity Normalization)
- **Root Cause:** Student auto-provisioning passed `phone: ''`, causing mobile logins for shared family numbers to identify only the parent account and bypass ambiguity detection.
- **Fix Applied:** Student user creation inherits `studentData.phone || parentPhone || ''`.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Test P4-07).

### Bug 24: Permission Gate Blocking Parent/Student from Guardian Check
- **Location:** `src/services/permissionService.ts`
- **Severity:** High (RBAC False Positive)
- **Root Cause:** `DEFAULT_ROLE_PERMISSIONS` lacked `students: ['view']` for `Student` and `Parent` roles, causing `requirePermission('students', 'view')` on `GET /api/v1/students/:id` to reject guardians with `403 FORBIDDEN_ACTION` before guardian ownership could be evaluated.
- **Fix Applied:** Granted `students: ['view']` to `Student` and `Parent` roles, allowing the downstream ownership validator to grant access to linked children and reject unrelated students with `403 FORBIDDEN_NOT_GUARDIAN`.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Test P3-04).

### Bug 25: PostgreSQL Inconsistent Parameter Type Deduction in Document Vault
- **Location:** `server/routes/documentRoutes.ts` (`POST /api/v1/documents/upload`)
- **Severity:** High (Database Query Error)
- **Root Cause:** Reusing parameter `$6` in `INSERT INTO documents (..., entity_id) VALUES (..., $6, ..., COALESCE($6, ''))` caused PostgreSQL query planner error `inconsistent types deduced for parameter $6`.
- **Fix Applied:** Refactored query to use 21 distinct, unambiguously typed parameters `$1` through `$21`.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Tests P5-01 to P5-05).

### Bug 26: `meeting_participants.id` Exceeding `VARCHAR(64)` Column Limit
- **Location:** `server/routes/meetingRoutes.ts` (Join endpoint)
- **Severity:** High (Live Class Attendance Persistence)
- **Root Cause:** Generating ID as `mp-${meeting.id}-${user.id}` resulted in an 86-character string, violating the `VARCHAR(64)` constraint in PostgreSQL.
- **Fix Applied:** Hashed composite identifier using SHA-256 slice (`mp-${crypto.createHash('sha256').update(...).digest('hex').slice(0, 32)}`), producing an idempotent, deterministic 35-character string.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Tests P6-03 & P6-05).

### Bug 27: Meeting Student Class Eligibility Lookup Missing `linked_entity_id`
- **Location:** `server/routes/meetingRoutes.ts` (`getCallerStudents`)
- **Severity:** High (Virtual Classroom Join Authorization)
- **Root Cause:** `getCallerStudents()` only checked `student_id`, but student users had their student profile ID stored in `linked_entity_id`. This caused class-eligibility checks to fail with `403 FORBIDDEN_CLASS_MISMATCH` for enrolled students.
- **Fix Applied:** Updated `getCallerStudents()` to check `student_id`, `linked_entity_id`, and `linkedEntityId`. Also ensured `student_id` is populated on student user creation.
- **Verification Evidence:** `tests/test-master-provisioning-username-docs-meetings.ts` (Test P6-03).

### Bug 28: Missing `delete` Method Alias on `ApiClient` & Missing Import in `UserRolesView`
- **Location:** `src/services/apiClient.ts` & `src/views/UserRolesView.tsx`
- **Severity:** Medium (Compilation & Typing)
- **Root Cause:** `ApiClient` defined `del` but not `delete`. `UserRolesView.tsx` referenced `validateUsername` without importing it.
- **Fix Applied:** Added `public async delete<T = any>(endpoint: string): Promise<ApiResponse<T>> { return this.del<T>(endpoint); }` to `ApiClient`. Imported `validateUsername` and referenced `check.error` in `UserRolesView.tsx`.
- **Verification Evidence:** `compile_applet` and `npm run lint` exited 0 with zero errors.

### Bug 29: PostgreSQL Migration Bootstrap Skipping New Tables on Existing Databases
- **Location:** `server/db/migrate.ts` (`runMigrations` & `applyColumnPatches`)
- **Severity:** High (Database Schema Migration)
- **Root Cause:** `runMigrations()` checked `SELECT to_regclass('public.users')` and skipped `COMPLETE_SCHEMA_DDL` when `users` already existed, preventing newly added tables (`service_requests`, `request_replies`, `document_requests`, `in_app_notifications`, `device_tokens`, `payroll_records`, `staff_attendance`, `staff_leaves`) from being created on pre-existing PostgreSQL instances.
- **Fix Applied:** Added `NEW_TABLE_DDLS` inside `applyColumnPatches()` and verified `to_regclass('public.service_requests')` so all 33 PostgreSQL tables and indexes are guaranteed to exist on both fresh and pre-existing databases.
- **Verification Evidence:** `tests/test-communication-requests-payroll-notifications.ts` (`[Migrations] Verified all 33 PostgreSQL tables and constraints`).

### Bug 30: `POST /api/v1/fees/collect` PostgreSQL Idempotency Order & Negative Amount Validation
- **Location:** `server/routes/erpRoutes.ts` (`POST /api/v1/fees/collect`)
- **Severity:** High (Financial Ledger Integrity & Notification Accuracy)
- **Root Cause:** In PostgreSQL mode, `POST /api/v1/fees/collect` executed the `INSERT INTO fee_payments` and `UPDATE students SET fee_balance` transaction before checking whether `receipt_no` already existed in `state.fee_payments`, and did not reject negative/zero `amountPaid`.
- **Fix Applied:** Added upfront positive `amountPaid` validation (`HTTP 400 INVALID_PAYMENT_AMOUNT`), queried PostgreSQL `fee_payments` by `(institution_id, id, receipt_no)` before running any transaction, verified cross-tenant student ownership in both engines (`HTTP 403 TENANT_VIOLATION`), and triggered durable fee notifications only after transaction `COMMIT`.
- **Verification Evidence:** `tests/test-communication-requests-payroll-notifications.ts` (Tests `WF-09` & `WF-10`) and `tests/test-security-rbac-tenant-isolation.ts`.

### Bug 31: `GET /api/v1/sync/pull?since=0` PostgreSQL Timestamp Out-of-Range Error
- **Location:** `server/routes/syncRoutes.ts` (`GET /api/v1/sync/pull`)
- **Severity:** High (Cross-Platform Initial Sync Pull)
- **Root Cause:** Passing `?since=0` caused `req.query.since` (`"0"`) to be passed directly to PostgreSQL `updated_at > $2`, throwing `date/time field value out of range: "0"`.
- **Fix Applied:** Normalized `req.query.since` so `"0"` or numeric epoch milliseconds convert cleanly to valid ISO timestamps (`new Date(0).toISOString()`), and included `serviceRequests`, `documentRequests`, and `payrollRecords` in the sync pull payload.
- **Verification Evidence:** `tests/test-communication-requests-payroll-notifications.ts` (`WF-18`).


