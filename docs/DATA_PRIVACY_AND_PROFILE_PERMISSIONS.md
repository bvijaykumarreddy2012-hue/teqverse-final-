# TEQVERSE SCHOOL MANAGEMENT ERP — DATA PRIVACY & PROFILE PERMISSIONS

## 1. Governance & PII Protection
TEQVERSE ERP strictly enforces data privacy standards across all student, parent, and faculty profile views:

### Masking Rules
- **Aadhaar Identity Numbers**: Masked as `XXXX-XXXX-1234` by default across student and staff profiles.
- **Bank Account Credentials**: Masked as `XXXX-XXXX-5678` across staff payroll and profile cards.
- **Role-Gated Unmasking**: Unmask toggles are restricted strictly to authorized administrative roles (`Super Admin`, `School Admin`, `Principal`, `Accountant`, `HR Manager`).

---

## 2. Institution Tenant Isolation
All queries for student lifecycle history, schemes, issued items, staff qualifications, and notifications include strict `WHERE institution_id = $tenantId` clauses enforced by server-side JWT authentication middleware (`enforceTenantIsolation`).

---

## 3. RBAC Matrix for Profiles

| User Role | View Student Profile | Manage Schemes/Items | View Staff Profile | Manage Staff Details | View Financials |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Super Admin** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **School Admin** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Principal** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Accountant** | ✅ | ❌ | ✅ | ❌ | ✅ |
| **Teacher** | ✅ | ✅ (Assigned) | ✅ (Directory) | ❌ | ❌ |
| **Student / Parent** | ✅ (Self) | ✅ (View Self) | ❌ | ❌ | ✅ (Self Ledger) |
