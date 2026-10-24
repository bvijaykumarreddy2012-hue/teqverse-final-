# Document Request & Secure Upload Response Workflow

## 1. Overview
The **Document Request Workflow** (`document_requests` PostgreSQL table + `/api/v1/document-requests` API + `/api/v1/documents` binary vault) enables authorized institution staff to request specific documents from a Student or Parent/Guardian and allows the target recipient to upload the requested file directly into the institution's encrypted/tenant-isolated document vault.

## 2. Database Schema (`document_requests`)
- `id` (`TEXT PRIMARY KEY`) — Unique request identifier (`DREQ-...`)
- `institution_id` (`TEXT NOT NULL`) — Enforced tenant boundary
- `requested_by_user_id`, `requested_by_name`, `requested_by_role`, `responsible_department`
- `target_user_id` (`TEXT`) — Target Parent or Student account ID
- `target_role` (`TEXT NOT NULL`) — `'Student'` or `'Parent'`
- `student_id`, `student_name`, `class_grade`, `section`
- `document_category` (`TEXT NOT NULL`) — e.g., `BIRTH_CERTIFICATE`, `TRANSFER_CERTIFICATE`, `IDENTITY_PROOF`, `MEDICAL_RECORD`, `FEE_ACKNOWLEDGEMENT`, `ACADEMIC_TRANSCRIPT`
- `title` (`TEXT NOT NULL`) & `instructions` (`TEXT NOT NULL`)
- `due_date` (`TEXT`) — Submission deadline (`YYYY-MM-DD`)
- `allowed_types` (`TEXT DEFAULT 'pdf,jpg,jpeg,png'`)
- `max_size_mb` (`INTEGER DEFAULT 10`)
- `status` (`TEXT NOT NULL DEFAULT 'REQUESTED'`) — `'REQUESTED'`, `'UPLOADED'`, `'UNDER_REVIEW'`, `'ACCEPTED'`, `'NEEDS_CORRECTION'`, `'REJECTED'`
- `uploaded_document_id` (`TEXT`) — Foreign key reference to `documents.id`
- `uploaded_at` (`TIMESTAMPTZ`), `reviewed_by_user_id`, `reviewed_at`, `review_remarks`

---

## 3. End-to-End Workflow

### Step 1: Management Creates Document Request (`POST /api/v1/document-requests`)
1. Authorized staff (`Super Admin`, `School Admin`, `Principal`, `Teacher`, `Accountant`, `Administrative Officer`) selects a target student/parent, specifies the required `documentCategory`, `title`, `instructions`, and `dueDate`.
2. The server verifies that the target student belongs to the staff member's `institutionId`.
3. The server persists the record in `document_requests` with status `'REQUESTED'`.
4. The server automatically dispatches durable notifications (`category: 'DOCUMENT_REQUEST'`) to both the target Student and linked Parent account.

### Step 2: Parent or Student Uploads Requested Document (`POST /api/v1/document-requests/:id/upload`)
1. The Parent or Student views pending document requests in the **Feedback & Requests -> Document Requests** tab.
2. Selecting **Upload Requested File** opens the file picker (`application/pdf`, `image/jpeg`, `image/png`) and uploads the real binary file to `POST /api/v1/documents` with checksum (`SHA-256`), MIME validation, and size enforcement.
3. Once stored in `documents`, the client links `documentId` via `POST /api/v1/document-requests/:id/upload`.
4. The server verifies:
   - The caller is the authorized target Student/Parent for this request.
   - The referenced `documentId` exists in `documents` within the same `institution_id`.
5. The request status transitions to `'UPLOADED'` and notifies the originating staff member (`requested_by_user_id`).

### Step 3: Staff Review, Acceptance, or Correction Request (`PUT /api/v1/document-requests/:id/review`)
1. Authorized staff can click **View Uploaded File** to inspect/download the binary file from `/api/v1/documents/:id/download`.
2. Staff submits a review decision:
   - `ACCEPTED` — Document is verified and accepted; status transitions to `'ACCEPTED'`.
   - `NEEDS_CORRECTION` — Document is illegible or incomplete; requires `reviewRemarks` explaining what needs correction; Parent/Student can re-upload a replacement file.
   - `REJECTED` — Document is rejected with `reviewRemarks`.
3. Both the Student and Parent receive an automatic notification with the review decision and remarks.
