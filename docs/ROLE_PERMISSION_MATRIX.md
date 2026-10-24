# TEQVERSE School Management ERP — Role & Permission Matrix (Fail-Closed RBAC)

**Document Reference:** `docs/ROLE_PERMISSION_MATRIX.md`  
**System Architecture:** Enterprise 15-Role Institutional RBAC with Fail-Closed Authorization  
**Authoritative Source:** `src/services/permissionService.ts` & `server/middleware/auth.ts`  
**Compliance Standard:** ISO/IEC 27001 Principle of Least Privilege (PoLP)

---

## 1. Executive Summary & Security Constitution

TEQVERSE ERP implements an enterprise-grade, server-enforced, 15-role Role-Based Access Control (RBAC) architecture. Under the **Fail-Closed Principle**, any operation, module, or API route not explicitly whitelisted for a role is strictly denied (`HTTP 403 FORBIDDEN_ACTION`). Client-side state (such as localStorage or UI toggles) is never trusted; all sensitive actions verify JWT claims, institution tenancy, and database account status (`Active`, `Suspended`, `Deactivated`) on every invocation.

---

## 2. Standard 15-Role Hierarchy

| # | Role Identifier | Canonical Scope | Primary Operational Responsibility |
|---|---|---|---|
| 1 | **Super Admin** | Global / Multi-Campus | Full institutional sovereignty, tenant configuration, licensing, root audit logs |
| 2 | **School Admin** | Institution-Wide | Full administrative authority across campus academics, finance, HR, and infrastructure |
| 3 | **Principal** | Institutional Executive | High-level academic, staffing, and administrative leadership with financial oversight |
| 4 | **Vice Principal** | Academic Leadership | Curricular oversight, exam approval, timetable coordination, faculty supervision |
| 5 | **Class Teacher** | Classroom Lead | Attendance roster, report card generation, class student management, parent communication |
| 6 | **Teacher** | Faculty / Instruction | Subject lesson plans, marks entry, live classes, student assignment assessment |
| 7 | **Accountant** | Treasury & Billing | Fee collections, receipts, expense ledgers, financial reconciliations, daybook |
| 8 | **Cashier** | Counter Transactions | Daily counter fee payments, instant cash receipt generation, session totals |
| 9 | **HR / Staff Admin** | Human Resources | Employee directory, payroll processing, biometric punch logs, leave approvals |
| 10 | **Librarian** | Media & Library | Book acquisitions, Dewey cataloging, barcode circulation, overdue fine receipts |
| 11 | **Transport Manager** | Fleet & Logistics | Bus routes, stops, vehicle tracking, GPS telematics, driver rosters |
| 12 | **Hostel Warden** | Boarding / Lodging | Room allocations, mess billing, curfew attendance, visitor logs |
| 13 | **Receptionist** | Front Desk & Inquiries | Visitor gate passes, admission inquiries, appointment booking, phone circulars |
| 14 | **Student** | Self-Service | Own academic report card, timetable, fee statement, homework, live class join |
| 15 | **Parent** | Guardian Portal | Linked children records only, fee payments, report cards, teacher meetings, absence notices |

---

## 3. Exhaustive Module Permission Matrix

Legend: `V` = View/Read, `C` = Create, `E` = Edit/Update, `D` = Delete, `X` = Export/Download, `P` = Print, `A` = Approve

| Module Key | Super Admin | School Admin | Principal | Vice Principal | Teacher | Class Teacher | Accountant | Cashier | HR Admin | Librarian | Transport | Warden | Receptionist | Student | Parent |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `dashboard` | ALL | ALL | V,P,X | V,P,X | V | V | V | V | V | V | V | V | V | V | V |
| `today` | ALL | ALL | V,P,X | V,P | V | V | V | V | V | V | V | V | V | V | V |
| `students` | ALL | ALL | V,C,E,P,X | V,C,E,P,X | V | V,E | V,P | V | V | V,P | V,P | V,P | V,C,P | V* | V** |
| `admissions` | ALL | ALL | V,C,E,P,X | V,C,E | - | - | - | - | - | - | - | - | V,C,P | - | - |
| `classes` | ALL | ALL | V,C,E,P,X | V,C,E,P | V | V | - | - | - | - | - | - | - | - | - |
| `attendance` | ALL | ALL | V,C,E,A,P,X | V,C,E,A,P | V,C,E | V,C,E,A | - | - | - | - | - | - | - | V | V |
| `timetable` | ALL | ALL | V,C,E,P,X | V,C,E,P | V | V | - | - | - | - | - | - | - | V | V |
| `exams` | ALL | ALL | V,C,E,A,P,X | V,C,E,A,P | V,C,E | V,C,E | - | - | - | - | - | - | - | V,P | V,P |
| `hall-tickets` | ALL | ALL | V,C,P,X | V,C,P | V,P | V,P | - | - | - | - | - | - | - | V,P | V,P |
| `id-cards` | ALL | ALL | V,C,P,X | V,P | - | V,P | - | - | - | - | - | - | V,P | V,P | V,P |
| `certificates` | ALL | ALL | V,C,P,X | V,C,P | - | V,C,P | - | - | - | - | - | - | - | V,P | V,P |
| `fees` | ALL | ALL | V,P,X | - | - | - | V,C,E,P,X | V,C,P | - | - | - | - | - | V,P | V,P |
| `fee-history` | ALL | ALL | V,P,X | - | - | - | V,P,X | V,P | - | - | - | - | - | V,P | V,P |
| `fee-statement` | ALL | ALL | V,P,X | - | - | - | V,P,X | V,P | - | - | - | - | - | V,P | V,P |
| `fee-reports` | ALL | ALL | V,P,X | - | - | - | V,P,X | - | - | - | - | - | - | - | - |
| `accounts` | ALL | ALL | V,P,X | - | - | - | V,C,E,P,X | - | - | - | - | - | - | - | - |
| `staff` | ALL | ALL | V,C,E,P,X | V,P | - | - | - | - | V,C,E,P,X | V | - | - | - | - | - |
| `payroll` | ALL | ALL | V,P,X | - | - | - | - | - | V,C,E,P,X | - | - | - | - | - | - |
| `library` | ALL | ALL | V,P,X | - | V | V | - | - | - | V,C,E,D,P,X | - | - | - | V | - |
| `transport` | ALL | ALL | V,P,X | - | - | - | - | - | - | - | V,C,E,D,P,X | - | - | - | V |
| `hostel` | ALL | ALL | V,P,X | - | - | - | - | - | - | - | - | V,C,E,P,X | - | - | - |
| `inventory` | ALL | ALL | V,P,X | - | - | - | - | - | - | - | - | - | - | - | - |
| `meetings` | ALL | ALL | V,C,E,P,X | V,C,P | V,C,P | V,C,P | - | - | - | - | - | - | V,C,P | V | V |
| `events` | ALL | ALL | V,C,E,P,X | V,C,P | V,P | V,P | - | - | - | - | - | - | V,P | V | V |
| `documents` | ALL | ALL | V,C,E,D,P,X | V,C,E,P,X | V,C,P | V,C,P | V,P | - | V,C,P | V,P | - | - | - | V* | V** |
| `reports` | ALL | ALL | V,P,X | V,P | - | - | V,P,X | - | V,P,X | V,P | V,P | V,P | - | - | - |
| `settings` | ALL | ALL | V | - | - | - | - | - | - | - | - | - | - | - | - |

*\* `V*` (Student): Strictly filtered to their own single student profile.*  
*\*\* `V**` (Parent): Strictly filtered to their linked children (`linked_student_ids`). Access to any unlinked student yields `HTTP 403 FORBIDDEN_NOT_GUARDIAN`.*

---

## 4. Server-Side Enforcement Architecture

All endpoints mount the `authenticateToken` middleware and evaluate permissions through the `requirePermission(module, action)` or `requireRole(...roles)` guards:

1. **Extraction:** JWT payload extracted from `Authorization: Bearer <token>`, `x-access-token`, or secure HTTP-only cookie.
2. **Session Integrity:** Token SHA-256 hash verified against active sessions in PostgreSQL `user_sessions`. If `is_revoked === TRUE` or account is `Suspended`/`Deactivated`, immediate `401/403` returned.
3. **Tenant Scoping:** Caller `institutionId` enforced on every SQL query (`WHERE institution_id = $1`). Cross-institution parameters rejected with `403 TENANT_VIOLATION`.
4. **Ownership Filtering:** If caller is `Parent` or `Student`, allowed entity IDs resolved from `linked_student_ids` or `student_id`. Attempts to access records outside allowed set return `403 FORBIDDEN_NOT_GUARDIAN` or `403 FORBIDDEN_NOT_OWNER`.
5. **Anti-Escalation Safeguards:** Non-Super Admins cannot assign `Super Admin` role. Principals cannot modify `School Admin` accounts. Self-suspension or self-role-modification is blocked with `403 FORBIDDEN_SELF_MODIFICATION`.
