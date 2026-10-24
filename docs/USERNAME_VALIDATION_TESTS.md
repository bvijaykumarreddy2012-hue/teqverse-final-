# TEQVERSE School Management ERP — Username Validation Policy & Test Evidence

**Document Reference:** `docs/USERNAME_VALIDATION_TESTS.md`  
**Authoritative Implementation:** `src/utils/usernameValidation.ts`  
**Server Route Validation:** `server/routes/identityRoutes.ts`  
**Test Suite:** `tests/test-master-provisioning-username-docs-meetings.ts` (P4-01, P4-02, P4-03)

---

## 1. Specification & Validation Rules

Usernames in TEQVERSE ERP follow a strict, deterministic syntax policy designed to prevent identity ambiguity, Unicode spoofing, homoglyph injection, and SQL/LDAP manipulation:

1. **Allowed Character Set:** Only English uppercase letters (`A-Z`), lowercase letters (`a-z`), digits (`0-9`), periods (`.`), and at-signs (`@`) are permitted.
   ```regexp
   /^[A-Za-z0-9.@]+$/
   ```
2. **Strict Disallowed Characters:** Spaces, underscores (`_`), hyphens (`-`), slashes, colons, commas, hashes, exclamation marks, and all other punctuation are strictly rejected.
3. **Length Constraint:** Minimum 3 characters, maximum 64 characters.
4. **Punctuation Constraints:**
   - Must contain at least one alphanumeric character (cannot be punctuation-only).
   - Cannot start or end with a period (`.`) or at-sign (`@`).
   - Consecutive punctuation characters (`..`, `@@`, `.@`, `@.`) are forbidden.
   - Cannot contain more than one `@` symbol.
5. **Unicode & Normalization Guard:** Must be 100% standard printable ASCII (`\x21-\x7E`). Unicode homoglyphs (e.g. Cyrillic `а` / `о`) or strings altered by NFKC normalization are rejected.
6. **No Silent Mutation:** Invalid usernames are never silently rewritten into different identifiers; they return an explicit error and error code.

---

## 2. Test Execution Vectors & Results

### 2.1 Valid Usernames (Client & Server Accepted)

| Username Input | Classification | Result | Normalized Form |
|---|---|---|---|
| `student123` | Alphanumeric lowercase | **PASS** | `student123` |
| `teacher.01` | Dot-separated hierarchy | **PASS** | `teacher.01` |
| `parent@school` | Institution-scoped handle | **PASS** | `parent@school` |
| `staff01@campus.in` | Campus-domain username | **PASS** | `staff01@campus.in` |
| `admin.school01` | Departmental admin handle | **PASS** | `admin.school01` |

### 2.2 Invalid Usernames (Client & Server Rejected)

| Input Test Vector | Reason for Rejection | Error Code | Test Result |
|---|---|---|---|
| `student_01` | Contains forbidden underscore (`_`) | `INVALID_CHARACTERS` | **PASS (Rejected)** |
| `teacher-01` | Contains forbidden hyphen (`-`) | `INVALID_CHARACTERS` | **PASS (Rejected)** |
| `user name` | Contains internal whitespace | `USERNAME_CONTAINS_WHITESPACE` | **PASS (Rejected)** |
| `  student123` | Contains leading whitespace | `USERNAME_CONTAINS_WHITESPACE` | **PASS (Rejected)** |
| `student123  ` | Contains trailing whitespace | `USERNAME_CONTAINS_WHITESPACE` | **PASS (Rejected)** |
| `name#123` | Contains forbidden hash symbol | `INVALID_CHARACTERS` | **PASS (Rejected)** |
| `user!` | Contains exclamation mark | `INVALID_CHARACTERS` | **PASS (Rejected)** |
| `user/123` | Contains slash character | `INVALID_CHARACTERS` | **PASS (Rejected)** |
| `user:123` | Contains colon character | `INVALID_CHARACTERS` | **PASS (Rejected)** |
| `ab` | Length < 3 characters (too short) | `INVALID_LENGTH` | **PASS (Rejected)** |
| `a`.repeat(65) | Length > 64 characters (too long) | `INVALID_LENGTH` | **PASS (Rejected)** |
| `...` | Punctuation only | `PUNCTUATION_ONLY` | **PASS (Rejected)** |
| `.student` | Leading period | `LEADING_OR_TRAILING_PUNCTUATION` | **PASS (Rejected)** |
| `student.` | Trailing period | `LEADING_OR_TRAILING_PUNCTUATION` | **PASS (Rejected)** |
| `@teacher` | Leading at-sign | `LEADING_OR_TRAILING_PUNCTUATION` | **PASS (Rejected)** |
| `teacher@` | Trailing at-sign | `LEADING_OR_TRAILING_PUNCTUATION` | **PASS (Rejected)** |
| `student..01` | Consecutive periods (`..`) | `CONSECUTIVE_PUNCTUATION` | **PASS (Rejected)** |
| `user@@school` | Consecutive at-signs (`@@`) | `CONSECUTIVE_PUNCTUATION` | **PASS (Rejected)** |
| `user.@school` | Consecutive period and at-sign (`.@`) | `CONSECUTIVE_PUNCTUATION` | **PASS (Rejected)** |
| `user@school@campus` | Multiple at-signs | `MULTIPLE_AT_SYMBOLS` | **PASS (Rejected)** |
| `аdmin` (Cyrillic `а`) | Non-ASCII Unicode homoglyph | `UNICODE_LOOKALIKE_FORBIDDEN` | **PASS (Rejected)** |

---

## 3. Server API Integration Verification

In `server/routes/identityRoutes.ts`:
- Single user creation (`POST /api/v1/identity/users`) evaluates `validateUsername(customUsername)` before querying database. If invalid, returns `HTTP 400 INVALID_USERNAME` with detailed reason.
- Bulk import preview (`POST /api/v1/identity/users/bulk-preview`) validates each row's username against `validateUsername()`, highlighting invalid rows in red before commit.
- Bulk commit (`POST /api/v1/identity/users/bulk-commit`) rejects any rows containing invalid usernames, preventing corrupt records in PostgreSQL.
