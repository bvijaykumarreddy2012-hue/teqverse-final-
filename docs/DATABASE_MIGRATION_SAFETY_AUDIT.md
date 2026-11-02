# Database Migration Safety Audit

**Scope:** Read-only review of the `main` branch at commit `82d1c19f7eab069f03ab024f35ad48df9cb934d2`.

**Status:** Findings and implementation plan only. This document does not authorize or perform production database changes.

## Executive summary

The current database migration path is not safe enough for unattended production startup. The runtime schema bootstrap is idempotent in many places, but it is not a versioned migration system, can suppress individual DDL failures, and is started after the HTTP listener begins accepting requests. There are also multiple schema definitions and a package-script/entrypoint mismatch that need to be reconciled before a migration framework is introduced.

No production data, schema, environment variables, DNS, or deployment settings were changed during this audit.

## Confirmed findings

### 1. Runtime bootstrap is not versioned

- `server/db/migrate.ts` defines a large `COMPLETE_SCHEMA_DDL` string and a `COLUMN_PATCH_STATEMENTS` collection.
- `runMigrations()` uses table/column existence checks as a coarse completeness heuristic.
- There is no migration ledger/version table in the inspected runtime migration code.
- The existence of a subset of tables/columns is used to decide whether to run the full DDL or only compatibility patches. This does not prove that every expected table, column, constraint, index, or data invariant exists.

**Risk:** A partially migrated database can be misclassified as sufficiently initialized.

### 2. DDL failures can be silently ignored

- `applyColumnPatches()` first executes the patch list as a batch.
- If that fails, it retries statements individually and catches each statement error with an empty catch.
- The main bootstrap similarly falls back to individual statements and logs warnings rather than failing the migration operation when a statement fails.

**Risk:** The process may continue with a partially applied schema and no machine-readable failed-migration state.

### 3. Server begins listening before migration completion

- `server/serverApp.ts` calls `httpServer.listen()`.
- Inside the listen callback it invokes `runMigrations(true)` asynchronously.
- Migration rejection is handled by logging a warning; it does not stop the server from serving requests.

**Risk:** API requests can arrive before required tables/columns are ready, and a failed migration does not prevent the instance from appearing available.

### 4. Conflicting schema definitions exist

- `src/db/schema.ts` defines legacy Drizzle models for `users`, `students`, and `fee_payments`, using integer serial primary keys and a simplified field model.
- `server/db/migrate.ts` defines the runtime schema using string identifiers, institution scoping, and a substantially broader ERP model.
- `src/db/drizzle.config.ts` points Drizzle Kit at `src/db/schema.ts`.

**Risk:** A future Drizzle Kit generation/push operation could target a schema model that does not represent the runtime database. Do not run schema push or generated migrations until the authoritative schema has been chosen and reconciled.

### 5. Migration scripts do not match the runtime migration file

- `package.json` maps `db:migrate` to `tsx server/db/migrate.ts`.
- `package.json` maps `db:dry-run` to `tsx server/db/migrate.ts --dry-run`.
- The inspected `server/db/migrate.ts` defines and exports `runMigrations()` but has no visible CLI argument handling or dry-run implementation.
- A separate `scripts/migrate-local-to-postgres.cjs` implements local-data reconciliation with `--dry-run` / `--commit`. This is a data migration utility, not the runtime schema migration runner.

**Risk:** The command name `db:dry-run` gives a misleading safety guarantee; it does not establish that the runtime schema DDL is merely being planned or rolled back.

### 6. Existing rollback SQL is destructive

- `server/db/migrations/005_centralized_identity_rollback.sql` drops `user_sessions`, `user_audit_events`, and `identity_policies` with `CASCADE`, and drops identity/security columns from `users`.

**Risk:** Running this rollback can delete application data and dependent objects. It must never be treated as a harmless schema reset. Any rollback procedure must include explicit backup, dependency, data-retention, and recovery review.

### 7. Drizzle configuration contains development defaults

- `src/db/drizzle.config.ts` defaults host/user/database/password to local PostgreSQL values and sets `ssl: false`.

**Risk:** These defaults are unsuitable as production credentials/configuration and could cause a developer to target an unintended local database. Use explicit environment configuration and a separate isolated development database for any Drizzle work.

## Recommended migration architecture

1. **Choose one authoritative schema source.** Reconcile the runtime DDL and Drizzle definitions before generating any migrations. Search all imports/usages and determine whether the Drizzle schema is still used by application code.
2. **Establish a migration ledger.** Use an immutable, ordered migration identifier, checksum, applied timestamp, and execution metadata. Reject checksum drift for already-applied migrations.
3. **Separate schema migrations from data reconciliation.** Keep local JSON-to-PostgreSQL imports in a separate, explicitly invoked workflow with dry-run reporting and idempotency checks.
4. **Make each migration transactional where PostgreSQL permits.** Avoid broad catch-and-continue behavior. A failed required statement must fail the migration and preserve enough diagnostics to recover.
5. **Add preflight and postflight checks.** Validate required tables, columns, constraints, indexes, foreign keys, tenant-scoping invariants, and data assumptions.
6. **Run migrations before readiness.** Production readiness must remain false until the expected migration version is applied and verified. Liveness can remain separate so orchestration can distinguish a live process from a ready application.
7. **Use expand/contract changes.** Add backward-compatible columns/tables first, deploy compatible code, backfill safely, switch reads/writes, and only later remove legacy structures after explicit review.
8. **Test on isolated development data.** Use the dedicated development Neon project/branch. Do not copy production PII into development. Validate fresh install, upgrade from representative schema snapshots, interrupted migration recovery, repeat execution, and rollback/recovery.
9. **Keep production application separate from migration execution.** Prefer a controlled one-shot release migration job with a database advisory lock, followed by application deployment. Do not let every serverless instance race to mutate schema at startup.
10. **Document recovery, not just rollback.** Include backup/PITR checkpoint, expected downtime/compatibility, verification queries, forward-fix path, and restore procedure.

## Safe implementation sequence

| Phase | Work | Gate |
|---|---|---|
| A | Inventory all schema consumers, migration files, runtime tables, constraints, and data assumptions | Complete code/schema inventory |
| B | Define the canonical schema and versioned migration format | Reviewed schema mapping; no production DDL |
| C | Build migration runner and tests against an empty isolated development database | Fresh-install and repeatability tests pass |
| D | Build upgrade/reconciliation tests against sanitized representative schema snapshots | No data loss; tenant and FK checks pass |
| E | Produce a production migration plan and backup/restore rehearsal | Explicit owner approval |
| F | Apply through a controlled production release process | Separate explicit approval for production change |

## Explicit non-actions

- No SQL was executed against the production database.
- No migration or rollback script was run.
- No production data was copied.
- No production environment variables, DNS records, deployment settings, or application deployments were changed.
- No schema source was deleted or rewritten.
