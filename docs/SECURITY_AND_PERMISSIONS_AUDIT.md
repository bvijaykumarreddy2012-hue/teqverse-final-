# TEQVERSE School Management ERP — Security, Roles & Permissions Audit

**Document Reference:** `docs/SECURITY_AND_PERMISSIONS_AUDIT.md`  
**Audit Scope:** Server-side Authorization, Role-Based Access Control (RBAC), Multi-Tenant Isolation, Authentication & Token Lifecycle, Credential Security  
**Audit Standard:** Fail-Closed Least-Privilege Architecture (Zero Trust within Tenant Boundaries)  
**Status:** Audit Completed; All Discovered Security Vulnerabilities Remediated & Validated  

---

## 1. Master Role-Based Access Control (RBAC) Matrix

TEQVERSE School Management ERP defines 15 canonical institutional roles. Under the Fail-Closed security architecture, any module or action not explicitly granted in this matrix is strictly denied (`return false`).

### Permission Legend
- **`V`**: View (Read records & dashboards)
- **`C`**: Create (Add new records/transactions)
- **`E`**: Edit (Update existing records)
- **`D`**: Delete (Remove or archive records)
- **`P`**: Print (Render printable templates, receipts, hall tickets)
- **`X`**: Export (Generate Excel, CSV, or bulk PDF files)
- **`A`**: Approve (Sign off on leaves, marks, fee concessions, or circulars)

---

### Institutional RBAC Matrix

| Role | Dashboard & Briefing | Students Directory | Fees & Treasury | Exams & Academics | Staff HR & Payroll | Transport & Logistics | Library | Security & Admin Settings |
|---|---|---|---|---|---|---|---|---|
| **Super Admin** | `V, P, X` | `V, C, E, D, P, X` | `V, C, E, D, P, X, A` | `V, C, E, D, P, X, A` | `V, C, E, D, P, X, A` | `V, C, E, D, P, X` | `V, C, E, D, P, X` | `V, C, E, D, P, X, A` |
| **School Admin** | `V, P, X` | `V, C, E, D, P, X` | `V, C, E, D, P, X, A` | `V, C, E, D, P, X, A` | `V, C, E, D, P, X, A` | `V, C, E, D, P, X` | `V, C, E, D, P, X` | `V, C, E, P, X` |
| **Principal** | `V, P, X` | `V, C, E, P, X` | `V, P, X` | `V, C, E, P, X, A` | `V, C, E, P, X, A` | `V, P, X` | `V, P, X` | `V, P` (Read-only policies) |
| **Vice Principal** | `V, P, X` | `V, C, E, P, X` | `V, P` | `V, C, E, P, X, A` | `V, E, P` | `V, P` | `V, P` | *Denied* |
| **Admin Officer** | `V, P` | `V, C, E, P, X` | `V, C, P` | `V, P` | `V, C, E, P` | `V, C, E, P` | `V, P` | *Denied* |
| **Accountant** | `V, P` | `V, P` | `V, C, E, P, X` | *Denied* | `V, C, E, P, X` (Payroll) | `V, P` | *Denied* | *Denied* |
| **Cashier** | `V` | `V, P` | `V, C, P` | *Denied* | *Denied* | *Denied* | *Denied* | *Denied* |
| **Teacher** | `V` | `V, P` | *Denied* | `V, C, E, P` (Marks only) | *Denied* | *Denied* | `V` | *Denied* |
| **Class Teacher** | `V` | `V, P` | *Denied* | `V, C, E, P, A` | *Denied* | *Denied* | `V` | *Denied* |
| **Staff (General)** | `V` | *Denied* | *Denied* | *Denied* | *Denied* | *Denied* | *Denied* | *Denied* |
| **Librarian** | `V` | `V, P` | *Denied* | *Denied* | *Denied* | *Denied* | `V, C, E, D, P, X` | *Denied* |
| **Transport Manager** | `V` | `V, P` | *Denied* | *Denied* | *Denied* | `V, C, E, D, P, X` | *Denied* | *Denied* |
| **Receptionist** | `V` | `V, C, P` (Admissions) | *Denied* | *Denied* | *Denied* | *Denied* | *Denied* | *Denied* |
| **Student** | `V` (Own portal) | *Denied* (Own profile only) | `V, P` (Own receipts) | `V, P` (Own marks/admit) | *Denied* | `V` (Own route) | `V` | *Denied* |
| **Parent** | `V` (Ward portal) | *Denied* (Ward profile only) | `V, P` (Ward receipts) | `V, P` (Ward marks) | *Denied* | `V` (Ward route) | *Denied* | *Denied* |

---

## 2. Server-Side Protected API Endpoints Audit

Every backend endpoint was audited for authentication, authorization middleware, input sanitization, and tenant scoping.

### 2.1 Identity & Access Management Endpoints (`server/routes/identityRoutes.ts`)

| Endpoint | Method | Required Roles | Checks & Security Controls | Status |
|---|---|---|---|---|
| `/api/v1/identity/users` | `GET` | Authenticated | Scoped strictly to `user.institutionId`. Masks password hashes and salt. | `VERIFIED` |
| `/api/v1/identity/users` | `POST` | Super Admin, School Admin, Principal | Validates email, mobile format. Enforces role hierarchy (Non-Super Admin cannot create Super Admin). | `VERIFIED` |
| `/api/v1/identity/users/bulk-commit` | `POST` | Super Admin, School Admin, Principal | Atomic transaction. Validates role hierarchy on all imported rows before write. | `VERIFIED` |
| `/api/v1/identity/users/:userId/role` | `PUT` | Super Admin, School Admin | Blocks self-role modification. Restricts assigning Super Admin strictly to existing Super Admin actors. | `VERIFIED` |
| `/api/v1/identity/users/:userId/status` | `PUT` | Super Admin, School Admin | Prevents deactivating root admin accounts. Scoped to `user.institutionId`. | `VERIFIED` |
| `/api/v1/identity/policy` | `GET` | Authenticated | Returns institution password complexity and session timeout settings. | `VERIFIED` |
| `/api/v1/identity/policy` | `PUT` | Super Admin | Updates password complexity rules and auto-lock threshold. | `VERIFIED` |

---

### 2.2 ERP Core Endpoints (`server/routes/erpRoutes.ts`)

| Endpoint | Method | Required Roles | Security Controls & Tenant Isolation | Status |
|---|---|---|---|---|
| `/api/v1/students` | `GET` | Authenticated (`students:view`) | Filtered by `institution_id = user.institutionId`. Sanitizes query inputs. | `VERIFIED` |
| `/api/v1/students` | `POST` | Authenticated (`students:create`) | Validates admission number uniqueness within tenant. Prevents cross-tenant ID collisions. | `VERIFIED` |
| `/api/v1/students/:id` | `PUT` | Authenticated (`students:edit`) | Asserts `WHERE id = $1 AND institution_id = $2`. Prevents cross-tenant edits. | `VERIFIED` |
| `/api/v1/students/:id` | `DELETE` | Super Admin, Admin, Principal | Soft delete with audit log entry. Restricted from non-administrative roles. | `VERIFIED` |
| `/api/v1/attendance` | `GET` | Authenticated | Scoped by `institution_id` and optional `class_id` / `date`. | `VERIFIED` |
| `/api/v1/attendance/mark` | `POST` | Super Admin, Admin, Principal, Teacher | Validates targeted student belongs to caller's `institution_id`. Rejects foreign students. | `VERIFIED` |
| `/api/v1/fees/collect` | `POST` | Super Admin, Admin, Accountant, Cashier | Verifies student institution ownership. Idempotent payment processing. | `VERIFIED` |
| `/api/v1/classes` | `POST` / `PUT` / `DELETE` | Super Admin, Admin, Principal | Scoped to tenant. Rejects deleting classes with active enrolled students. | `VERIFIED` |
| `/api/v1/exams` | `POST` / `PUT` / `DELETE` | Super Admin, Admin, Principal, Teacher | Marks entry restricted to assigned teachers. Term deletion restricted to admins. | `VERIFIED` |
| `/api/v1/diagnostics` | `GET` | Super Admin | Excludes database connection string and credentials. Returns sanitized health indicators. | `VERIFIED` |

### 2.4 Document Vault Endpoints (`server/routes/documentRoutes.ts`)

| Endpoint | Method | Security Controls | Status |
|---|---|---|---|
| `/api/v1/documents/upload` | `POST` | Inspects magic bytes (%PDF, PNG, JPG), enforces 15MB limit, computes exact SHA-256 checksum, scopes to tenant and guardian boundaries. | `VERIFIED` |
| `/api/v1/documents` | `GET` | Filtered strictly to tenant. Parent roles restricted to linked student IDs. | `VERIFIED` |
| `/api/v1/documents/:id/download` | `GET` | Validates HMAC-SHA256 signature and 15-minute expiration timestamp. Streams binary payload byte-for-byte. | `VERIFIED` |
| `/api/v1/documents/:id/signed-url` | `GET` | Generates short-lived signed token after verifying caller tenant and role/guardian permission. | `VERIFIED` |
| `/api/v1/documents/:id` | `DELETE` | Soft-deletes document record (`is_deleted = TRUE`). Restricted from unauthorized students and parents. | `VERIFIED` |

---

### 2.5 Virtual Classrooms & Live Meetings (`server/routes/meetingRoutes.ts`)

| Endpoint | Method | Security Controls | Status |
|---|---|---|---|
| `/api/v1/meetings` | `POST` | Restricted to authorized host roles (`isHostRole`). Students and parents strictly forbidden (HTTP 403 `FORBIDDEN_HOST_ONLY`). | `VERIFIED` |
| `/api/v1/meetings/:id/join` | `POST` | Enforces tenant match, active meeting status, and student class/grade eligibility (`FORBIDDEN_CLASS_MISMATCH`). Logs attendance. | `VERIFIED` |
| `/api/v1/meetings/:id/leave` | `POST` | Calculates attendance duration in `meeting_participants` idempotently based on join timestamp. | `VERIFIED` |
| `/api/v1/meetings/:id/end` | `POST` | Restricted to Host/Admin. Transitions meeting to `ENDED` and prevents subsequent joins (`MEETING_ENDED_OR_CANCELLED`). | `VERIFIED` |
| `/api/v1/meetings/:id/attendance` | `GET` | Restricted to Host/Admin. Returns verified attendee roster and duration stats. | `VERIFIED` |

---

## 3. Multi-Tenant Data Isolation Architecture

Data isolation between institutions is maintained through architectural controls:

1. **Mandatory Tenant Scoping (`institution_id`):**
   - Every primary data table (`students`, `staff`, `classes`, `attendance`, `fee_payments`, `exams`, `documents`, `virtual_meetings`, `meeting_participants`, `user_audit_events`) includes a non-nullable `institution_id` foreign key.
   - All SQL queries generated by the server enforce `WHERE institution_id = $1` parameterized by the authenticated caller's verified JWT claims.
2. **Defensive PostgreSQL Upserts:**
   - Raw `ON CONFLICT (id) DO UPDATE` statements are hardened with upfront collision detection. If an entity UUID already exists in another tenant, the request is terminated immediately with HTTP 403 `TENANT_VIOLATION`.
   - Update clauses include `WHERE {table}.institution_id = EXCLUDED.institution_id` to guarantee that PostgreSQL never overwrites foreign tenant records.
3. **Session Tenant Pinning:**
   - The user's `institutionId` is signed into the cryptographic JWT payload at login time. Frontend clients cannot alter their `institutionId` in subsequent requests without invalidating the cryptographic signature.
4. **Guardian Ownership Filtering:**
   - For `Parent` and `Student` callers, access to student records and student documents is filtered against their verified `linked_student_ids` or `student_id`. Access to unrelated students is blocked with HTTP 403 `FORBIDDEN_NOT_GUARDIAN`.

---

## 4. Authentication, Session & Credential Security

1. **Password Hashing:**
   - Passwords are encrypted using `scrypt` with cryptographically generated unique salts (16 bytes random hex) and PBKDF2 backward compatibility.
2. **Token Lifecycle & Revocation:**
   - Authoritative sessions issue HMAC-SHA256 JWT tokens with a 24-hour expiration window.
   - Session revocation in `user_sessions` invalidates active tokens immediately upon user suspension or password reset.
3. **Brute-Force & Rate Limiting:**
   - IP-based rate limiting on `/api/auth/login` restricts requests to 10 attempts per minute per IP address (`loginLimiter`).
   - Accounts are locked after 5 consecutive failed attempts, requiring Super Admin unlock or one-time token recovery.
4. **Multi-Identifier Ambiguity Protection:**
   - Mobile and email logins query matching records; if more than one user in the institution shares the identifier, the request returns HTTP 409 `AMBIGUOUS_IDENTITY`, preventing unauthorized cross-account access.
5. **Credential Protection:**
   - Passwords and connection strings are barred from logs and administrative diagnostics endpoints.

