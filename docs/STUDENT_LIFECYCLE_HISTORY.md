# TEQVERSE SCHOOL MANAGEMENT ERP — COMPLETE STUDENT PROFILE & LIFECYCLE HISTORY

## 1. Overview
The **Student Profile & Lifecycle History Modal** (`StudentProfileModal.tsx`) provides an exhaustive, tabbed dossier for any selected scholar in the Student Directory.

---

## 2. Tabbed Architecture & Sections

### Tab A: Identity & Overview
- Student Full Name, Admission ID, Roll Number, Class & Section.
- Residential Commute Type, Bus Route, Blood Group, Gender.
- Parent Details: Father, Mother, Emergency Contacts, Addresses.
- **Privacy Masking**: Sensitive Aadhaar numbers masked by default (`XXXX-XXXX-1234`) with role-gated toggle.

### Tab B: Government Schemes & Benefits
- Tracks welfare programs (e.g. Vidya Deevena, Jagananna Ammavodi, National Merit Scholarships).
- Fields: Scheme Name, Application Ref No, Applied Date, Approval Date, Effective Period, Benefit Amount/Type.
- Eligibility Statuses: `Not Assessed`, `Eligible`, `Applied`, `Pending Verification`, `Approved`, `Rejected`, `Not Applicable`.
- Human Audit Trail: Records authorized officer and verification notes.

### Tab C: Fee & Payment History
- Ledger of assessed fees, concessions, and payments.
- Date-range filter (Start Date, End Date, Submit/Reset) defaulting to current year.
- Transaction history with receipt download and running ledger balance.

### Tab D: Exams & Hall Tickets
- Subject-wise marks, grades, and publication dates.
- Hall ticket issue status, exam eligibility, and admit card download.

### Tab E: Issued Items & Acknowledgements
- Inventory tracking for:
  - Student ID Cards (RFID / Smart Cards)
  - Uniform Sets & Sizes
  - Shoes & Sizes
  - Textbooks & Study Materials
- Issue Date/Time, Quantity, Item Size, Issued By, Received By, Status (`Requested`, `Approved`, `Issued`, `Returned`, `Replaced`, `Cancelled`).

### Tab F: Attendance & Chronological Timeline
- Monthly attendance breakdowns, daily punches, and aggregated event history timeline.

---

## 3. Database Schema
Backed by PostgreSQL tables: `students`, `student_schemes`, `student_issued_items`, `fee_payments`, `exam_marks`, `hall_tickets`, and `student_attendance`.
