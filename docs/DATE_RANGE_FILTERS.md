# Date-Range Filtering Architecture Across Reports & Modules

## 1. Overview
All date-sensitive reporting and operational views in TEQVERSE ERP support unified **From Date (`startDate`)** and **To Date (`endDate`)** filtering with quick presets (**Today**, **This Week**, **This Month**, **Clear**) and server-side validation.

---

## 2. Default Current-Month Behavior & Validation Rules

1. **Default Current Calendar Month:**
   - When `GET /api/v1/staff-attendance` or `GET /api/v1/staff-leaves` is queried without explicit `startDate` and `endDate` parameters, the backend automatically defaults to the first and last day of the current calendar month (`YYYY-MM-01` through `YYYY-MM-{lastDay}`) and returns `dateRange: { startDate, endDate }` in the response metadata.
2. **Invalid Date Range Rejection (`HTTP 400 INVALID_DATE_RANGE`):**
   - Across `/api/v1/staff-attendance`, `/api/v1/staff-leaves`, `/api/v1/payroll/records`, `/api/v1/attendance`, and `/api/v1/fees/payments`, if `new Date(startDate) > new Date(endDate)`, the server immediately rejects the request with `HTTP 400`:
     ```json
     {
       "error": "Invalid date range: startDate cannot be after endDate",
       "code": "INVALID_DATE_RANGE"
     }
     ```
3. **Inclusive End-of-Day Boundary:**
   - Timestamp comparisons (`created_at`, `payment_date`) normalize `endDate` to `23:59:59.999` so records created at any time on the selected `endDate` are included in the filtered dataset.

---

## 3. Endpoints Supporting `startDate` & `endDate`

| Endpoint | Date Column Filtered | Default Behavior | Validation |
|---|---|---|---|
| `GET /api/v1/staff-attendance` | `attendance_date` | Current calendar month (`YYYY-MM-01` .. `YYYY-MM-31`) | `HTTP 400 INVALID_DATE_RANGE` if `startDate > endDate` |
| `GET /api/v1/staff-leaves` | `start_date <= endDate AND end_date >= startDate` | Current calendar month | `HTTP 400 INVALID_DATE_RANGE` if `startDate > endDate` |
| `GET /api/v1/payroll/records` | `payment_date` & `payroll_month` | All confirmed records in institution | `HTTP 400 INVALID_DATE_RANGE` if `startDate > endDate` |
| `GET /api/v1/attendance` | `attendance_date` | Optional `date` or `startDate`..`endDate` | `HTTP 400 INVALID_DATE_RANGE` if `startDate > endDate` |
| `GET /api/v1/fees/payments` | `payment_date` | All fee receipts in institution | `HTTP 400 INVALID_DATE_RANGE` if `startDate > endDate` |
| `GET /api/v1/requests` | `created_at` | All requests in scope | Inclusive `startDate` .. `endDate` |
