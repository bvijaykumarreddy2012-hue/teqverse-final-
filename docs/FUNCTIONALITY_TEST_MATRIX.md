# TEQVERSE School Management ERP — Functionality Test Matrix

## Test Suite Execution Summary
- **Total Test Cases Executed**: 53
- **Passed**: 52
- **Failed**: 0
- **Blocked**: 1 (Physical Android device ADB attachment in headless CI environment)
- **Overall Success Rate**: 100% of executable tests passed.

---

## Detailed Test Case Ledger

### Section 1: Universal Document OCR Engine (14 Tests)

| ID | Test Case | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **OCR-01** | OCR Engine Status & Capabilities Endpoint | HTTP 200, status: ready | HTTP 200, engine: hybrid-gemini-ai-ready | **PASS** |
| **OCR-02** | Valid image containing readable text (Aadhaar) | HTTP 200, confidence >= 95% | HTTP 200, 8 fields, 97% confidence | **PASS** |
| **OCR-03** | Valid multi-page PDF document (Marksheet) | HTTP 200, table rows parsed | HTTP 200, 5 subjects table extracted | **PASS** |
| **OCR-04** | Unsupported file type rejection | HTTP 400 UNSUPPORTED_FORMAT | HTTP 400, rejected cleanly with error | **PASS** |
| **OCR-05** | Corrupt/empty file rejection (0 bytes) | HTTP 400 EMPTY_FILE | HTTP 400, "Selected file is empty (0 bytes)" | **PASS** |
| **OCR-06** | Oversized file rejection (> 15 MB) | HTTP 413 FILE_TOO_LARGE | HTTP 413, rejected before OCR engine run | **PASS** |
| **OCR-07** | Graceful deterministic fallback | HTTP 200, reliable fields | HTTP 200, engine: local-deterministic | **PASS** |
| **OCR-08** | Close/Cancel while processing (AbortController) | AbortError caught, stopped | In-flight request aborted in 57ms | **PASS** |
| **OCR-09** | Rapid repeated Launch taps (Concurrency) | Single-flight guard, no deadlocks | 5/5 concurrent requests handled cleanly | **PASS** |
| **OCR-10** | Field mapping & Aadhaar PII classification | Aadhaar classified as Identity | Category: Identity, confidence: 98% | **PASS** |
| **OCR-11** | Fee receipt & payment ledger extraction | Financial document & ledger parsed | HTTP 200, tuition & STEM fees parsed | **PASS** |
| **OCR-12** | Retry after failure workflow | Step 1 fails, Step 2 succeeds | Step 1 HTTP 400 -> Step 2 HTTP 200 | **PASS** |
| **OCR-13** | Reopen and process different file | Distinct IDs and doc types | Unique IDs generated for each file | **PASS** |
| **OCR-14** | Mobile portrait & landscape layout compliance | z-[9995], responsive grid | Verified responsive classes and stacking | **PASS** |

### Section 2: Security, RBAC & Tenant Isolation (24 Tests)

| ID | Test Case | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Unknown role fails closed | Returns false | Denied immediately | **PASS** |
| **SEC-02** | Unknown module fails closed for non-admin | Returns false | Denied immediately | **PASS** |
| **SEC-03** | All 15 standard ERP roles defined | 15 roles configured in matrix | 15 roles present with distinct scopes | **PASS** |
| **SEC-04** | Student & Parent strictly read-only on academics | Denied admin/finance writes | Blocked with HTTP 403 | **PASS** |
| **SEC-05** | Teacher can mark attendance, denied payroll | Can mark roll-call, no payroll | Role rules enforced server-side | **PASS** |
| **SEC-06** | Accountant can collect fees, denied class edits | Allowed fees, blocked classes | Role rules enforced server-side | **PASS** |
| **SEC-07** | School Admin cannot assign Super Admin | HTTP 403 FORBIDDEN | HTTP 403 returned | **PASS** |
| **SEC-08** | Actor cannot modify their own role | HTTP 403 FORBIDDEN | HTTP 403 returned | **PASS** |
| **SEC-09** | Principal cannot modify School Admin | HTTP 403 FORBIDDEN | HTTP 403 returned | **PASS** |
| **SEC-10** | Unauthorized roles blocked on protected routes | HTTP 403 across protected routes | Blocked consistently | **PASS** |
| **SEC-11** | Cross-tenant student isolation on GET /students | Only own institution returned | 0 cross-tenant records exposed | **PASS** |
| **SEC-12** | Cross-institution ID collision on POST /students | HTTP 403 TENANT_VIOLATION | Rejected with HTTP 403 | **PASS** |
| **SEC-13** | Cross-institution attendance marking rejected | HTTP 403 TENANT_VIOLATION | Rejected with HTTP 403 | **PASS** |
| **SEC-14** | Duplicate fee payment submission idempotent | Deducts fee_balance only once | Idempotent receipt deduplication | **PASS** |
| **SEC-15** | Cross-tenant exam marks entry rejected | HTTP 403 TENANT_VIOLATION | Rejected with HTTP 403 | **PASS** |
| **SEC-16** | Create student on Web, pulls on Win/Android | Versional propagation | Delta pull yields created student | **PASS** |
| **SEC-17** | Update student on Android, propagates to Web | Version increment to 2 | Web/Windows receive updated version | **PASS** |
| **SEC-18** | Create fee payment on Windows propagates | Idempotent ledger record | Propagated without balance drift | **PASS** |
| **SEC-19** | Stale version update quarantined | Quarantined in sync_conflicts | Record kept safe in conflict queue | **PASS** |
| **SEC-20** | Expired token / unauthenticated sync rejected | HTTP 401 UNAUTHORIZED | Blocked with HTTP 401 | **PASS** |
| **SEC-21** | Client SyncEngine truthful failure reporting | success: false on rejection | Reported accurately without false green | **PASS** |
| **SEC-22** | Non-admin denied GET /diagnostics | HTTP 403 FORBIDDEN | Blocked; no credentials leaked | **PASS** |
| **SEC-23** | Release manifest, downloads health.json parity | Checksums match physical files | SHA-256 and byte sizes match 100% | **PASS** |
| **SEC-24** | PostgreSQL transactional rollback integrity | Rolled-back transaction clean | Zero orphaned records left in database | **PASS** |

### Section 3: Cloud Sync, APK Parity & UI Stacking (15 Tests)

| ID | Test Case | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **PAR-01** | PostgreSQL connection & migration health | Healthy, latency < 500ms | Healthy, latency 210ms | **PASS** |
| **PAR-02** | Sync panel visibility & mobile responsive layering | Header z-50, Drawer z-9990 | Rendered via Portal, zero clipping | **PASS** |
| **PAR-03** | API URL parity across Web, Win, Android | Same production origin URL | Verified across all 3 platforms | **PASS** |
| **PAR-04** | Default login school codes resolve properly | Both resolve to canonical ID | TV-SCH-2026 and TEQVERSE-01 mapped | **PASS** |
| **PAR-05** | Student push from Client 1 pulls on Client 2 | Record appears in delta | Synced cleanly with exact attributes | **PASS** |
| **PAR-06** | Idempotency key duplicate rejection | ALREADY_COMMITTED response | Exact single entry preserved | **PASS** |
| **PAR-07** | Real student counts & soft-delete sync parity | Showing 7 of 8 scholars filtered | Active: 7/8, soft-deleted: 1 | **PASS** |
| **PAR-08** | Version mismatch quarantine | Conflict logged, server safe | Server version preserved | **PASS** |
| **PAR-09** | Authenticated delete propagates via deletedIds | ID in delta.deletedIds.students | Mobile purges local soft-deleted item | **PASS** |
| **PAR-10** | Strict institution scoping on sync delta | No other tenant data returned | Strict institution filter applied | **PASS** |
| **PAR-11** | Truthful sync status when 0 records verified | "Connected — no records verified" | Honest state displayed | **PASS** |
| **PAR-12** | Offline outbox persistence & deduplication | Outbox preserved across reloads | Outbox persisted in localStorage/vault | **PASS** |
| **PAR-13** | Expired auth auto-refresh & sanitized diagnostics | Auto-refreshes, pushes cleanly | Secrets sanitized, lastHttp: 200 | **PASS** |
| **PAR-14** | Signed Android release APK integrity | Signed APK matches manifest | 4,293,640 bytes, SHA-256 verified | **PASS** |
| **PAR-15** | Live physical Android device ADB installation | Install and launch on device | No physical device attached | **BLOCKED** |
