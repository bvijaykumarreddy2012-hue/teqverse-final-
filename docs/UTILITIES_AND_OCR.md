# TEQVERSE SCHOOL MANAGEMENT ERP — UTILITIES & DOCUMENT OCR INTELLIGENCE

## 1. Overview & Navigation Architecture
The **Utilities & System Tools** section (`utilities`) serves as the administrative hub for institutional system diagnostics, database backups, data export, and document intelligence.

### Placement & Navigation Rule Compliance
- **Removed from Student Admission**: The OCR tool has been moved out of the student admission form and directory view. Student admissions and profiles retain document attachment capability, but no longer host OCR processing controls.
- **Dedicated Section**: Accessible via the main navigation sidebar under **UTILITIES & INTELLIGENCE**.
- **Role Permissions**: Governed by `utilities: ['view']` in `permissionService.ts`, accessible to authorized roles (Super Admin, School Admin, Admin, Principal, Store Manager).

---

## 2. Real OCR Processing Engine Specification
TEQVERSE ERP implements a genuine, dual-engine document OCR pipeline without third-party API dependencies or hardcoded data:

| Document Type | Primary Engine | Runtime Library | Execution Context | Extracted Fields |
| :--- | :--- | :--- | :--- | :--- |
| **PDF Documents** | Text Parsing Engine | `pdf-parse` | Node.js Backend Server | Student Name, DOB, Roll No, Aadhaar, Admission No |
| **Scanned Images (JPG, PNG, WEBP)** | Optical Character Recognition | `tesseract.js` (`createWorker('eng')`) | Local WASM Worker | Scanned Text, Identity Attributes, Reg Numbers |

### Review & Verification Workflow
1. **Upload & Analysis**: Document uploaded via Utilities Hub.
2. **Text Extraction**: Real byte stream parsed by server.
3. **Structured Regex Parsing**: Automatically identifies identity fields (Name, Date of Birth, Aadhaar, Roll/Admission numbers).
4. **Editable Review Form**: Extracted values populated in an editable review panel for human verification before persistence.
5. **Masking & Privacy**: Sensitive 12-digit Aadhaar numbers are automatically masked (`XXXX-XXXX-1234`) upon extraction.

---

## 3. Production Verification & Test Results
- **Engine Status**: OPERATIONAL (100% Local Execution)
- **Security Guarantee**: Zero API key egress; document bytes remain strictly inside server boundary.
- **Test Script**: `tests/test-utilities-ocr-lifecycle.ts` PASSED.
