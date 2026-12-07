# TEQVERSE database safety foundation

## Scope

This change is an additive, backward-compatible application/database foundation for the shared multi-tenant PostgreSQL model. It preserves existing primary keys and legacy fee-payment records. It does not execute a migration against any connected Neon database.

## Included

- A checked-out-connection transaction helper with transaction-local `app.institution_id` context.
- Student + guardian profile + student/guardian link writes are performed in one tenant-scoped PostgreSQL transaction.
- Duplicate admission conflicts are returned after the transaction callback, rather than accidentally continuing the request.
- A `schema_migrations` ledger with checksums and a PostgreSQL advisory transaction lock.
- Schema patches run as complete declared SQL units and fail fast. There is no semicolon-splitting fallback and no swallowed statement errors.
- Additive invoice, invoice-item, payment-allocation, adjustment, refund and financial-ledger tables. Existing `fee_payments` remains unchanged and is retained as the legacy receipt/payment source.
- Tenant RLS policies and a transaction-local tenant lookup function are prepared.

## Deliberate RLS rollout hold

This change intentionally creates tenant policies but does **not** enable RLS on existing tables. The current application still has unaudited pooled queries, unauthenticated login lookups and background jobs that do not all carry an institution context. Enabling RLS before those paths are migrated and verified can break login, scheduled jobs and existing ERP modules.

Before enabling RLS:
1. Migrate every tenant-owned request path and background job to explicit tenant context or a narrowly scoped privileged service path.
2. Use a dedicated non-owner application database role without BYPASSRLS.
3. Add policies for tables whose tenant key is named differently (for example `institutions.id`).
4. Test login, super-admin operations, exports, reports, sync, scheduled tasks and all tenant modules on a disposable Neon branch.
5. Enable RLS in a separate reviewed migration, table-by-table, then verify cross-tenant read/write denial.

## Financial history compatibility

New invoice and ledger tables are additive. Existing `fee_payments` rows are not rewritten, deleted, or automatically allocated. A separate reconciliation/backfill migration must be designed from the production schema and actual production data before historical payments are linked to invoices.

## Production database discovery

The connected Neon account exposed the project `teqverse-school-erp-development` and its `development` branch during the audit. No production Neon project was visible through that connection. Production migration is blocked until the actual Hostinger production environment's database host/project, database name, application role, backup retention and restore procedure are verified. Never paste database passwords into GitHub issues or chat; use the hosting provider's secret/environment-variable settings.

## Required validation before merge/deploy

- TypeScript validation and server production bundle.
- Integration test for transaction rollback when a guardian insert/link fails.
- Concurrent duplicate-admission test.
- Migration failure test proving the transaction rolls back and startup fails closed in production.
- Repeat-run/idempotency test for the migration ledger.
- Financial foreign-key and tenant-mismatch tests.
- RLS rollout tests described above before enabling RLS.
- Backup and restore rehearsal against a disposable branch.

## Deployment constraints

Do not run `db:migrate` against production from this PR until production identity and a verified recovery point are confirmed. No APK build or release is part of this change.
