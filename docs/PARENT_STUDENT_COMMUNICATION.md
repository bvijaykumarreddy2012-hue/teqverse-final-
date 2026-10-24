# Parent & Student Communication, Feedback, Requests, and Complaints

## 1. Overview
The **Parent & Student Communication, Feedback, Requests, and Complaints** module (`service_requests` and `request_replies` PostgreSQL tables + `/api/v1/requests` REST API) provides a unified, server-authorized communication channel between Parents, Students, Teachers, Accounts, HR, and Institution Administration.

## 2. Supported Request Types & Categories

### Request Types (`type`)
- `FEEDBACK` — Constructive academic or institutional feedback
- `COMPLAINT` — Formal grievance or issue requiring investigation and resolution
- `INFORMATION_REQUEST` — General or academic inquiry
- `DOCUMENT_REQUEST` — Student or Parent request for certificates, transcripts, bona fide letters, or fee statements
- `CERTIFICATE_REQUEST` — Transfer Certificate, Character Certificate, or Study Certificate request
- `MEETING_REQUEST` — Request for a parent-teacher meeting or callback

### Request Categories (`category`)
- `ACADEMIC` — Homework, curriculum, timetable, examinations, class performance
- `FEES` — Fee structure, receipts, concessions, payment discrepancies
- `DOCUMENTS` — Official school records, certificates, transcripts
- `CERTIFICATES` — Bonafide, Transfer, Character, or Migration certificates
- `MEETING` — Scheduled callback or PTM appointment
- `TRANSPORT` — Bus route, stop timing, transport safety
- `DISCIPLINE` — Conduct or behavioral concerns
- `FACILITY` — Infrastructure, labs, library, sanitation
- `HR` — Staff-related administrative queries
- `GENERAL` — General inquiries

---

## 3. Request Lifecycle & State Machine

Every service request follows a strict server-enforced state machine:
- `SUBMITTED` — Initial state when created by a Parent or Student
- `ACKNOWLEDGED` — Marked as received by an authorized staff member or administrator
- `ASSIGNED` — Routed to a specific department (`ACADEMICS`, `ACCOUNTS`, `HR`, `ADMINISTRATION`) or staff member
- `IN_PROGRESS` — Actively being handled
- `WAITING_FOR_USER` — Requires additional input or document upload from the Parent/Student
- `RESOLVED` — Resolution provided with `resolution_notes` and `resolved_by` timestamp
- `REJECTED` — Declined with mandatory `rejection_reason`
- `CLOSED` — Final archival state

### Valid State Transitions
| Current Status | Allowed Next Statuses |
|---|---|
| `SUBMITTED` | `ACKNOWLEDGED`, `ASSIGNED`, `IN_PROGRESS`, `WAITING_FOR_USER`, `RESOLVED`, `REJECTED` |
| `ACKNOWLEDGED` | `ASSIGNED`, `IN_PROGRESS`, `WAITING_FOR_USER`, `RESOLVED`, `REJECTED` |
| `ASSIGNED` | `IN_PROGRESS`, `WAITING_FOR_USER`, `RESOLVED`, `REJECTED` |
| `IN_PROGRESS` | `WAITING_FOR_USER`, `RESOLVED`, `REJECTED`, `CLOSED` |
| `WAITING_FOR_USER` | `IN_PROGRESS`, `RESOLVED`, `REJECTED`, `CLOSED` |
| `RESOLVED` | `CLOSED`, `IN_PROGRESS` (Reopen) |
| `REJECTED` | `CLOSED`, `IN_PROGRESS` (Reopen) |
| `CLOSED` | `IN_PROGRESS` (Reopen) |

Invalid state transitions are rejected server-side with `HTTP 400 INVALID_STATUS_TRANSITION`.

---

## 4. Role-Based Visibility & Confidentiality Rules

1. **Tenant Isolation:** Every query and mutation is scoped to `req.user.institutionId` (derived strictly from the verified JWT session). Cross-institution access returns `HTTP 404` or `HTTP 403`.
2. **Parent & Student Ownership:**
   - Students can view and reply only to requests they created or that target their student profile.
   - Parents can view and reply only to requests they created or that pertain to their linked children (`student_id`).
3. **Confidential Complaints (`is_confidential = true` or `FEES` / `HR` categories):**
   - Teachers (`Teacher`, `Class Teacher`, `Staff`) are strictly blocked from viewing confidential requests or requests in `FEES` and `HR` categories unless the request is explicitly assigned to their user ID (`assigned_to_user_id`).
   - Accounts staff (`Accountant`, `Cashier`, `Finance Manager`) can access `FEES` and `DOCUMENTS` requests.
   - HR Manager and Institution Admins (`Super Admin`, `School Admin`, `Institution Admin`, `Principal`, `Vice Principal`) can access and assign all requests within their institution.
4. **Internal Staff Remarks (`is_internal = true`):**
   - Authorized staff can post internal remarks on a request thread (`POST /api/v1/requests/:id/replies` with `isInternal: true`).
   - Internal remarks are stripped server-side before returning request details to `Parent` or `Student` roles.

---

## 5. Automatic Notifications on Lifecycle Events
- When a staff member posts a non-internal reply (`POST /api/v1/requests/:id/replies`), an in-app and push notification (`category: 'REQUESTS'`) is automatically dispatched to the requester.
- When the status of a request changes (`PUT /api/v1/requests/:id/status`), the requester receives an immediate notification containing the updated status and resolution/rejection remarks.
