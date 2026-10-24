# TEQVERSE School Management ERP — Document Upload & Cloud Vault Test Report

**Document Reference:** `docs/DOCUMENT_UPLOAD_TEST_REPORT.md`  
**Test Suite:** `tests/test-master-provisioning-username-docs-meetings.ts` (P5-01 through P5-05)  
**Execution Environment:** Authoritative Cloud PostgreSQL + Server Vault  
**Test Status:** 5/5 PASSED (100% Success)

---

## 1. Test Summary Matrix

| Test ID | Test Objective | Test Input / Payload | Expected HTTP & Code | Actual Result | Verification Evidence |
|---|---|---|---|---|---|
| **P5-01** | Real PDF Upload & SHA-256 Checksum | Binary PDF with `%PDF-1.7` magic header | 201 Created | **PASS** | Size: 80 bytes, SHA-256: `8541233eb4f8d9cdfad72549ae5356599d563fc8c620f6f124f0134fe024c38c` |
| **P5-02** | Signed URL Download Byte Parity | HMAC-SHA256 signed URL | 200 OK | **PASS** | Downloaded 80 bytes; downloaded SHA-256 identical to uploaded checksum |
| **P5-03** | Expired Signed Download URL Rejection | Signed URL with `expires = Date.now() - 60000` | 403 `EXPIRED_SIGNED_URL` | **PASS** | Server rejected expired signature with HTTP 403; zero bytes served |
| **P5-04** | Spoofed Executable Header Rejection | MZ (`0x4D 0x5A`) Windows EXE bytes renamed as `invoice.pdf` | 400 `MAGIC_BYTE_MISMATCH` | **PASS** | Magic-byte inspector detected mismatch between declared PDF MIME and binary header |
| **P5-05** | Cross-Tenant & Guardian RBAC Isolation | Institution B admin & unlinked parent accessing Student 1 PDF | 403 `FORBIDDEN_NOT_GUARDIAN` | **PASS** | Cross-tenant access blocked (403); unlinked parent blocked (403); child's guardian succeeded (200) |

---

## 2. Detailed Test Walkthrough & Evidence

### Test P5-01: Real PDF Upload & Integrity Computation
- **Request:** `POST /api/v1/documents/upload`
- **Headers:** `Authorization: Bearer <Admin_A_Token>`, `Content-Type: application/json`
- **Payload:**
  ```json
  {
    "title": "Aarav Sharma Admission Dossier",
    "category": "ADMISSION_DOCUMENT",
    "entityType": "student",
    "entityId": "stu-fb83966c-9d86-4c71-bebf-157348b9efe1",
    "fileName": "aarav_admission.pdf",
    "mimeType": "application/pdf",
    "accessScope": "GUARDIAN_ONLY",
    "contentBase64": "JVBERi0xLjcKMSAwIG9iaiA8PCAvVHlwZSAvQ2F0YWxvZyA+PiBlbmRvYmoKJSVFT0YKVEVRVkVSU0VfVkVSSUZJRURfUERGX1BBWUxPQUQ="
  }
  ```
- **Response:** `HTTP 201 Created`
  - Computed Checksum: `8541233eb4f8d9cdfad72549ae5356599d563fc8c620f6f124f0134fe024c38c`
  - Size: 80 bytes
  - Physical file written to `data/document-vault/TEST-INST-A/doc-..._aarav_admission.pdf`

### Test P5-02: Signed URL Download Verification
- **Request:** `GET /api/v1/documents/{docId}/download?expires={exp}&sig={sig}`
- **Response:** `HTTP 200 OK`, `Content-Type: application/pdf`, `Content-Length: 80`
- **Verification:** Downloaded raw buffer passed to SHA-256 hash. Output matches `8541233eb4f8d9cdfad72549ae5356599d563fc8c620f6f124f0134fe024c38c` exactly (byte-for-byte fidelity confirmed).

### Test P5-03: Expired Token Rejection
- **Request:** `GET /api/v1/documents/{docId}/download?expires={Date.now() - 60000}&sig=deadbeef`
- **Response:** `HTTP 403 Forbidden`
  ```json
  {
    "error": "Signed download URL has expired. Please request a new download link.",
    "code": "EXPIRED_SIGNED_URL"
  }
  ```

### Test P5-04: Spoofed Executable Rejection
- **Payload:** Binary starting with `MZ` DOS/Windows executable header, sent with `fileName: 'invoice.pdf'` and `mimeType: 'application/pdf'`.
- **Response:** `HTTP 400 Bad Request`
  ```json
  {
    "error": "File binary header (magic bytes) does not match declared file type 'application/pdf' (.pdf). Spoofed or corrupted files are rejected.",
    "code": "MAGIC_BYTE_MISMATCH"
  }
  ```

### Test P5-05: Cross-Tenant & Non-Guardian Access Blocking
1. **Institution B Super Admin:** Attempted `GET /api/v1/documents/{docId}/signed-url` with valid token for Institution B.
   - Response: `HTTP 403 Forbidden` (`TENANT_ISOLATION_VIOLATION`).
2. **Unlinked Parent (Suresh Verma):** Attempted to retrieve Student 1's private admission dossier.
   - Response: `HTTP 403 Forbidden` (`FORBIDDEN_NOT_GUARDIAN`).
3. **Linked Parent (Rajesh Sharma):** Attempted to retrieve Student 1's admission dossier.
   - Response: `HTTP 200 OK` with valid signed download URL.
