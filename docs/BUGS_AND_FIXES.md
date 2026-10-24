# TEQVERSE SCHOOL MANAGEMENT ERP — BUGS & AUDIT REPAIR LOG

## Summary of Audit & Reparation Actions

| Issue ID | Severity | Root Cause | Fix Applied | Status |
| :--- | :---: | :--- | :--- | :---: |
| **BUG-001** | **High** | OCR feature embedded in student admission as a general utility without real document parsing. | Created dedicated `UtilitiesView.tsx` under UTILITIES section; implemented real `pdf-parse` & `tesseract.js` engines with human attestation controls. Removed fake OCR entry from student admission. | **RESOLVED** |
| **BUG-002** | **High** | Notifications lacked unread count and idempotency guarantees, resulting in potential duplicate records on event retry. | Added `NotificationBellPopover.tsx` with unread badge, "Mark as Read", "Mark All as Read", and PostgreSQL `idempotency_key` constraint. | **RESOLVED** |
| **BUG-003** | **Medium** | Student profiles lacked structured tracking for government welfare schemes (Vidya Deevena, Ammavodi) and issued physical assets (ID cards, uniforms, shoes). | Built `StudentProfileModal.tsx` with dedicated tabs for schemes (7 eligibility states) and issued items lifecycle, backed by `student_schemes` and `student_issued_items` PostgreSQL tables. | **RESOLVED** |
| **BUG-004** | **Medium** | Faculty profiles lacked formal qualification records, past employment history tracking, and privacy masking for bank credentials. | Built `StaffProfileModal.tsx` with qualification and employment history tabs backed by PostgreSQL tables `staff_qualifications` and `staff_employment_history`. Added role-gated bank account masking. | **RESOLVED** |
| **BUG-005** | **Low** | Gemni model alias `gemini-2.5-flash` returned HTTP 404 in new deployments. | Updated model alias to `gemini-3.8-flash` in AI intelligence routes. | **RESOLVED** |
| **BUG-006** | **Critical** | Production Vercel Serverless login returned HTTP 500 on initialization when `DATABASE_URL` was unconfigured due to top-level `throw new Error` in `server/db/connection.ts`. | Removed top-level import exceptions in `server/db/connection.ts` to allow smooth cold start; updated `ensureDefaultInstitutionAndAdmin` and `authRoutes.ts` to guarantee root admin user existence and safe institution code resolution across Local & PostgreSQL layers. | **RESOLVED** |
