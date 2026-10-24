# TEQVERSE SCHOOL MANAGEMENT ERP — PERMANENT REGRESSION TEST PLAN

## 1. Automated Regression Gate Overview

To prevent the cycle where fixing one defect introduces regressions in Web, Android APK, Serverless API, or Cloud Synchronization, TEQVERSE ERP enforces an automated pre-release verification gate.

### Primary Command
```bash
npm run test:integrity
```
This command executes four automated test suites sequentially:
1. `tsx tests/test-stability-regression-gate.ts` (14-Point Stability & Regression Gate)
2. `tsx tests/test-security-rbac-tenant-isolation.ts` (24-Point HTTP Security, 15-Role RBAC, Multi-Tenant Isolation & APK Parity Suite)
3. `tsx tests/test-null-safety-regression.ts` (Null-Safety & Legacy Payload Normalization Suite)
4. `tsx tests/test-students-directory-regression.ts` (Student Directory, Filtering & Lifecycle Regression Suite)

---

## 2. The 14-Point Stability & Regression Gate (`tests/test-stability-regression-gate.ts`)

| Gate # | Workflow / Requirement | Verification Method | Expected Outcome |Current Result |
| :---: | :--- | :--- | :--- | :---: |
| **01** | Valid Login Authentication | `POST /api/auth/login` with valid admin credentials & institution code `TV-SCH-2026` | HTTP 200, valid JWT `token`, `user.username === 'admin'` | **PASS** |
| **02** | Invalid Credentials Rejection | `POST /api/auth/login` with wrong password | HTTP 401, structured error message, no token issued | **PASS** |
| **03** | Session Persistence & Profile Access | `GET /api/auth/me` with `Authorization: Bearer <token>` | HTTP 200, matching user profile and `institutionId` | **PASS** |
| **04** | Dashboard Data Loading | Parallel `GET` to `/api/health`, `/api/v1/students`, `/api/v1/staff`, `/api/v1/fees`, `/api/v1/attendance` | All endpoints return HTTP 200 with valid array payloads | **PASS** |
| **05** | Student & Staff CRUD Lifecycle | Authorized `POST /api/v1/students`, `PUT /api/v1/students/:id`, `DELETE /api/v1/students/:id` | HTTP 200/201 across create, update, and soft-delete | **PASS** |
| **06** | Document Upload, Storage & Download | `POST /api/v1/documents/upload` (PDF with magic-byte validation) + `GET /api/v1/documents/:id/download` | HTTP 201 on upload, HTTP 200 on download, matching `X-Document-SHA256` checksum | **PASS** |
| **07** | Concurrent Sync & Safe Retry | Parallel `POST /api/v1/sync/push` with identical `idempotencyKey` + `GET /api/v1/sync/pull` | HTTP 200, zero duplicate records created, valid delta cursor returned | **PASS** |
| **08** | Independent `AbortController` Scopes | Launch Request A and Request B concurrently; call `controllerA.abort()` immediately | Request A returns `REQUEST_ABORTED`; Request B completes with HTTP 200 | **PASS** |
| **09** | Timeout & Abort Sanitization | Test pre-aborted signal and simulated slow endpoint exceeding `timeoutMs` | Returns `REQUEST_ABORTED` / `TIMEOUT_ERROR`; never leaks `"signal is aborted without reason"` | **PASS** |
| **10** | 15-Role RBAC & Tenant Isolation | Student role `POST /api/v1/students`; `INST-BETA` admin downloading `INST-ALPHA` document | Both blocked with HTTP 403 Forbidden | **PASS** |
| **11** | Android Production API Configuration | Inspect `capacitor.config.ts` and `APP_VERSION.productionOrigin` | `appId === 'in.teqverse.erp'`, `androidScheme === 'https'`, origin `https://teqverse-school-management-software.vercel.app` | **PASS** |
| **12** | Build & Android APK Asset Parity | Compare `dist/index.html` with `assets/public/index.html` inside `public/downloads/teqverse-school-erp-release.apk` and verify SHA-256 against `public/release-manifest.json` | 100% byte-for-byte HTML/asset hash match and verified SHA-256 checksum | **PASS** |
| **13** | PostgreSQL Migration Speed & Idempotency | Execute `runMigrations(false)` against live PostgreSQL schema | Completes in `< 3000ms` (`~1.1s` actual) without running 73 redundant `ALTER TABLE` round-trips | **PASS** |
| **14** | Notifications, Payroll, OCR & Polyfills | `GET /api/v1/notifications`, `GET /api/v1/payroll`, `POST /api/v1/ocr/extract`, and check `globalThis.DOMMatrix` + `api/index.js` | HTTP 200 on notifications/payroll, HTTP 400 validation on empty OCR, `DOMMatrix` defined | **PASS** |

---

## 3. Serverless Bundle Isolation Smoke Gate (`scripts/smoke-test-api-bundle.cjs`)

Every execution of `npm run build:api` or `npm run build` copies `api/index.js` into an isolated `/tmp/teqverse-api-smoke-*` directory (with no `node_modules` access) and boots a real Node.js process that invokes:
1. `GET /api/health`
2. `POST /api/auth/login`

If `api/index.js` has any missing externalized CJS dependency or missing native polyfill (such as `DOMMatrix`), the build fails immediately before deployment.
