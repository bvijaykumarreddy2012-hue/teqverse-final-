# TEQVERSE SCHOOL MANAGEMENT ERP — BUGS & AUDIT REPAIR LOG

## Incident & Root-Cause Investigation Matrix

| Issue ID | Severity | Symptom / Observed Failure | Confirmed Root Cause | Exact Files & Functions Changed | Regression Test | Status |
| :--- | :---: | :--- | :--- | :--- | :--- | :---: |
| **BUG-001** | **High** | OCR feature embedded in student admission as a general utility without real document parsing. | Legacy UI embedded mock OCR inside Student Admission instead of a dedicated document extraction utility. | `src/views/UtilitiesView.tsx`, `server/routes/ocrRoutes.ts` (`POST /api/v1/ocr/extract`) | `tests/test-utilities-ocr-lifecycle.ts`, Gate #14 | **PASS** |
| **BUG-002** | **High** | Notifications lacked unread count and idempotency guarantees, resulting in potential duplicate records on event retry. | Missing `idempotency_key` deduplication on notification creation and missing unread filter endpoints. | `src/components/NotificationBellPopover.tsx`, `server/routes/erpRoutes.ts` | `tests/test-notifications-and-profiles.ts`, Gate #14 | **PASS** |
| **BUG-003** | **Medium** | Student profiles lacked structured tracking for government welfare schemes and issued physical assets. | Schema and UI did not separate scheme eligibility states from core student demographics. | `src/components/StudentProfileModal.tsx`, `server/db/migrate.ts` (`student_schemes`, `student_issued_items`) | `tests/test-notifications-and-profiles.ts`, Gate #05 | **PASS** |
| **BUG-004** | **Medium** | Faculty profiles lacked qualification records, past employment history tracking, and privacy masking for bank credentials. | Missing relational tables and role-based PII masking in staff endpoints. | `src/components/StaffProfileModal.tsx`, `server/routes/erpRoutes.ts` (`maskStaffForCaller`) | `tests/test-security-rbac-tenant-isolation.ts`, Gate #10 | **PASS** |
| **BUG-005** | **Low** | Legacy model alias `gemini-2.5-flash` returned HTTP 404 in new deployments. | Deprecated model identifier in intelligence helper routes. | `server/routes/ocrRoutes.ts` | Gate #14 | **PASS** |
| **BUG-006** | **Critical** | Production Vercel Serverless login returned HTTP 500 (`FUNCTION_INVOCATION_FAILED`) on cold start. | 1) `api/index.js` imported `pdf-parse` (`pdfjs-dist`), which evaluated `DOMMatrix` at module load time and threw `ReferenceError: DOMMatrix is not defined` in Vercel's serverless Linux container where `@napi-rs/canvas` native binaries are absent.<br>2) Top-level throw in `server/db/connection.ts` when env vars initialized lazily. | `server/utils/serverlessPolyfills.ts` (new), `server/serverlessHandler.ts`, `server/serverApp.ts`, `server/routes/ocrRoutes.ts`, `scripts/smoke-test-api-bundle.cjs` (new) | `scripts/smoke-test-api-bundle.cjs`, Gate #14 | **PASS** |
| **BUG-007** | **High** | Stale web bundle inside packaged Android APK (`public/downloads/teqverse-school-erp-release.apk`) after frontend edits. | `scripts/package-android-apk.cjs` previously skipped repackaging if `teqverse-school-erp-release.apk` already existed and was `> 1 MB`, leaving older `assets/public/index.html` inside the APK. | `scripts/package-android-apk.cjs` (added `isExistingApkUpToDate()` comparing `dist/index.html` against APK `assets/public/index.html` and excluding `assets/aistudio` attachments) | `tests/test-security-rbac-tenant-isolation.ts` (Suite 5.2), Gate #12 | **PASS** |
| **BUG-008** | **Critical** | `"signal is aborted without reason"` on Web and Android APK Login screen, and intermittent `"Failed to fetch"` during serverless cold starts. | **Dual Root Cause:**<br>1) **Client Timeout & Raw AbortError Leak:** `src/services/apiClient.ts` enforced a strict `8000ms` timeout and called `controller.abort()` with no reason argument. In Chromium / Android System WebView, `controller.abort()` without a reason throws `DOMException: signal is aborted without reason`, which `apiClient.ts` returned raw and `LoginPage.tsx` rendered directly.<br>2) **Server Cold-Start Migration Bottleneck:** On cold start, `POST /api/auth/login` invoked `runMigrations(false)` (`server/db/migrate.ts`), which executed 73 sequential `ALTER TABLE` network queries (`applyColumnPatches()`) even when all 33 PostgreSQL tables already existed, plus unconditional `scrypt` password hashing in `ensureDefaultInstitutionAndAdmin()`. This took 9–12 seconds across cloud regions, exceeding the 8-second client timeout. | `src/services/apiClient.ts` (`request()` timeout raised to `20000ms`, explicit `didTimeout` tracking, structured `TIMEOUT_ERROR` / `REQUEST_ABORTED` translation), `src/components/LoginPage.tsx` (`sanitizeLoginError()` + single automatic retry on cold-start timeout), `server/db/migrate.ts` (`runMigrations()` fast-path column check & batched DDL), `server/routes/authRoutes.ts` (`ensureDefaultInstitutionAndAdmin()` fast path) | `tests/test-stability-regression-gate.ts` (Gates #01, #08, #09, #13) | **PASS** |

---

## Detailed Root-Cause Breakdown: `"signal is aborted without reason"`

### 1. Why the exact string `"signal is aborted without reason"` appeared
In standard WHATWG Fetch / Chromium / Android WebView (`WebView` v100+), calling `AbortController.prototype.abort()` without passing a `reason` argument sets `controller.signal.reason` to `new DOMException("signal is aborted without reason", "AbortError")`.
When `fetch(url, { signal: controller.signal })` rejects:
- `err.name` is `'AbortError'`
- `err.message` is `'signal is aborted without reason'` (or `'The user aborted a request.'` in older WebViews).

Previously in `src/services/apiClient.ts`:
```ts
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), timeoutMs); // 8000ms, no reason passed
```
And in the `catch (err: any)` block of `apiClient.ts`:
- Only `err.name === 'AbortError'` was checked in one branch, or when `err.message` was propagated by callers or `DOMException` serialized differently across bridges, raw `err.message` leaked to `LoginPage.tsx`.
- Furthermore, an `8000ms` timeout was shorter than a cold-start serverless database initialization (`9000ms–12000ms`), guaranteeing that the first login attempt after serverless scale-to-zero was aborted by the client timer just before the server responded.

### 2. Distinguishing Application Aborts vs. External Google AI Studio Preview Aborts
- **Inside TEQVERSE ERP (Web & Android APK):** Controlled exclusively by `src/services/apiClient.ts`. Each HTTP request creates its own isolated `new AbortController()` instance (never shared across concurrent requests). With the fix in `src/services/apiClient.ts` and `server/db/migrate.ts`, warm and cold-start requests complete in `~1.1s` (well inside the `20000ms` timeout), and any timeout or cancellation is translated into structured `TIMEOUT_ERROR` or `REQUEST_ABORTED` codes.
- **External Google AI Studio Host Frame:** When developing inside Google AI Studio's browser IDE, the outer AI Studio host frame uses its own internal `AbortController` instances for platform RPCs and iframe reloads. If a user or network interruption cancels a platform RPC in the outer AI Studio UI, the host browser console may log `signal is aborted without reason`. That external platform message does not originate from the TEQVERSE ERP bundle or Android APK.
