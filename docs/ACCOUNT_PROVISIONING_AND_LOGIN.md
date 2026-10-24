# TEQVERSE School Management ERP — Account Provisioning & Multi-Identifier Login Policy

**Document Reference:** `docs/ACCOUNT_PROVISIONING_AND_LOGIN.md`  
**System Layer:** Identity Management, Security & Authentication  
**Authoritative Routes:** `server/routes/erpRoutes.ts`, `server/routes/identityRoutes.ts`, `server/routes/authRoutes.ts`  
**Compliance Standard:** NIST SP 800-63B Digital Identity Guidelines & OWASP ASVS 4.0

---

## 1. Executive Summary

TEQVERSE ERP provides automated, tenant-isolated user provisioning for Students, Parents/Guardians, and Staff members upon admission or profile onboarding. All provisioning operations adhere to institution-defined identity policies, enforce unique normalized usernames, generate cryptographically secure temporary passwords or activation tokens, and support multi-identifier authentication across Username, Mobile Number, and Email.

---

## 2. Automated Account Provisioning Workflows

### 2.1 Student Account Auto-Provisioning
When an authorized administrator creates a student via `POST /api/v1/students` or bulk imports via `POST /api/v1/students/bulk-import`:
1. **Policy Verification:** Checks `identity_policies.auto_provision_students` for the tenant.
2. **Deterministic Unique Username:** Generates username following institution format: `{PREFIX}.{NAME_SLUG}.{SEQUENCE}` (e.g. `stu.aarav.5222`).
3. **Username Normalization & Validation:** Validated against `^[A-Za-z0-9.@]+$` (3-64 characters).
4. **Credential Generation:** Creates 12-character high-entropy temporary password (`scrypt` hash with 16-byte random salt).
5. **Entity Linkage:** User record links `linked_entity_type = 'Student'`, `linked_entity_id = studentId`, and `student_id = studentId`.
6. **Phone Inheritance:** Inherits student contact number (or primary parent phone) to support mobile identity resolution.
7. **Activation Status:** Sets `status = 'Pending Activation'` (or `'Active'` if activation disabled). Generates `activation_token` with 48h expiry.

### 2.2 Parent / Guardian Account Auto-Provisioning & Sibling Deduplication
Parents are provisioned via `provisionOrLinkParentAccount()` in `server/routes/identityRoutes.ts`:
1. **Deduplication Check:** Checks for an existing parent in the institution matching normalized phone (`normalizeMobileNumber()`) or normalized email (`LOWER(email)`).
2. **Existing Account Match (Sibling Linking):**
   - If an account exists, appends the new `studentId` to `linked_student_ids` (JSONB array).
   - Updates PostgreSQL `users SET linked_student_ids = $1, updated_at = NOW() WHERE id = $2`.
   - Returns `{ userId, username, linkedStudentIds, createdNew: false, existingAccountLinked: true }`.
   - Prevents duplicate accounts when families have 2+ children in the institution.
3. **New Parent Account Creation:**
   - Generates unique username: `par.{NAME_SLUG}.{RANDOM}` (e.g. `par.rajeshsh.5117`).
   - Links `linked_student_ids: [studentId]`, `student_id: studentId`, `role: 'Parent'`.
   - Emits an immutable audit event in `user_audit_events`.

### 2.3 Staff & Faculty Account Provisioning
When a faculty member is registered via `POST /api/v1/staff`:
1. Auto-provisions login credentials for roles (`Teacher`, `Class Teacher`, `Accountant`, `Librarian`, `Transport Manager`, etc.).
2. Generates username `tea.{SLUG}.{RAND}` or `stf.{SLUG}.{RAND}`.
3. Anti-escalation check: Principals and ordinary staff cannot provision `Super Admin` or `School Admin` accounts.

---

## 3. Multi-Identifier Authentication Engine

The login endpoint `POST /api/auth/login` dynamically supports three distinct login identifier formats:

```
[Raw User Input]
       │
       ▼
[parseLoginIdentifier()]
       ├── Starts with '+' or digits only? ────────► 'mobile'   (normalize 10-digit Indian subscriber / E.164)
       ├── Contains '@' and domain dot?   ────────► 'email'    (canonical lowercase)
       └── Alphanumeric with '.' or '@'?   ────────► 'username' (validated ASCII)
```

### 3.1 Login by Username
- Exact match on `LOWER(username) = LOWER($1)`.
- Returns user profile, tenant details, and signed JWT token.

### 3.2 Login by Mobile Number
- Extracts digits (`\D` stripped), normalizes country code (+91 / 0 prefix handling).
- Executes regex match in PostgreSQL: `REGEXP_REPLACE(u.phone, '\D', '', 'g') LIKE '%' || $2`.
- **Ambiguity Detection:** If multiple accounts in the institution share the same mobile number (e.g., Parent, Child 1, Child 2 all registered under the parent's phone):
  - Returns `HTTP 409 AMBIGUOUS_IDENTITY`:
    ```json
    {
      "error": "Multiple accounts are associated with this identifier. Please log in using your unique Username.",
      "code": "AMBIGUOUS_IDENTITY"
    }
    ```
  - Eliminates identity misattribution and unauthorized child-impersonation of guardian accounts.
- If unique match: proceeds to verify password and generates session token.

### 3.3 Login by Email
- Matches `LOWER(email) = LOWER($1)`.
- If shared across multiple records: returns `HTTP 409 AMBIGUOUS_IDENTITY`.
- If unique match: validates password and issues session token.

---

## 4. Session Revocation & Security Audit

- **Immediate Session Revocation:** When an administrator suspends or deactivates a user (`PUT /api/v1/identity/users/:id/status`), all active sessions in `user_sessions` are flagged `is_revoked = TRUE`.
- Any subsequent request presenting that JWT is rejected immediately with `HTTP 401 SESSION_REVOKED` or `HTTP 403 ACCOUNT_SUSPENDED`.
- Every creation, activation, failed login attempt, lockout, and password reset is immutably logged to `user_audit_events` with client IP and user agent.
