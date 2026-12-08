# Student domain API cutover audit

Date: 2026-12-08
Branch: `feat/api-authoritative-school-data`

## Decision

The Student module is **not ready for API-only cutover**. The backend has useful authenticated, institution-scoped PostgreSQL routes, and the admission form already calls the create/update APIs. However, the module still depends on the global local-first store for display and has other write paths that mutate only that store. Some API writes are also followed by local sync-outbox enqueues, which risks replaying a second mutation after the direct API request.

Do not remove the local store or disable sync for Students until the blockers below are addressed.

## Backend route evidence

Source: `server/routes/erpRoutes.ts`

| Operation | Route | PostgreSQL behavior | Tenant / permission |
|---|---|---|---|
| List | GET `/api/v1/students` | SELECT from `students` filtered by `institution_id`; maps DB rows to client records | authenticated; `students:view`; linked-student filtering for restricted callers |
| Detail | GET `/api/v1/students/:id` | SELECT by both `id` and `institution_id` | authenticated; permission or linked parent/student ownership check |
| Create | POST `/api/v1/students` | checks institution student capacity, inserts tenant-scoped student row | authenticated; `students:create` |
| Update | PUT `/api/v1/students/:id` | reads and updates by both `id` and `institution_id`; increments version | authenticated; `students:edit` |
| Soft delete | DELETE `/api/v1/students/:id` | marks row deleted and increments version | authenticated; role + `students:delete` |
| Restore | POST `/api/v1/students/:id/restore` | clears deleted flag by both `id` and `institution_id`; increments version | authenticated; role + `students:edit` |
| Permanent delete | DELETE `/api/v1/students/:id?permanent=true` | hard-deletes matching tenant row | authenticated; role + `students:delete` |

Important: handlers also have a non-PostgreSQL local-state fallback. Production API-only acceptance must verify the deployed health response identifies the authoritative PostgreSQL engine; a successful HTTP response alone is insufficient.

## Client route and mutation evidence

Source: `src/views/StudentsView.tsx`

- Admission form submission calls POST `/api/v1/students` and PUT `/api/v1/students/:id`, checks the server response, and only then updates the in-memory store. This is a useful partial API-first pattern, but the global updater still persists the complete store to localStorage and enqueues a sync operation.
- Transfer-certificate status calls PUT directly, then changes the global store.
- Soft delete calls DELETE directly, then changes the global store and separately calls `syncEngine.enqueueOperation(... DELETE ...)`.
- Restore calls the restore endpoint, then changes the global store and enqueues another UPDATE.
- Permanent delete calls DELETE with `permanent=true`, then changes the global store and enqueues another DELETE.
- Other student mutations still call `onUpdateStore` without a corresponding domain API call, including the legacy create/edit handlers and student document / behavior-record changes.
- The trash toolbar's bulk permanent-purge handler removes selected records from the client store without issuing a per-student server DELETE request.
- Student directory rendering, filters, counts, diagnostics, export and profile views read from `store.students`, not an independently loaded API result.

## Student contract coverage gaps

Source: `src/types.ts` Student and StudentDocument interfaces compared with the create/update SQL mapping in `server/routes/erpRoutes.ts`.

The client model includes middle name, father/mother contact details, emergency contact, Aadhaar, city/state/pincode, bus route/stop details, medical alerts, photo, and a nested documents collection (plus extensible fields). The current update SQL visibly maps a narrower set of columns (first/last name, class, section, roll, parent contact, status, fee balance, deleted flag, gender, DOB, blood group, parent name, address, commute type and photo). Do not claim complete Student profile persistence until every field used by the admission form and profile has an explicit persisted mapping and round-trip test. Aadhaar and document storage require particular care: define encryption/access policy and storage references before accepting them through a generic JSON field.

The behavior-record collection is also stored as a custom field on the global store; no dedicated Student behavior endpoint was established by this audit. Student documents must be verified against the dedicated document/custody APIs and their ownership checks rather than assumed to persist with the Student row.

## Required fixes before cutover

1. Create a canonical Student DTO/schema listing every admission/profile field, type, validation rule, database column or related table, and whether it is intentionally excluded.
2. Complete PostgreSQL persistence for all required fields and related collections. Keep institution scope server-derived from the authenticated session; never accept a client-supplied institution ID as authority.
3. Add API operations for any still-local Student subdomains (documents, behavior, and bulk operations) or remove/disable those workflows until the server path exists.
4. Convert all create/edit/delete/restore/purge/import/promotion/document/behavior mutations to awaited domain API calls. No local optimistic business-data writes and no sync outbox enqueue after a direct domain API mutation.
5. Load Student lists/details from authenticated API responses. Add explicit loading, empty, and server-error states; do not fall back to cached business data when the API fails.
6. Add integration tests proving CRUD round-trip for every field, validation and permission failures, parent/student ownership, cross-institution read/write denial, duplicate request safety, soft-delete/restore, and bulk delete behavior.
7. Test two institutions and at least two clients per institution: create/update on device A, confirm device B sees the committed change through server polling, and confirm institution B never sees institution A's record.
8. Before deleting legacy local snapshots/outbox, audit/export pending records and obtain an explicit disposition. Never silently import, replay, or discard them.

## Acceptance gate

The Student domain is complete only when all Student screens and actions are API-backed, every supported field round-trips through PostgreSQL, server permissions and tenant isolation pass negative tests, API failure cannot appear as a successful save, and two-device freshness is demonstrated. This document is an audit checklist, not a claim that these fixes have already shipped.

No production database, migration, object storage, secret, hosting configuration, or deployment was changed by this audit.


## Follow-up backend implementation (2026-12-08)

A limited, additive PostgreSQL profile-field improvement has now been committed on this branch:

- `server/db/migrate.ts` adds nullable columns using `ADD COLUMN IF NOT EXISTS` for `middle_name`, `city`, `state`, `pincode`, `bus_route`, `bus_route_no`, `bus_stop`, and `medical_alerts`.
- `server/routes/erpRoutes.ts` now includes these fields in the Student create INSERT and update SQL, with the authenticated institution ID retained in the WHERE predicate.
- The existing row mapper already exposes these properties from the corresponding snake_case columns, so create/update responses and subsequent list/detail reads can round-trip them.

Static consistency check performed against the committed source: Student INSERT has 38 columns, 36 parameter placeholders plus the two database timestamps, and 36 supplied values; the added update statement uses placeholders through $29 and has matching parameters. This is a source-level check only, not a TypeScript build, live PostgreSQL migration, or runtime test.

Still not implemented: Aadhaar persistence (intentionally excluded pending a safe verification/privacy design), Student documents and behavior APIs, API-backed Student directory and detail reads, conversion of every Student mutation away from `onUpdateStore`, removal of duplicate outbox enqueues, bulk server operations, and cross-device runtime verification. The Student module is therefore still **not API-only**.

The migration has not been run against production or any live database. No production data was changed.
