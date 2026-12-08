# TEQVERSE Complete ERP — Single-PR Delivery Contract

## Delivery rule
All work in this release is developed on `release/complete-five-role-erp-single-pr`, based on `main`, and submitted as exactly one final pull request. Do not open feature PRs for this scope. Do not merge partial work into `main`. The final PR is opened only after implementation and validation are complete.

## Canonical application roles
The only user-facing application roles are:
1. **Developer** — TEQVERSE platform owner/operator. Global platform access, client/school lifecycle, client staff and operational data access subject to audited grants, access approvals/denials, support/service requests, technical monitoring, quotations, invoices, payment status/collection, backups, imports/exports, audit history and platform analytics.
2. **Principal** — school-wide executive oversight, dashboard analytics and drill-down to authorized school records, student/teacher attendance, academic performance, fee status, reports and events.
3. **School Admin** — school operations including admissions, student/parent records, staff administration, daily attendance and leave, fee collection and dues, health follow-up, transport/vehicles, events and operational reports.
4. **Teacher** — assigned classes, subjects and students only; timetable, attendance, syllabus/lesson progress, homework, examinations, evaluation, marks and academic progress.
5. **Parent** — one parent identity can be linked to multiple children in the same or explicitly authorized school relationships; each child has a separate view of attendance, marks, results, subject syllabus/PDFs, portfolio, timetable, homework, fee information, transport/admission requests and feedback/teacher communication.

Internal implementation labels or legacy records must not silently grant extra privileges. Any legacy-role conversion requires an explicit, tested migration mapping and audit trail. Unknown roles must fail closed.

## Authentication and session requirements
- Refreshing/reopening a tab must restore a still-valid server-confirmed session; it must not log the user out merely because the page reloaded.
- Explicit logout revokes the server session and clears client credentials.
- Inactivity logout is configurable; the requested default is five minutes, with a visible warning and server-side enforcement. The timeout must not be confused with browser refresh.
- A revoked, expired, suspended, deactivated or otherwise invalid account must not be restored from browser storage.
- Production PostgreSQL remains authoritative for users and sessions; database lookup failure fails closed without deleting the client session token as a side effect.

## Data, tenant isolation and validation
- PostgreSQL-backed APIs are authoritative for production records; browser cache is not the source of truth.
- Every school-owned query and mutation is tenant-scoped and authorization-checked server-side.
- A parent-to-children relationship is represented explicitly and supports siblings without duplicate parent accounts. Student identity uniqueness is scoped to the correct school and admission identity.
- Validate all inputs server-side; prevent cross-school reads/writes, duplicate admissions/guardians, orphaned links and unauthorized exports.
- Imports, backups, restores and bulk changes require preflight validation, transaction safety where applicable, audit records and clear failure reporting.

## Dashboards and interaction requirements
- Developer dashboard: school/client directory, client status and activity, support queue, technical health/logs, access grants and requests, finance, backups, import/export, audit and geographic/performance charts. Sensitive data actions must be permissioned and audited.
- Principal dashboard: KPI cards and trend charts for enrolment, attendance, staff, fees and academics. Clicking a chart segment must navigate to the matching filtered detail view while preserving school scope.
- School Admin dashboard: actionable daily operations and pending queues for admissions, attendance, leave, fees, health follow-up and transport.
- Teacher dashboard: only assigned classes/subjects, today's timetable, attendance completion, syllabus progress, assessments and pending marking.
- Parent portal: child switcher, per-child progress and portfolio, live server-backed updates, syllabus resources, requests and feedback.
- Every visible action must perform its advertised operation, show loading/success/error states, and respect the same server authorization as its navigation entry.

## Required verification before the single PR
1. TypeScript typecheck and production frontend/server/API builds.
2. Authentication tests: login, refresh restore, explicit logout, revoked session, expiry, five-minute idle warning/logout, suspended account and database outage.
3. Role matrix tests for all five canonical roles, including direct API calls and navigation/action denial.
4. Tenant-isolation tests across two schools for students, parents, staff, fees, attendance, reports, imports and backups.
5. Parent-family tests: one parent with two or three children, no duplicate parent creation, correct child switching and no cross-family leakage.
6. Principal chart drill-down and School Admin operational workflow tests.
7. Teacher assignment-scope, timetable, attendance, syllabus and marks tests.
8. Backup/restore integrity, import validation, audit coverage and regression suite.
9. Production health check and Hostinger deployment smoke tests. Android packaging is run only after web/API release gates pass.

## Completion criteria
The single final PR must include the implementation, safe database migrations, automated regression tests and a verification report. Passing a build alone is not proof that the requested workflows are complete. Any blocked live-production check must be identified honestly in the PR; do not claim it passed without evidence.
