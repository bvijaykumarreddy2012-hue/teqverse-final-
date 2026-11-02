# TEQVERSE School ERP — Production Readiness Audit Baseline

Audit date: 2026-11-02  
Audited source: `main` at `81a0c7d2b9fa0809fcb573624b0503a843551143`  
Production deployment: `dpl_BFJJQUa4yBUkcSLXfKD9nuWv77UR` (`READY`)  
Scope: read-only repository, GitHub Actions and Vercel production observability review. No production data, secrets or settings were changed.

## Executive status

A successful Vercel deployment and green pull-request CI are necessary but do not certify all workflows or modules. This baseline identifies release blockers that must be resolved and tested before domain purchase / public launch.

## Verified findings

### P0 — Server-Sent Events time out in Vercel production

Vercel runtime error groups report 152 occurrences of `Task timed out after 300 seconds` on `GET /api/v1/sync/events` in the observed period (5 users). Recent production logs on 2026-11-02 show repeated 300-second timeouts for this route.

Repository inspection shows `server/routes/syncRoutes.ts` maintains an in-process `sseClients` map, writes heartbeats every 25 seconds, and leaves `GET /events` open until the request closes. This is not a reliable cross-instance event bus on horizontally scaled/serverless Vercel functions: each invocation may run in a different isolated instance, and long-lived requests are hitting the function timeout.

Required remediation:
- Do not use an unbounded in-memory SSE connection as the production cross-platform notification transport on Vercel.
- Adopt a supported shared event transport (managed pub/sub/realtime provider) or bounded authenticated polling with push notifications for native devices.
- Keep persisted in-app notifications authoritative; add reconnect, cursor/last-event handling, retry/backoff, tenant isolation and delivery tests.
- Verify website and Android receive the same persisted notification and unread/read state.

### P0 — Student admission duplicate handling

Production runtime errors include `duplicate key value violates unique constraint "uk_student_admission"` from student insert. The current insert uses `ON CONFLICT (id) DO UPDATE`, which does not handle a collision on the separate admission-number unique constraint.

Required remediation:
- Resolve an existing admission number within the same institution before insert/update.
- Reject cross-student or cross-tenant collisions with a clear validation response.
- Make retries idempotent and add concurrent duplicate-admission regression tests.
- Never silently overwrite a different student record.

### P1 — Meeting invitation identity lifecycle is incomplete

The meeting route can create an invitation record but report `NO_LOGIN_ACCOUNT` when it cannot resolve an active login for the selected staff directory record. A link by itself does not create an in-app notification. PR #16 separately adds join-time identity matching for existing accounts; it does not automatically provision missing accounts or fully implement the directory-to-user lifecycle.

Required remediation:
- Add an institution-scoped, idempotent directory-to-login provisioning/linking flow for student, teacher, staff and parent accounts.
- Match existing accounts before creating new accounts; never create duplicate logins.
- Use collision-safe usernames and random temporary credentials; require password change at first login.
- Provide a secure recovery setup and hashed recovery phrase storage; never store recovery phrases or passwords in plaintext.
- Lock accounts on separation/deactivation while retaining records and audit history; promotion updates the linked directory data without changing account identity.
- Send invitation notifications only after a real recipient account has been resolved and the notification has been persisted.

### P1 — Device-token registration needs end-to-end proof

The ERP route for `POST /api/v1/notifications/device-token` currently logs a masked token and returns success in the inspected implementation. The separate push service queries `device_tokens`. Verify that token registration actually persists/upserts device tokens, handles token rotation and logout/revocation, and that FCM delivery works in Android builds. A success response alone is not proof of delivery.

### P1 — Audit history must cover all critical mutations

A client-side audit service exists, but release certification must verify server-authoritative, append-only audit events for user creation, account linking, role/permission changes, admission, promotion, resignation, suspension/deactivation, deletion/archive, fee/payment edits, attendance edits, timetable/exam changes, document access and exports. Each record must include tenant, actor user ID/name/role, action, entity, entity ID, timestamp, request/correlation ID and safe before/after diffs. Add a dedicated sidebar Audit History page with date range, actor, role, module, action and entity filters. Do not log passwords, tokens, recovery phrases or sensitive document contents.

### P1 — Android permissions must be contextual and platform-correct

The Android manifest declares camera, microphone, notifications and other permissions; a permission service exists. Verify actual merged manifest and runtime behaviour on supported Android API levels. Ask only when the feature needs the permission (notifications at onboarding/notification opt-in, camera/mic on joining/starting a media session, location only for a location feature). Do not request contacts or broad storage unless a feature demonstrably needs them; use Android Photo Picker/system file picker where possible. Remove the redundant “Allow Camera, Mic & File Permissions” control from the meetings UI and default meeting mic/camera to off.

### P2 — Runtime warnings

Production logs show repeated Node `url.parse()` deprecation warnings and PostgreSQL SSL-mode warnings. Replace deprecated URL parsing and explicitly configure the intended PostgreSQL SSL mode after validating the Neon connection requirements.

## Existing automated validation observed

- GitHub PR validation workflow runs TypeScript checks, `npm test`, `npm run vercel-build`, API bundle smoke test, Android debug build and integrity/RBAC/tenant-isolation tests.
- Android release workflow builds debug and release APKs, uploads artifacts and publishes a signed GitHub release when signing secrets are present.
- The currently observed production deployment is READY.
- PR #16 has green Typecheck/regression/production-bundle validation and a successful Vercel check, but remains unmerged at audit time.

These checks do not yet prove every UI option, every API route, every role workflow, or real Android push/media/permission behaviour.

## Certification work plan

1. P0 reliability: replace serverless SSE with shared/reconnectable event delivery; fix admission-number conflict handling.
2. Identity lifecycle: directory picker, idempotent provisioning/linking, secure first-login password reset and recovery, lock/archive/promotion lifecycle.
3. Notifications and meetings: recipient resolution, persisted bell notifications, FCM device registration/delivery, class/section filters, meeting mic/camera off by default.
4. Audit history: server-side audit coverage and filtered sidebar history.
5. Module-by-module API/data-flow audit: map every route, view, option, permission, database table, integration, role and tenant boundary; remove dummy/demo-only handlers and connect real persistence or clearly mark unsupported options.
6. Cross-platform parity: web, Android APK and offline/reconnect flows against the same backend.
7. Release gate: clean CI, integration tests with disposable PostgreSQL, security/RBAC/tenant tests, Android signed release, Vercel preview smoke tests, production health checks and post-deploy runtime error review.

## Release decision

**Not yet certified for public-domain launch.** Do not purchase/connect `www.teqverse.in` until P0/P1 items are fixed and the full cross-platform acceptance checklist passes. This document is an audit baseline, not a claim that all modules have already been tested.
