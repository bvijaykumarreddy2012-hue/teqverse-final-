# TEQVERSE SCHOOL MANAGEMENT ERP — STABLE SYSTEM ARCHITECTURE

## 1. Canonical Architecture Overview

TEQVERSE School Management ERP operates a unified, multi-platform architecture where Web (Vercel / Browser PWA), Mobile (Android Capacitor APK `in.teqverse.erp`), and Desktop (Windows x64) share a single canonical codebase, version contract (`version.json` / `src/version.ts`), and REST API specification (`/api/v1/*`).

```
+-----------------------------------------------------------------------------------+
|                            CLIENT APPLICATIONS                                    |
|                                                                                   |
|  1. Web Application (Vite + React 19 SPA)                                         |
|     Origin: https://teqverse-school-management-software.vercel.app (Same-Origin)  |
|                                                                                   |
|  2. Android Native APK (Capacitor 8, Package ID: in.teqverse.erp, v1.0.1 / 101)   |
|     Origin: https://localhost -> API Base: APP_VERSION.productionOrigin           |
|                                                                                   |
|  3. Windows Desktop Client (Electron / Native WinSock2 Local Host)                |
|     Offline Outbox Queue + Background Cloud Synchronization                       |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          | HTTPS JSON REST + SSE (/api/*)
                                          | Authorization: Bearer <JWT>
                                          | Independent AbortController per request
                                          v
+-----------------------------------------------------------------------------------+
|                        AUTHORITATIVE BACKEND API LAYER                            |
|                                                                                   |
|  Runtime Entrypoints:                                                             |
|  - Cloud Serverless: server/serverlessHandler.ts -> Bundled to api/index.js       |
|  - Full-Stack Node:  server.ts -> server/serverApp.ts                             |
|                                                                                   |
|  Core Routers:                                                                    |
|  - /api/health          : Liveness, DB latency, schema & release version probe    |
|  - /api/auth            : Login, session verification (/me), logout, provisioning |
|  - /api/v1/identity     : 15-role RBAC user & credential administration           |
|  - /api/v1/sync         : Idempotent push, delta pull, conflict quarantine, SSE   |
|  - /api/v1/documents    : Multi-tier document vault (R2 -> Postgres BYTEA -> FS)  |
|  - /api/v1/ocr          : PDF & image OCR extraction (with serverless polyfills)  |
|  - /api/v1/*            : Students, Staff, Fees, Payroll, Attendance, Exams       |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          | Connection Pool (pg, TLS, 8s timeout)
                                          v
+-----------------------------------------------------------------------------------+
|                     AUTHORITATIVE PERSISTENT DATA LAYER                           |
|                                                                                   |
|  Primary Database: Neon Serverless PostgreSQL (33 normalized tenant-isolated      |
|                    tables with institution_id foreign keys & version counters)    |
|  Fallback Layer:   LocalPersistence (data/local-central-db.json) for offline      |
|                    desktop & disposable isolated test suites                      |
+-----------------------------------------------------------------------------------+
```

---

## 2. Six Enforced Architectural Invariants

### Invariant 1: One Canonical API Contract Shared by Web and Android
- Both Web and Android call the exact same REST endpoints through `src/services/apiClient.ts`.
- All responses return structured `ApiResponse<T>` objects (`{ data, error, code, status }`) and never throw unhandled promise rejections into UI components.

### Invariant 2: One Environment-Aware API Configuration Mechanism
- Defined in `version.json` (`productionOrigin: "https://teqverse-school-management-software.vercel.app"`) and resolved in `src/services/apiClient.ts` (`resolveApiBaseUrl()`):
  1. Explicit validated custom server override in `localStorage.getItem('teqverse_server_url')` (rejecting any database connection strings or internal preview proxies via `isValidBackendOrigin()`).
  2. Native standalone runtimes (`Capacitor.isNativePlatform()`, `https://localhost` WebView, `file://`, or Windows Electron) automatically resolve to `VITE_API_BASE_URL` or `APP_VERSION.productionOrigin` (`https://teqverse-school-management-software.vercel.app`).
  3. Browser web deployments use same-origin relative paths (`''` -> `/api/...`).

### Invariant 3: One Consistent Authentication & Session Strategy
- Authentication uses signed HMAC-SHA256 JWT tokens issued by `POST /api/auth/login` (`server/middleware/auth.ts`) and transmitted via `Authorization: Bearer <token>`.
- Every backend route enforces server-side authentication (`authenticateToken`) and tenant isolation (`req.user.institutionId`).
- Cross-origin requests from the Android Capacitor WebView (`https://localhost`, `capacitor://localhost`) and production domain (`https://teqverse-school-management-software.vercel.app`) are explicitly permitted in `DEFAULT_TRUSTED_ORIGINS` (`server/serverApp.ts`).

### Invariant 4: PostgreSQL as the Authoritative Persistent Database
- `server/db/connection.ts` manages the PostgreSQL pool (`max: 10`, `connectionTimeoutMillis: 8000`) and transparently falls back to `LocalPersistence` only when `DATABASE_URL` is absent or in isolated test runs.
- `server/db/migrate.ts` (`runMigrations`) verifies schema readiness in a single `information_schema` round-trip (`~1.1s`) on warm databases and batches idempotent DDL statements only when tables or columns are missing.

### Invariant 5: Explicit Ownership of Request Cancellation, Timeouts, and Retries
- `src/services/apiClient.ts` creates a fresh, independent `new AbortController()` per HTTP request with a `20000ms` default timeout (`6000ms` for `/api/health`).
- Aborting or timing out one request never cancels any other concurrent request.
- Raw browser `AbortError` / `DOMException("signal is aborted without reason")` exceptions are caught inside `apiClient.request()` and mapped deterministically to:
  - `code: 'TIMEOUT_ERROR'` when the per-request timer expires.
  - `code: 'REQUEST_ABORTED'` when cancelled by caller signal or component unmount.
  - `code: 'NETWORK_ERROR'` when the network is unreachable.

### Invariant 6: Canonical Frontend Build -> Android APK Packaging Pipeline
- `npm run build` executes:
  1. `vite build` (compiles TypeScript/React into `dist/`)
  2. `node scripts/verify-dist.cjs` (validates compiled client assets)
  3. `node scripts/package-android-apk.cjs` (syncs `dist/` to `android/app/src/main/assets/public/`, verifies asset parity against `public/downloads/teqverse-school-erp-release.apk`, rebuilds/zipaligns/signs the APK with RSA-2048 v1+v2+v3 signatures if `dist/index.html` changed, and updates `public/release-manifest.json` and `public/downloads/health.json`)
  4. `npm run build:api` (bundles `server/serverlessHandler.ts` with `serverlessPolyfills.ts` into `api/index.js` and runs `scripts/verify-api-bundle.cjs` + `scripts/smoke-test-api-bundle.cjs` in an isolated `/tmp` directory).
