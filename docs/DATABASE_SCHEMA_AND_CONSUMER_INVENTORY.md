# Database Schema and Consumer Inventory

**Audit baseline:** `main` at `82d1c19f7eab069f03ab024f35ad48df9cb934d2`  
**Environment inspection:** isolated development Neon project `odd-boat-76400089`, database `teqverse_school_dev`, role `teqverse_dev`.  
**Status:** inventory only; no DDL or application data writes performed.

## Development database baseline

A read-only query against the isolated development database returned:

- Database: `teqverse_school_dev`
- Schema: `public`
- Existing public base tables: **0**

This is a clean target for future migration-runner tests. It is not evidence that the existing runtime DDL can safely be applied; migration validation is still required.

## Schema entry points and consumers found

| Path | Role | Audit result |
|---|---|---|
| `server/db/connection.ts` | Runtime database adapter | PostgreSQL pool plus local persistence adapter. This is the adapter imported by backend routes/services. |
| `server/db/migrate.ts` | Runtime schema bootstrap | Contains the 52 KB schema bootstrap and patch statements; exports `runMigrations()`. No migration ledger, advisory lock, CLI argument parser, or explicit transaction boundaries found in this file. |
| `server/serverApp.ts` | Backend startup | Starts HTTP listener, then calls `runMigrations(true)` asynchronously from the listen callback. Migration failure is logged as a warning. |
| `server/serverlessHandler.ts` | Serverless entry | Performs a cold-start admin bootstrap via `ensureDefaultInstitutionAndAdmin()`. The handler does not call `runMigrations()` directly, but that imported helper in `server/routes/authRoutes.ts` calls `runMigrations(force)` when the database engine is PostgreSQL. |
| `src/db/schema.ts` | Legacy Drizzle schema | Defines simplified `users`, `students`, and `fee_payments` tables with serial IDs and no institution scope in those model definitions. |
| `src/db/index.ts` | Drizzle client | Imports `./schema.ts`, constructs a separate PostgreSQL pool using `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME`, then exports Drizzle. |
| `src/db/users.ts` | Drizzle user helper | Imports `db` from `./index.ts` and `users` from `./schema.ts`; defines `getOrCreateUser()`. |
| `src/db/drizzle.config.ts` | Drizzle Kit config | Points schema generation at `src/db/schema.ts`; uses a separate set of SQL environment variable names and local defaults. |
| `server/db/migrations/005_centralized_identity.sql` | Standalone numbered SQL | Adds identity policy/session/audit structures. Only numbered migration file found in the repository tree. |
| `server/db/migrations/005_centralized_identity_rollback.sql` | Rollback SQL | Drops tables and columns; destructive and must not be treated as a safe automatic rollback. |
| `scripts/migrate-local-to-postgres.cjs` | Local-data reconciliation | Separate data import/reconciliation script with dry-run default and explicit `--commit`; not a schema migration runner. |

### Drizzle usage caveat

The repository tree confirms that `src/db/index.ts` and `src/db/users.ts` form a second database access path. The helper imports the Drizzle schema directly. This audit has not established whether `getOrCreateUser()` is imported by an active route or UI entry point; do not delete or rewrite these files until a complete import-graph check is run locally against the full repository checkout.

### Environment variable mismatch

The runtime adapter reads `DATABASE_URL`. The Drizzle config reads `SQL_HOST`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, and `SQL_ADMIN_PASSWORD`. The Drizzle client reads `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, and `SQL_PASSWORD`.

This creates multiple independent connection configurations. A future cleanup should use explicit environment validation and clearly separated development/test/production connection targets. Do not automatically point Drizzle Kit at production.

## Runtime DDL inventory

The `server/db/migrate.ts` source contains:

- 48 textual `CREATE TABLE IF NOT EXISTS` declarations (including repeated compatibility declarations).
- 40 distinct table names across those declarations.
- 31 textual `CREATE [UNIQUE] INDEX IF NOT EXISTS` declarations.
- No references to `migration_versions`, `schema_migrations`, `migration_history`, or `migration_ledger`.
- No `pg_advisory_lock` usage.
- No explicit `BEGIN`, `COMMIT`, or `ROLLBACK` statements in the migration source.
- No `process.argv` handling or CLI mode in the migration source.
- One exported migration function: `runMigrations()`.

### Distinct table names in the DDL source

`institutions`, `users`, `identity_policies`, `user_audit_events`, `user_sessions`, `roles`, `classes`, `students`, `staff`, `student_attendance`, `biometric_punches`, `fee_payments`, `exams`, `exam_marks`, `hall_tickets`, `certificates`, `staff_replacements`, `inventory_assets`, `whatsapp_messages`, `audit_logs`, `sync_operations_log`, `sync_conflicts`, `documents`, `virtual_meetings`, `meeting_participants`, `service_requests`, `request_replies`, `document_requests`, `in_app_notifications`, `device_tokens`, `payroll_records`, `staff_attendance`, `staff_leaves`, `meeting_invites`, `student_schemes`, `student_issued_items`, `staff_qualifications`, `staff_employment_history`, `certificate_custody`, `campus_vouchers`.

Repeated table declarations occur because newer feature DDL is also included through patch collections. The raw declaration count must not be interpreted as the number of distinct tables.

## Package scripts and migration command mismatch

The inspected `package.json` maps:

- `db:migrate` → `tsx server/db/migrate.ts`
- `db:dry-run` → `tsx server/db/migrate.ts --dry-run`

But the migration source has no CLI argument handling or dry-run branch. The separate `scripts/migrate-local-to-postgres.cjs` is the only inspected file with a `--dry-run` / `--commit` data reconciliation flow.

**Required correction:** do not advertise `db:dry-run` as a verified no-write operation until it has an implementation and a test that proves no DDL/DML is executed.

## Recommended canonical ownership

1. Backend runtime SQL schema and Drizzle schema must not remain competing authorities.
2. Inventory every import of `src/db/index.ts`, `src/db/users.ts`, and `src/db/schema.ts` in a full local checkout.
3. If Drizzle is active, port its models to match the institution-scoped runtime schema before using Drizzle Kit.
4. If Drizzle is unused, remove it only in a separately reviewed change after import-graph proof and regression tests.
5. Keep local JSON-to-PostgreSQL reconciliation separate from schema versioning.
6. Use one database URL per environment and prevent migration tools from targeting production by default.

## Implementation gates

### Gate 1 — source graph
- Full local import graph for all `src/db/*` modules.
- Identify all consumers and their runtime entry points.
- Verify whether the separate Drizzle pool is ever instantiated in production.

### Gate 2 — schema reconciliation
- Generate a machine-readable inventory of tables, columns, types, nullability, defaults, primary keys, foreign keys, unique constraints, and indexes from a sanitized schema snapshot.
- Compare this inventory with the intended canonical schema.
- Resolve all mismatches before introducing generated migrations.

### Gate 3 — migration runner
- Add ordered migration files and a checksum-backed ledger.
- Serialize migration execution with a PostgreSQL advisory lock.
- Fail on the first required statement error; no empty catch blocks.
- Make migration execution a one-shot release job rather than a per-instance serverless startup side effect.
- Make readiness depend on the expected schema version.

### Gate 4 — isolated validation
- Test on the clean development database only.
- Test fresh install, repeat execution, interruption/retry, upgrade from sanitized legacy snapshots, and tenant/FK invariants.
- Confirm rollback/recovery strategy with backups and forward-fix options.

### Gate 5 — production release
- Requires a separately reviewed migration plan, backup/PITR checkpoint, verification queries, recovery plan, maintenance expectations, and explicit approval.
- No production migration is authorized by this inventory.

## Non-actions

- No DDL or DML was run against the development database; only a read-only table-count query was run.
- No production database was queried or changed during this inventory step.
- No production data was copied into development.
- No application source files, credentials, environment variables, DNS, or deployments were changed.
