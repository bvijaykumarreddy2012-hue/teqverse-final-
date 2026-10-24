# Automatic Fee & Salary Payment Notification Tests

## 1. Automatic Fee Payment Notifications (Feature 4)

### Workflow (`POST /api/v1/fees/collect`)
1. **Input & Amount Validation:**
   - Rejects missing `studentId` or `amountPaid <= 0` with `HTTP 400 INVALID_PAYMENT_AMOUNT`.
2. **Tenant Isolation Check:**
   - Queries `students` in PostgreSQL/LocalState to verify `student.institution_id === req.user.institutionId`.
   - Cross-institution fee collection attempts are rejected before any DB write with `HTTP 403 TENANT_VIOLATION` (`Cross-tenant fee collection blocked`).
   - Non-existent students return `HTTP 404 STUDENT_NOT_FOUND` without creating a receipt or notification.
3. **Strict Idempotency Check:**
   - Checks `fee_payments` by `(institution_id, id, receipt_no)` **before** executing `INSERT INTO fee_payments` or deducting `students.fee_balance`.
   - If a matching payment/receipt already exists, returns `HTTP 200` with `idempotentReplay: true` and the existing receipt — preventing double deduction of `fee_balance` and preventing duplicate notifications.
4. **Atomic Transaction & Durable Notification Dispatch:**
   - Inserts the payment record into `fee_payments` and decrements `students.fee_balance` inside a PostgreSQL transaction (`BEGIN ... COMMIT`).
   - Only after `COMMIT` succeeds, resolves the linked `Student` and `Parent` user accounts for `studentId` and dispatches a durable notification (`category: 'FEES'`, `idempotencyKey: fee-notif-{paymentId}-{userId}`) containing the exact `amountPaid`, `receiptNo`, `paymentDate`, and `paymentMode`.

---

## 2. Automatic Salary Payment Notifications & Payslips (Feature 5)

### Workflow (`POST /api/v1/payroll/confirm`)
1. **Role & Input Validation:**
   - Restricted to `Super Admin`, `School Admin`, `Institution Admin`, `Principal`, `Accountant`, `Finance Manager`, and `HR Manager`.
   - Validates `staffId`, `payrollMonth`, `payrollYear`, and `basicSalary > 0`.
2. **Tenant Isolation & Staff Verification:**
   - Verifies that `staffId` exists in `staff` for `req.user.institutionId`.
3. **Idempotency Guard:**
   - Enforced at both the application layer and PostgreSQL schema (`UNIQUE(institution_id, staff_id, payroll_month, payroll_year)`).
   - Retrying `POST /api/v1/payroll/confirm` for the same staff member and payroll period returns `HTTP 200` (`idempotentReplay: true`) with the existing `payroll` record and `payslipDocumentId`, without creating a duplicate payslip or sending a duplicate notification.
4. **Authoritative Payslip Generation & Vault Storage:**
   - Computes `gross_salary = basic_salary + allowances` and `net_salary = MAX(0, gross_salary - deductions)`.
   - Generates a branded HTML payslip (`SLIP-{YEAR}{MONTH}-{EMP_ID}`) and stores the binary document in the `documents` table (`category: 'PAYSLIP'`, `owner_entity_type: 'STAFF'`, `owner_entity_id: staffId`, `visibility_scope: 'PRIVATE'`).
5. **Durable Staff Notification:**
   - Resolves the staff member's user account (`linked_entity_id = staffId` or matching email) and dispatches a notification (`category: 'PAYROLL'`, `actionUrl: '/api/v1/documents/{payslipDocId}/download'`).
6. **Strict Payslip Ownership Enforcement (`GET /api/v1/payroll/slip/:id`):**
   - A staff member or teacher can view only their own payslip.
   - Attempting to access another staff member's payslip returns `HTTP 403 FORBIDDEN_PAYSLIP_ACCESS`.
