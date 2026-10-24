# Branded Institutional Document Templates

## 1. Overview
All official documents generated, printed, or exported by TEQVERSE School Management ERP use the centralized institutional branding utility in `src/utils/documentBranding.ts`.

## 2. Supported Document Types (`BrandedDocumentType`)
1. `PAYSLIP` — Staff Salary Slip (`generatePayslipBodyHtml` + `generateBrandedDocumentHtml`)
2. `FEE_RECEIPT` — Student Fee Payment Receipt (`generateFeeReceiptBodyHtml` + `generateBrandedDocumentHtml`)
3. `HALL_TICKET` — Examination Admit Card / Hall Ticket (`generateHallTicketBodyHtml` + `generateBrandedDocumentHtml`)
4. `CERTIFICATE` — Bonafide, Transfer, Character, or Study Certificate
5. `ADMISSION_ACKNOWLEDGEMENT` — Official Admission Confirmation & Fee Slip
6. `NOTICE` — Official Institutional Circular / Notice (`generateNoticeOrInvitationBodyHtml`)
7. `INVITATION` — Institutional Event Invitation
8. `ATTENDANCE_REPORT` — Student & Staff Attendance Summary Report

---

## 3. Standard Institutional Header & Footer Elements

### Header Block
- **Institution Logo:** Renders `<img src="..." />` if configured in `InstitutionSettings`, or falls back gracefully to a monogram crest derived from the institution's initials (never renders a broken image icon).
- **Institution Name & Tagline:** High-contrast serif/sans-serif header with affiliation number, school code, full address, contact phone, email, and website.
- **Document Title Banner:** Colored pill/badge showing the document title (`SALARY SLIP`, `FEE RECEIPT`, `EXAMINATION HALL TICKET`, `OFFICIAL NOTICE`), reference number (`referenceNo`), issue date (`issueDate`), and academic session (`academicYear`).

### Footer Block
- **Verification & Watermark Metadata:** Displays generation timestamp, document reference ID, and optional watermark (`CONFIDENTIAL`, `PAID`, `OFFICIAL COPY`).
- **Signature Blocks:** Configurable dual or triple signature blocks (e.g., `Accountant / Cashier`, `Principal / Authorized Signatory`, `Controller of Examinations`, `Employee Signature`).
- **Print-Safe CSS (`@media print`):** Enforces `@page { size: A4; margin: 12mm; }`, `-webkit-print-color-adjust: exact`, and prevents awkward page breaks inside tables or signature blocks.
