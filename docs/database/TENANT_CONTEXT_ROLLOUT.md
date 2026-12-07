# Tenant context rollout and RLS readiness

## Current phase

This change carries the authenticated institution ID through asynchronous Express handlers with Node.js AsyncLocalStorage. Every ordinary PostgreSQL `db.query()` issued in that request runs on a checked-out pool client inside a short transaction:

1. `BEGIN`
2. `set_config('app.institution_id', tenantId, true)`
3. execute the statement
4. `COMMIT` (or `ROLLBACK` on error)
5. release the client

The `true` argument makes the setting transaction-local. A pooled connection is never returned with a tenant setting left behind. Explicit `withTransaction(callback, institutionId)` calls continue to work; transactions created inside an authenticated request inherit the current tenant context when no explicit ID is supplied.

Session and user lookups in `authenticateToken` use the signed token's institution ID explicitly, before the request context is attached. After the account is verified, downstream asynchronous route handlers inherit the verified institution context.

## Test coverage

`tests/test-tenant-database-context.ts` verifies:
- two concurrent tenant contexts remain isolated across asynchronous continuations;
- the context is absent outside those scopes;
- an empty institution ID is rejected.

The test is part of `npm run test:integrity`.

## RLS is intentionally still disabled

This is not yet authorization coverage for every access path. The repository contains public registration/login routes, platform-owner operations, global license/marketing operations, and background work that may run without an authenticated request context. For example, the attendance alert monitor is started by the server process and does not inherit a school request context.

Before enabling RLS, complete these steps:

1. Inventory and explicitly classify every route as tenant-authenticated, platform-owner, public-registration, public-read, or global service.
2. Move background jobs to explicit per-institution transactions, with a narrowly scoped service role where necessary.
3. Define platform-owner and public registration access paths without granting broad tenant bypass to the ordinary application role.
4. Review all tables with `institution_id`, plus tenant-owned relationships and tables whose tenant key has a different name.
5. Run integration tests against a disposable PostgreSQL branch using the actual non-owner application role with no BYPASSRLS.
6. Verify cross-tenant SELECT, INSERT, UPDATE and DELETE are denied for every tenant table; verify login, registration, backups, sync, exports, reports, notifications, scheduled jobs and super-admin tasks still work.
7. Only then enable RLS in a separate staged migration, initially table-by-table, with a tested rollback plan.

## Important operational constraints

- Do not enable RLS merely because request context is now available.
- Do not grant BYPASSRLS to the normal application role.
- Do not change production Neon until its actual identity, backup retention and restore path have been confirmed.
- This branch does not migrate data, alter Neon, deploy production, or build an APK.
