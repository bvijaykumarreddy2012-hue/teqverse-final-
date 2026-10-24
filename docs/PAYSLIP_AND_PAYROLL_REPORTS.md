# Payslip Generation, Staff Payroll, Attendance, and Leave Reports

## 1. Overview
The **Staff Payroll, Attendance, and Leave Reporting** module (`payroll_records`, `staff_attendance`, and `staff_leaves` PostgreSQL tables + `/api/v1/payroll/*`, `/api/v1/staff-attendance`, and `/api/v1/staff-leaves` endpoints) provides authoritative salary calculation, branded payslip generation, document vault storage, and staff ownership enforcement.

---

## 2. Database Schema Summary

### `payroll_records` (Table 31)
- `id` (`VARCHAR(64) PRIMARY KEY`)
- `institution_id` (`VARCHAR(64) NOT NULL`)
- `payroll_slip_no` (`VARCHAR(64) NOT NULL`) — e.g., `PAY-2026-10-EMP001`
- `staff_id`, `staff_name`, `emp_id`, `department`, `designation`
- `payroll_month` (`VARCHAR(16) NOT NULL`) — `YYYY-MM`
- `paid_days` (`NUMERIC(5, 2) DEFAULT 30`), `leave_deduction_days` (`NUMERIC(5, 2) DEFAULT 0`)
- `basic_salary`, `allowances`, `deductions`, `gross_salary`, `net_salary` (`NUMERIC(12, 2)`)
- `payment_status` (`VARCHAR(32) DEFAULT 'CONFIRMED'`), `payment_mode`, `payment_date`, `transaction_ref`
- `document_vault_id` (`VARCHAR(64)`) — Foreign key reference to `documents.id`
- Unique constraint: `UNIQUE (institution_id, staff_id, payroll_month)`

### `staff_attendance` (Table 32)
- `id`, `institution_id`, `staff_id`, `staff_name`, `emp_id`, `department`, `attendance_date` (`DATE`), `status` (`PRESENT`, `ABSENT`, `HALF_DAY`, `ON_LEAVE`, `LATE`), `check_in_time`, `check_out_time`, `remarks`
- Unique constraint: `UNIQUE (institution_id, staff_id, attendance_date)`

### `staff_leaves` (Table 33)
- `id`, `institution_id`, `staff_id`, `staff_name`, `emp_id`, `department`, `leave_type` (`CASUAL`, `SICK`, `EARNED`, `UNPAID`), `start_date` (`DATE`), `end_date` (`DATE`), `total_days`, `reason`, `status` (`PENDING`, `APPROVED`, `REJECTED`), `approved_by`, `approved_at`

---

## 3. Payslip Generation & Access Control

1. **Authoritative Calculation:**
   - `gross_salary = basic_salary + allowances`
   - `net_salary = gross_salary - deductions`
2. **Persistent Document Vault Storage:**
   - Confirming payroll via `POST /api/v1/payroll/confirm` automatically creates a private document entry in `documents` (`owner_type = 'Staff'`, `owner_id = staffId`, `visibility = 'PRIVATE'`).
3. **Self-Service Payslip Access (`GET /api/v1/payroll/my-slips` & `GET /api/v1/payroll/slip/:id`):**
   - Teachers and Staff can view and print their own confirmed payslips.
   - `GET /api/v1/payroll/slip/:id` strictly validates that `callerStaffId === record.staff_id` for non-management roles. Cross-staff access attempts are blocked with `HTTP 403 FORBIDDEN_PAYSLIP_ACCESS`.
4. **Institutional Branding:**
   - Every printed or exported payslip renders through `generateBrandedDocumentHtml()` (`src/utils/documentBranding.ts`), displaying the institution logo, name, address, academic session, slip number, earnings/deductions breakdown table, net payable in figures, and authorized signatory block.
