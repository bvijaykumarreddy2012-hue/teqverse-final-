# API-Authoritative School Data Migration

## Decision

The authenticated TEQVERSE cloud API backed by the authoritative PostgreSQL database is the only source of truth for school/tenant business data. Browser, Android, and Windows clients must not persist school records locally or use a local outbox as a substitute for a server write.

This migration is intentionally staged. Do not remove existing local data paths until every affected module has a verified API read/write path and a cloud-data reconciliation plan. Do not run a production reset, truncate, destructive migration, or automatic upload of device-local data.

## Non-negotiable runtime behaviour

1. All business-data reads use authenticated API responses scoped by the institution identity in the verified server session. A client-supplied institution ID is never an authorization boundary.
2. All business-data writes go directly to authenticated API endpoints. The UI may show success only after the server confirms the committed result.
3. API/network failure means the operation fails visibly and is not queued to localStorage, IndexedDB, SQLite, service-worker storage, or another device-local database.
4. No stale local business-data snapshot is shown as if it were current. During initial load, show a loading state; on failure, show an actionable error state.
5. Cross-device updates are delivered through authenticated real-time events where supported, with bounded API polling as the fallback. Events are invalidation hints; clients fetch authoritative records from the API.
6. Every server query and mutation must enforce institution scope and role/module/action permissions server-side.
7. Authentication credentials and non-business UI preferences are separate from business data. Credential storage must use the existing approved secure session design; do not confuse auth/session state with school-data caching.
8. Existing cloud records and backup objects must remain untouched during client migration. Local records are not automatically imported or discarded.

## Current code findings (audited on the PR #75 head)

- `src/services/schoolStore.ts` reads `teqverse_school_store_v3` from localStorage and writes the complete `SchoolStoreData` back to localStorage. Its fallback initial state includes sample/default classes, fee heads, hostel structures, and profile values.
- `src/App.tsx` initializes React state synchronously from `loadSchoolStore()`; `handleUpdateStore` calls `saveSchoolStore(next)` before remote synchronization.
- `src/services/syncEngine.ts` persists an outbox, conflicts, pull cursors, and sync counters in localStorage; its sync push/pull flow is an offline-first reconciliation model, not direct API-only persistence.
- `src/services/apiClient.ts` centralizes authenticated HTTP requests and currently persists the bearer token and configurable API origin in localStorage. These are session/configuration concerns, not school records; they need a separate security review and must not be conflated with business-data removal.
- `server/routes/erpRoutes.ts` has direct REST routes for several core domains (students, staff, attendance, fees, classes, exams, exam marks, institution, and additional modules), but route coverage and client integration are not yet proven for every field/module.
- `server/routes/syncRoutes.ts` exposes push/pull, conflicts, and event routes. Its current push/pull workflow must not remain the authoritative persistence mechanism once direct API writes are complete.
- Production sync event endpoint reports that streaming is unavailable on serverless deployments; clients need a reliable authenticated polling fallback until a durable production event transport exists.

## Migration sequence

### Phase 0 — Inventory and contract (this change)
- Record the API-only decision and acceptance criteria.
- Build a complete mapping of every `SchoolStoreData` property to an authenticated GET/list and POST/PUT/PATCH/DELETE API operation, its database table(s), permission key, and tenant key.
- Identify fields with no durable server endpoint. Those endpoints and database constraints must be implemented before switching the UI.

### Phase 1 — Authoritative bootstrap and domain APIs
- Add an authenticated bootstrap/read-model endpoint that returns only modules the signed-in user is permitted to view.
- Include institution profile, academic configuration, users/roles/permissions, students/guardians, staff, attendance, fees, exams/marks, payroll, admissions, timetable/homework, transport, hostel, library, inventory, events/meetings, documents, and settings as applicable.
- Paginate large collections and expose server-generated revision/cursor metadata. Never return other institutions' rows.
- Complete direct API CRUD for every domain missing an endpoint. Validate payloads and use database transactions/idempotency where financial or multi-row writes require it.

### Phase 2 — API-first client state
- Replace synchronous `loadSchoolStore()` initialization with an authenticated loading lifecycle that fetches the permitted server bootstrap.
- Replace `handleUpdateStore`'s local-first mutation with awaited domain API commands. Update React state only from the confirmed server response.
- Convert every view/form/action to the domain API client. No generic whole-store overwrite endpoint.
- Remove automatic local outbox enqueueing and conflict replay only after all client writes use direct APIs.

### Phase 3 — No business-data persistence on device
- Remove persistence of the school store, sync outbox, conflicts, business-data snapshots, and business-data cursors from localStorage/IndexedDB/SQLite/service-worker caches.
- Ensure service-worker/PWA cache excludes authenticated API responses and sensitive application data.
- Clear legacy school-data cache only after successful server bootstrap and a documented reconciliation/export opportunity. Never silently import stale local records.
- Keep only explicitly approved non-business settings and the authentication/session mechanism.

### Phase 4 — Cross-device freshness
- After a successful API transaction, publish an institution-scoped change notification.
- On notification, other devices invalidate affected queries and fetch the latest authorized records from the API.
- For Hostinger/production, use a durable event mechanism if available; otherwise use bounded polling with backoff, visibility-aware scheduling, and no local persistence.
- Never trust event payloads as the source of record values.

### Phase 5 — Verification and rollout
- Add API contract tests and tenant-isolation tests for every domain.
- Test two institutions and at least two devices per institution.
- Test network loss, API 401/403/5xx, server validation errors, duplicate financial submissions, and refresh/re-login.
- Verify browser, Android, and Windows builds all use the same configured authoritative API.
- Do not merge or deploy until all acceptance checks pass and existing cloud data has been verified.

## Required acceptance tests

- [ ] Fresh login loads all permitted data from the API; no business records are read from local storage.
- [ ] Every module read path is API-backed and tenant-scoped.
- [ ] Every module write path waits for a successful API commit before updating the UI.
- [ ] Failed requests do not write to a local queue or report success.
- [ ] Refresh, logout/login, and device replacement reconstruct the view from server data.
- [ ] Institution A cannot read, update, delete, or infer Institution B records through IDs, filters, exports, aggregates, sync, or attachments.
- [ ] Custom roles and server-side module/action permissions are enforced for every endpoint.
- [ ] A change made on device A is visible on device B after event notification or polling.
- [ ] No school business data is persisted by localStorage, IndexedDB, SQLite, Cache Storage, or a service-worker API cache.
- [ ] Existing Neon PostgreSQL records and S3 backup objects remain unchanged by the migration.
- [ ] Browser, Android APK, and Windows client pass build and integration tests.

## Explicitly out of scope for this migration

- No production database reset, truncation, seed replacement, or destructive schema migration.
- No automatic merging of device-local records into production.
- No change to production credentials/secrets or Hostinger deployment without explicit approval.
- No claim of API-only completion until all modules and acceptance tests above pass.
