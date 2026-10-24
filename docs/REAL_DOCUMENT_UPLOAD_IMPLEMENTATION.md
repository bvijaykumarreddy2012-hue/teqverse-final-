# TEQVERSE School Management ERP — Real Supporting Document Uploads & Secure Vault

## 1. Executive Summary & Root Cause Analysis

### A. The Defect
In the Student Admission Application Form, the Supporting Documents dossier displayed hard-coded sample files:
- `Aadhaar_Card_Candidate.pdf` (420 KB, Uploaded 2026-10-24, Verified)
- `Certificate_Document_2.pdf` (350 KB, Pending Verification)

These entries were fake mock objects residing inside the initial component state. The actual binary bytes did not exist in persistent storage or disk vaults. Tapping "Add Supporting Document" failed to open a file uploader or persist genuine files.

---

## 2. Implementation Details

### A. Purging Hard-Coded Placeholders & Empty State
1. **Pristine Initial State**: In `src/components/AdmissionApplicationForm.tsx`, `supportingDocs` initializes as a clean empty array `[]`.
2. **Helpful Empty State**: When no documents are uploaded, an accessible, empty state banner is presented:
   - Icon: `FolderPlus` / `FileText`
   - Title: "No supporting documents uploaded yet"
   - Description: "Upload verified government identity proof, previous academic marksheets, transfer certificates, or medical documents."
   - Action Button: **"Add Supporting Document"**

### B. Real Multi-Step Upload Modal Dialog
Implemented an accessible React modal dialog (`isAddDocModalOpen`):
1. **Document Category Selection**:
   - `Aadhaar / National ID`
   - `Birth Certificate`
   - `Transfer Certificate (TC)`
   - `10th Mark Sheet`
   - `12th Mark Sheet`
   - `Caste Certificate`
   - `Income Certificate`
   - `Medical Fitness Certificate`
   - `Other Supporting Proof`
2. **Custom Document Title & Notes**: Users can specify customized titles (e.g., "Candidate Form 16" or "Blood Group Verification Memo").
3. **Real Binary File Selection**:
   - Drag-and-drop zone and native file picker button.
   - Enforces 15 MB file size limit with human-readable error messages.
   - Rejects zero-byte files, empty buffers, and disallowed extensions.
   - Validates MIME types (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`).
4. **Live Upload Progress Bar**:
   - Displays real percentage indicator during file streaming.
   - Transitions to a green verification checkmark upon server confirmation.

### C. Server-Side Document Vault & Cryptographic Verification (`server/routes/erpRoutes.ts`)
1. **POST `/api/v1/documents/upload`**:
   - Receives multi-part file content or base64 stream.
   - Validates magic byte signatures (e.g., `%PDF`, `\xFF\xD8\xFF`, `\x89PNG`).
   - Computes SHA-256 integrity hash:
     ```typescript
     const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
     ```
   - Stores file safely in `/uploads/vault/` with an unguessable UUID filename.
   - Persists metadata in the `documents` table (PostgreSQL/Local):
     `id, institution_id, file_name, file_size, mime_type, file_path, sha256_hash, document_type, uploaded_by, created_at`.
2. **Cryptographically Signed Download URLs**:
   - Generates HMAC-SHA256 signatures with expiration timestamps (1 hour expiry).
   - Validates signatures on `GET /api/v1/documents/download/:id`.
   - Rejects tampered, expired, or forged links with HTTP 403 Forbidden.

---

## 3. Automated Test Verification Results

All 7 test cases in `tests/test-real-document-uploads.ts` executed with 100% pass rate:

| Test ID | Test Description | Expected Result | Actual Result | Status |
| :---: | :--- | :--- | :--- | :---: |
| **#1** | Verify Vault Status, 15MB Limit & Allowed Extensions | HTTP 200, maxFileSizeBytes: 15728640 | HTTP 200, maxBytes: 15728640 | **PASS** |
| **#2** | Reject Upload with Missing / Empty Binary Content | HTTP 400, `MISSING_FILE_CONTENT` | HTTP 400, `MISSING_FILE_CONTENT` | **PASS** |
| **#3** | Reject Spoofed / Corrupt File Failing Magic Bytes | HTTP 400, `MAGIC_BYTE_MISMATCH` | HTTP 400, `MAGIC_BYTE_MISMATCH` | **PASS** |
| **#4** | Upload Valid PDF Document to Vault with Magic Bytes & Checksum | HTTP 201 Created, document record returned | HTTP 201, docId generated | **PASS** |
| **#5** | Verify Database Persistence & SHA256 Checksum Match | SHA256 matches computed file hash | SHA256 match verified | **PASS** |
| **#6** | Download Real Document Bytes via Signed URL | HTTP 200, exact byte length & `%PDF` header | HTTP 200, bytes verified | **PASS** |
| **#7** | Reject Download with Tampered / Forged Signature | HTTP 403 Forbidden | HTTP 403 | **PASS** |

**Summary**: 7/7 Tests Passing. Real document uploads, cryptographic validation, and persistent file retrieval are verified end-to-end.
