# API Domain Coverage Matrix (initial source audit)

This is a source-level inventory of routes visible in `server/routes/erpRoutes.ts` and `server/routes/syncRoutes.ts` on the PR #75 head. A route's existence does **not** prove that every screen uses it, that all fields are persisted, or that the endpoint has complete tenant isolation. Those require handler review and integration tests.

## Existing direct REST route families observed

| Domain | Observed routes | Coverage status for API-only cutover |
|---|---|---|
| Students | `GET/POST /api/v1/students`, `GET/PUT/DELETE /students/:id`, restore, lifecycle, schemes, issued-items, certificates | Partial: inspect full profile/documents/guardian and all write flows |
| Staff | `GET/POST /api/v1/staff`, `PUT/DELETE /staff/:id`, lifecycle, qualifications, employment-history | Partial: salary, payroll, leave, attendance and all staff sub-records need explicit mapping |
| Attendance | `GET /attendance`, `POST /attendance/mark`, defaulters, alerts | Partial: staff attendance, biometric punches, corrections, approvals and aggregate reports need mapping |
| Fees | `GET /fees/payments`, reconciliation, `POST /fees/collect` | Partial: fee heads, schedules, concessions, refunds, receipts, wallets and reports need mapping |
| Classes | `GET/POST /classes`, `PUT/DELETE /classes/:id` | Partial: sections, subjects, rooms, academic configuration and timetable relationships need mapping |
| Exams | `GET/POST /exams`, `PUT/DELETE /exams/:id`, exam marks and bulk marks | Partial: schedules, question papers, report cards, grading rules and results need mapping |
| Institution | `GET/PUT /institution` | Partial: full settings, branding, academic year, preferences and onboarding state need mapping |
| Roles / permissions | Some sync push permission checks and route-specific role guards observed | Partial: direct CRUD/read API for users, custom roles, permission matrix, assignments and audit needs mapping |
| Library | Books and circulations GET/POST routes | Partial: book issues, returns, fines, reservations, catalog metadata and all edits/deletes need mapping |
| Transport | Vehicles GET/POST/DELETE routes | Partial: routes, stops, assignments, GPS, drivers, trips and maintenance need mapping |
| Hostel | Allocations and leaves GET/POST routes | Partial: blocks, rooms, capacities, fees, wardens and update/delete flows need mapping |
| Admissions | Enquiries GET/POST routes | Partial: admission applications, documents, review workflow, conversion and status updates need mapping |
| Academics | Homework GET/POST; timetable GET/PUT; teacher-subject assignment GET/POST/DELETE | Partial: syllabus, lesson plans, class diary, homework submissions and calendar need mapping |
| Events | GET/POST /events | Partial: calendar CRUD, notifications, audiences and attachments need mapping |
| Inventory | Assets GET/POST | Partial: stock movements, distributions, purchase, vendors, categories and adjustments need mapping |
| Accounts | Campus vouchers GET/POST/workflow | Partial: chart of accounts, ledgers, journals, reconciliation and financial reports need mapping |
| Certificates | Student certificates and custody request/approval/handover routes | Partial: issuance lifecycle, templates, document storage and audit need mapping |
| Notifications | Device-token registration and send routes | Partial: in-app notification inbox, read state, preferences and delivery history need mapping |
| Sync | Events, push, pull, status, conflicts, backup routes | Not acceptable as final business-data persistence path under API-only requirement; replace client outbox model with direct domain API writes |

## Store fields requiring explicit endpoint/table mapping

The current `SchoolStoreData` type is open-ended (`[key: string]: any`) and the store service contains many additional arrays/objects beyond its declared interface. The migration inventory must inspect all references and include at least:

- Core: profile, students, parents/guardians, staff, appUsers, roles, permission settings, audit logs.
- Academics: classes, subjects, syllabus, timetables, exams, exam schedules, marks, question papers, homework, calendar events.
- Finance: fee heads, payments/feePayments, vouchers, payroll policy, salary structures, payroll records, punctuality rules and deductions.
- Attendance: student attendance, staff attendance, biometric punches, processed daily attendance, half-day approvals, corrections and leave requests.
- Operations: books, book issues/circulations, vehicles, bus routes, hostel blocks/rooms/allocations/leaves, inventory, inventory transactions, item distributions, certificates, meetings, events.
- Platform/configuration: AI settings, OCR documents, AI audit logs, sticky notes/notes, communication logs, WhatsApp messages, notifications, backups and integration settings.

## Required next engineering step

Before changing `App.tsx` or deleting local persistence, complete a property-by-property matrix from every `SchoolStoreData` initializer, mutation and view consumer to:
1. Exact API method/path and typed request/response.
2. PostgreSQL table(s), institution foreign key and transaction boundary.
3. Server-side permission module/action and linked-record scope.
4. Pagination/filtering contract and revision/change notification.
5. Automated API integration test and cross-tenant negative test.

Mark a field **not supported** if no complete durable API path exists. Do not emulate missing endpoints through generic sync push or a whole-store blob write.
