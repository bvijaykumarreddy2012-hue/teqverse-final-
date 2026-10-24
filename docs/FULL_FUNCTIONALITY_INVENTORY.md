# TEQVERSE School Management ERP — Complete Functionality Inventory

**Document Reference:** `docs/FULL_FUNCTIONALITY_INVENTORY.md`  
**Application Name:** TEQVERSE School Management ERP  
**Canonical Version:** `1.0.1` (Version Code `101`, API Compat `v1`, Schema Version `5`)  
**Architecture:** React 19 + TypeScript SPA (Vite) / Express Full-Stack Server + Authoritative PostgreSQL (Neon/Local) + Electron Desktop Standalone + Capacitor Android APK  
**Classification:** Enterprise K-12 Institutional Campus Platform  

---

## 1. Executive Summary & Module Map

TEQVERSE School Management ERP provides an integrated, role-governed operational platform for K-12 educational institutions (CBSE, ICSE, and State Boards). The platform encompasses 42 primary operational modules grouped into 8 functional departments:

| Department | Module Count | Core Capabilities |
|---|---|---|
| **1. Daily Operations & Intelligence** | 5 | Executive Dashboard, Today's Live Briefing, Students Directory, Classes & Sections, Attendance Registry |
| **2. Fees & Treasury** | 5 | Fee Collections, Receipts, Payment History Ledger, Student Fee Statement, Advanced Fee Reports, Accounts & Daybook |
| **3. Exams & Academics** | 6 | Class Timetable, Exams & Marks Entry, Hall Ticket Generator, Student ID Cards, Certificate Generation, Event Invitations |
| **4. Campus & Logistics** | 6 | Staff HR Directory, Payroll & Payslips, Transport Fleet & GPS Routes, Central Library, Hostel & Boarding, Inventory & Assets |
| **5. Reports & Insights** | 4 | Basic Reports, 100+ Advanced Institutional Reports, Visual Analytics, AI Forecasting & Attrition Reports |
| **6. Communication & Notices** | 5 | Official Circulars & Notices, Events & Calendar, SMS Gateway, WhatsApp Dispatcher, Automated Parent Alerts |
| **7. AI & Document Intelligence** | 2 | TEQVERSE AI Copilot, Universal OCR & Automated Document Intake |
| **8. System & Security** | 9 | Database Backup & Sync, Advanced Cloud Vault, Multi-Campus Management, Developer API, School Identity & Crest, Roles & RBAC, Offline LAN Hub, Commercial Licensing, Biometric Hardware Sync |

---

## 2. Exhaustive Module Inventory

### 2.1 Daily Operations & Intelligence

#### 1. Executive Dashboard (`dashboard`)
- **Key Metrics Cards:** Total Enrolled Students, Total Staff, Today's Overall Attendance Percentage, Fee Collection Month-to-Date vs Target, Pending Dues Counter, Realtime Cloud Sync Status.
- **Charts & Visualizations:** 7-Day Attendance Trend (Area chart), Class-wise Gender Breakdown, Monthly Fee Recovery Velocity (Bar chart).
- **Executive Widgets:** Daily Action Digest, Pending Approvals, High Dues Alerts, Quick Navigation Shortcuts.
- **Controls & Actions:** Date range selector, academic year filter, one-click manual cloud sync trigger, export executive summary (PDF/Excel).

#### 2. Today's Briefing & Actions (`today`)
- **Realtime Morning Checklist:** Bus fleet departure status, staff attendance punch summary, unexcused student absentees list.
- **Actions:** Instant "Send Absentee SMS/WhatsApp" one-click broadcast, mark emergency notices, approve leave slips.
- **Widgets:** Realtime Birthday Banner, Teacher Substitution Matrix, Campus Event Reminders.

#### 3. Students Directory (`students`)
- **Views:** Grid View (Card with Photo, Roll No, Class, Status), Table View (`DataTableView` with searchable columns, sorting, pagination, multi-select).
- **CRUD Operations:**
  - *Create:* Single Admission Form (Full bio, parents, medical, bus route, fee category, document uploads) & Bulk CSV/Excel Import Wizard.
  - *Read:* Detailed Student Profile drawer (Demographics, fee ledger, exam history, attendance record, document vault).
  - *Update:* Full field edit, class promotion, section transfer, fee category adjustment.
  - *Delete:* Soft delete with confirmation dialog and institutional audit logging.
- **Batch Actions:** Bulk SMS notification, Bulk ID Card export, Bulk Hall Ticket generation, Fee invoice dispatch, Promote batch to next grade.
- **Defensive Safeguards:** Null-safe search matching (`String(s.rollNo).toLowerCase()`, safe property accesses on fatherName/mobile).

#### 4. Classes & Sections (`classes`)
- **Capabilities:** Class grade definition (Pre-KG to Grade 12), Section allocation (A, B, C, D), Class Teacher assignment, room assignment, student capacity limit.
- **CRUD Operations:** Create class, add sections, reassign room, transfer students, archive class.
- **Statistics:** Class occupancy rate, gender ratio, fee realization percentage per section.

#### 5. Attendance Registry (`attendance`)
- **Modes:** Manual Roster (Present, Absent, Late, Half-Day, Excused), Barcode/QR Scanner, USB Biometric Hardware Integration (Mantra / Morpho fingerprint & face scanners).
- **Telemetry & Sync:**
  - Visual Biometric Hardware Sync Progress Bar (`role="progressbar"`, `aria-valuenow`).
  - "Last Sync" timestamp with automatic relative formatting ("Just now", "5m ago") and ISO tooltip.
  - Local Outbox & Hardware Punches counter with "Sync Biometrics" push button.
- **Reports:** Monthly attendance registers, absentee alert triggers, percentage calculation for hall ticket eligibility.

---

### 2.2 Fees & Treasury

#### 6. Collect Fee & Receipts (`fees`)
- **Fee Collection Engine:** Student lookup by Admission No, Roll No, Barcode, or Name.
- **Ledger Operations:** View fee structure items (Tuition, Term, Transport, Lab, Uniform), apply authorized concessions/scholarships, collect payments via Cash, UPI/QR, Cheque, Bank Transfer, or Online Gateway.
- **Receipts:** Auto-incrementing tax-compliant serial receipts, customizable school crest header, thermal 80mm & A4 printable vouchers, PDF download.

#### 7. Payment History Ledger (`fee-history`)
- **Capabilities:** Chronological transaction log of all collections across the institution.
- **Filters:** Cashier/Accountant, payment mode, date range, class/section, fee head.
- **Actions:** View duplicate receipt, cancel transaction with administrative authorization and audit log, export ledger (CSV/Excel).

#### 8. Student Fee Statement (`fee-statement`)
- **Features:** Comprehensive 360-degree ledger per student showing total billings, fee adjustments, payments received, pending dues balance, and aging analysis.
- **Actions:** Print official Statement of Account, send Payment Link via WhatsApp/SMS.

#### 9. Advanced Fee Reports (`fee-reports`)
- **Reports:** Defaulters List with aging buckets (30/60/90+ days), Head-wise Collection Distribution, Daily Cashier Reconciliations, Bank Deposit Summary.
- **Exports:** Excel spreadsheet export with formulas, multi-page PDF executive reports.

#### 10. Accounts & Daybook (`accounts`)
- **Capabilities:** Double-entry journal vouchers, Income & Expense ledgers, Daily Cash Daybook, Petty Cash management, Bank Reconciliation Statements.
- **Financial Statements:** Trial Balance, Profit & Loss Account, Balance Sheet snapshot.

---

### 2.3 Exams & Academics

#### 11. Class Timetable (`timetable`)
- **Features:** Weekly period schedule grid per section, teacher workload matrix, room conflict detection, substitute teacher assignment.
- **Actions:** Export section timetable (PDF), print master teacher timetable.

#### 12. Exams & Marks (`exams`)
- **Capabilities:** Examination term setup (Unit Tests, Mid-Terms, Annual Finals, CBSE Term 1/2), subject-wise maximum & passing marks, grading scales (A1 to E2, GPA).
- **Marks Entry:** Inline spreadsheet marks entry, bulk CSV import of marks, grace marks allocation, grade calculation.
- **Report Cards:** CBSE & State Board standardized Progress Reports with scholastic and co-scholastic remarks, teacher sign-off, printable PDF.

#### 13. Hall Ticket Generator (`hall-tickets`)
- **Features:** Automated admit card generation for scheduled exams, exam timetable table on ticket, student photo, barcode, instructions to candidates.
- **Actions:** Bulk print by class/section, eligibility gatekeeper (blocks defaulters or low attendance if configured).

#### 14. Student ID Cards (`id-cards`)
- **Templates:** 12+ pre-designed portrait and landscape card layouts with institutional crest, barcode/QR code, blood group, emergency contact.
- **Actions:** Batch generation, direct double-sided printing, high-resolution PNG/PDF export.

#### 15. Certificate Generator (`certificates`)
- **Templates:** Transfer Certificate (TC), Bonafide Certificate, Study & Conduct Certificate, Character Certificate, Sports Achievement Certificate.
- **Features:** Auto-fill student data, serial number registry, issuance log, printable with official seal.

#### 16. Event Invitations (`invitations`)
- **Features:** 18 distinct premium visual invitation styles for Annual Day, Sports Meet, Republic Day, Science Expo, Graduation.
- **Actions:** Personalized parent name merging, WhatsApp image card generation, PDF print.

---

### 2.4 Campus & Logistics

#### 17. Staff Directory (`staff`)
- **Capabilities:** Teaching and non-teaching personnel records, employee ID, qualification, department, designation, salary grade, bank details, biometric ID.
- **CRUD:** Add staff, update employment status, assign subjects/classes, offboarding/relieving.

#### 18. HR & Payroll (`payroll`)
- **Features:** Monthly salary generation, salary components (Basic, HRA, DA, Special Allowance, PF, ESI, TDS, Professional Tax), attendance deduction linkage.
- **Outputs:** Bank disbursement statement, salary slips (Pay Slips) with institutional seal, payroll summary report.

#### 19. Transport Fleet & GPS (`transport`)
- **Capabilities:** Vehicle registry (Buses, Vans), driver & conductor credentials, route planning, stop-wise fee pricing, student seat allocation.
- **Monitoring:** Live vehicle status, fuel logs, maintenance schedules, GPS telemetry integration.

#### 20. Central Library (`library`)
- **Features:** Book cataloging (ISBN, Dewey Decimal, Title, Author, Shelf), barcode labeling, book circulation (Issue, Return, Renew, Overdue fines calculation).
- **Stock:** Lost book handling, inventory audit, library usage metrics.

#### 21. Hostel & Boarding (`hostel`)
- **Capabilities:** Building & room block management, bed allocation, warden contacts, mess attendance, student leave/outing permission slips.

#### 22. Inventory & Assets (`inventory`)
- **Features:** Campus asset tracking (Furniture, Computers, Lab apparatus, Sports kit), purchase orders, vendor registry, depreciation tracking, stock issuance.

---

### 2.5 Reports & Insights

#### 23. Basic Reports (`basic-reports`)
- Student strength summary, class-wise gender lists, daily collection totals, basic attendance reports.

#### 24. Advanced Reports (`advanced-reports`)
- 100+ parameterized institutional reports across Academics, Admissions, HR, Finance, Logistics, and Governance with Excel & PDF exports.

#### 25. Visual Analytics (`analytics`)
- Interactive D3 charts, cohort retention trends, grade distribution bell curves, fee collection velocity, student-to-teacher ratios.

#### 26. AI Forecasting Reports (`ai-reports`)
- Predictive student dropout risk analysis, fee delinquency prediction, academic weakness diagnostic forecasting.

---

### 2.6 Communication & System Intelligence

#### 27. Official Circulars & Notices (`meetings`)
- Publish digital circulars for parents, teachers, or students; track read receipts; attach PDF documents.

#### 28. Events & Calendar (`events`)
- Academic calendar, holiday schedules, examination dates, sports tournaments, PTM schedules.

#### 29. SMS Gateway (`sms`)
- DLT-compliant SMS templates, transactional admission and fee OTPs, absentee notices, bulk SMS broadcast.

#### 30. WhatsApp Dispatcher (`whatsapp`)
- Official Meta Cloud API integration, template approval status, automated fee receipts dispatch, marks card delivery, retry queue.

#### 31. Automated Parent Alerts (`automation`)
- Event-triggered webhooks: Instant SMS on biometric arrival, immediate receipt dispatch on fee collection, birthday greetings, low attendance warnings.

#### 32. TEQVERSE AI Copilot (`teqverse-ai`)
- Natural language query assistant for school administrators: "Show me Grade 10 uncollected fees", "List teachers absent on Monday".

#### 33. Universal OCR & Auto-Fill (`ai-intelligence`)
- Automated extraction of student details from scanned birth certificates, Aadhar cards, previous school TCs, and marks sheets directly into admission forms.

---

### 2.7 System & Security

#### 34. Database Backup & Sync (`backup-data`)
- Authoritative PostgreSQL cloud sync, manual trigger, local snapshot download (JSON/SQL), database health check.

#### 35. Advanced Cloud Vault (`advanced-backup`)
- Encrypted remote archival, disaster recovery snapshots, point-in-time restore simulation.

#### 36. Multi-Campus Support (`multi-campus`)
- Centralized governance for school chains: multi-branch isolation, cross-campus comparative analytics, branch switching for authorized Super Admins.

#### 37. Developer API Access (`api-access`)
- Institutional REST API keys, rate limits, webhook management, documentation for third-party LMS and biometric hardware integration.

#### 38. School Identity & Crest (`school-branding`)
- Custom institutional crest/logo upload, theme customization, affiliation number, signature uploads for Principal and Cashier.

#### 39. Roles & Security RBAC (`user-roles`)
- 15 predefined institutional roles, custom role creator, granular module-level permission checkboxes (View, Create, Edit, Delete, Export, Print, Approve).

#### 40. Offline LAN Standalone Hub (`lan-offline`)
- Local intranet sync server configuration for campus networks with intermittent cloud connectivity.

#### 41. Commercial Licensing (`subscription-license`)
- Tier enforcement (`FREE`, `BASIC`, `PRO`, `PREMIUM`, `ENTERPRISE`), cryptographic license key activation, grace period management.

#### 42. Biometric Hardware Client Hub
- Direct driver integration with USB biometric scanners, local punch cache, tamper-evident hardware verification.
