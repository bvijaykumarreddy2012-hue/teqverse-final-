# TEQVERSE SCHOOL MANAGEMENT ERP — STAFF EMPLOYMENT & PAYROLL HISTORY

## 1. Overview
The **Staff Profile & Employment Lifecycle Modal** (`StaffProfileModal.tsx`) delivers complete faculty dossiers in the Staff/HR section.

---

## 2. Key Modules & Tabs

### Tab A: Faculty Identity & Profile
- Name, Employee ID, Designation, Department, Date of Joining, Employment Status.
- Contact Details: Mobile, Email, Address, Emergency Contact.
- Role-based privacy masking: Masked Bank Account (`XXXX-1234`) and Aadhaar numbers.

### Tab B: Educational Qualifications
- Academic Degrees (B.Ed, M.Ed, Ph.D, M.Sc, etc.).
- Institution/Board, Passing Year, Grade/Percentage, Verification Status (`Verified`, `Pending`).

### Tab C: Previous Employment History
- Previous Organizations, Designations, Tenure (Start & End Dates), Reasons for Leaving, Total Experience Years.

### Tab D: Attendance & Leaves
- Monthly attendance records, present/absent summary, and leave requests.

### Tab E: Salary Payroll & Payslips
- Historical monthly salary disbursements, basic pay, HRA, allowances, provident fund deductions, and net pay.
- Digital PDF / Printable Salary Payslip download.

### Tab F: Employment Timeline
- Chronological timeline of joining, promotions, salary revisions, and document verification events.

---

## 3. Database Persistence
Backed by PostgreSQL tables: `teachers_staff`, `staff_qualifications`, `staff_employment_history`, `payroll_records`, and `staff_attendance`.
