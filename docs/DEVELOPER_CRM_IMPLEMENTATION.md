# TEQVERSE Developer CRM — Implementation Contract

Target repository: `earnxpro/Teqverse-School-Management-Software`
Target branch: `feature/developer-crm-foundation`
Production deployment: **Owner approval required**.

## Existing architecture inspected

- Frontend: React 19 + Vite + TypeScript.
- Backend: Express, mounted from `server/serverApp.ts`.
- Authentication: signed bearer token in `server/middleware/auth.ts`.
- Authorization: `requireRole`, `requirePermission`, and tenant-isolation middleware.
- Persistence: PostgreSQL is authoritative in production; local persistence is for offline/development.
- Schema: idempotent PostgreSQL DDL in `server/db/migrate.ts`; startup invokes migrations.
- Existing CRM-adjacent capabilities: public demo requests, service requests, WhatsApp, user audit events, and Owner/Super Admin role.

## Product scope

Add an Owner-controlled Developer CRM with:
1. Developer directory, invitation, activation, suspension, expiry, and immediate revocation.
2. Client/school CRM records, notes, task assignment, support cases, and communication timeline.
3. Two mailbox classes: the shared TEQVERSE support mailbox and individually authorized school/client mailboxes.
4. Mailbox OAuth connections and per-developer mailbox grants. Never collect mailbox passwords or expose refresh/access tokens to the browser.
5. Application operations view: health, logs, module/task status, and release history.
6. Deployment approval queue. Developers can prepare a release request; only an Owner/Super Admin can approve and execute production deployment.
7. Immutable audit events for sensitive actions and access reviews.

## Access model

- `platform_owner`: manage developers, grants, mailbox connections, client visibility, approvals, and revocation.
- `developer`: only explicitly granted CRM clients, mailboxes, and application capabilities.
- All developer API routes must authenticate the existing account and then validate an active developer grant server-side on every request.
- Never treat a hidden UI control as authorization.
- Deny by default. No wildcard mailbox access. Scope each grant to a specific mailbox and optionally a specific client/institution.
- Do not grant raw production database access, secret/environment-variable access, owner credential management, school deletion, or direct production deployment.
- Expire temporary grants and invitations; revoke sessions when a developer is suspended or removed.

## Mailbox design

- Shared support mailbox and each client mailbox are separate OAuth connections.
- Use provider OAuth (Google Gmail API / Microsoft Graph) with narrow scopes and explicit mailbox-owner consent.
- Encrypt refresh tokens at rest with an application-managed key stored only in Hostinger environment variables; never commit keys.
- Store provider, mailbox identity, granted scopes, connection state, and encrypted token material server-side.
- Enforce mailbox grants on list/read/reply/send operations, and write audit events for message access and sends.
- Do not use domain-wide delegation or shared mailbox passwords as a shortcut.
- Mailbox connection remains unavailable until OAuth client credentials, redirect URIs, encryption key, and provider verification are configured.

## Deployment approval

- Developer creates a release request referencing commit SHA, target environment, change summary, and CI result.
- Owner reviews and approves/rejects with an audit record.
- Approval must be bound to the exact commit SHA and expire; a changed commit requires new approval.
- Production deploy execution must run through the configured CI/CD/Hostinger release mechanism with a dedicated least-privilege deploy identity.
- No production deploy action is exposed to the developer role.

## Data model (planned additive tables)

- `platform_developers`: user link, status, expiry, created/revoked by.
- `developer_invitations`: hashed one-time token, email, expiry, accepted timestamp.
- `developer_permissions`: normalized capability grants and optional institution scope.
- `crm_clients`: school/client relationship metadata (avoid duplicating sensitive student data).
- `crm_tasks` and `crm_notes`: assigned work and internal notes.
- `crm_mailboxes`: OAuth provider, mailbox identity, scopes, encrypted token, status.
- `crm_mailbox_grants`: developer-to-mailbox read/reply/send grants.
- `crm_deployment_requests`: immutable commit/environment/approval state.
- `developer_audit_events`: actor, action, target, scope, timestamp, request metadata; no message bodies or secrets.

## Implementation sequence and gates

1. Add additive, idempotent schema and indexes; verify schema on an isolated test database.
2. Implement owner-only developer lifecycle APIs and developer-scoped authorization middleware.
3. Add CRM clients, tasks, notes, and service-request assignment.
4. Add OAuth mailbox connection/callback, encrypted token storage, per-mailbox authorization, and audit.
5. Add release request and owner approval workflow, bound to immutable commit SHA.
6. Add Owner Admin and Developer CRM UI, then automated permission/tenant-isolation tests.
7. Run TypeScript, integrity, security/RBAC, API smoke, and UI tests.
8. Open a pull request. Merge/deploy only after explicit Owner approval.

## Acceptance criteria

- A developer cannot access any client, mailbox, or module until explicitly granted.
- A developer cannot enumerate ungranted mailboxes or clients by changing IDs.
- Read, reply, send, task updates, and access revocations are audited.
- Revocation blocks subsequent requests and invalidates developer sessions.
- Expired invitations and grants fail closed.
- Deployment requests cannot be executed or self-approved by a developer.
- No secrets or mailbox tokens appear in API responses, logs, client storage, Git, or audit payloads.
- Existing school-user RBAC and tenant isolation behavior remains unchanged.

## Current implementation status

Implemented on the feature branch:
- Additive PostgreSQL tables: `platform_developers`, `developer_client_grants`, and `developer_audit_events`.
- Owner-only API to list developer accounts, activate an existing dedicated `Developer`-role account, suspend/revoke it, list client institutions, grant explicit client capabilities, and revoke an individual client grant.
- Developer API to list only its currently active, non-expired client grants.
- Every request requires the existing authenticated session. The CRM fails closed unless the authoritative database is PostgreSQL.
- Existing school roles are never converted/elevated by the activation endpoint.

API routes under `/api/developer-crm`:
- `GET /owner/developers`
- `POST /owner/developers` (body: `userId`, optional future `expiresAt`)
- `PATCH /owner/developers/:developerId/status` (body: `ACTIVE | SUSPENDED | REVOKED`)
- `GET /owner/clients`
- `PUT /owner/developers/:developerId/clients/:institutionId` (body: explicit `permissions[]`, optional future `expiresAt`)
- `DELETE /owner/developers/:developerId/clients/:institutionId`
- `GET /me/clients`

Not yet implemented: invitation/identity provisioning, CRM tasks/notes, mailbox OAuth, application operations UI, deployment request/approval APIs, and frontend screens. No production database, Hostinger variables, mailbox, Git default branch, or deployment settings have been changed. Build and automated tests remain required before merge.

