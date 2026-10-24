# Unified Filter, Search, and Sort Toolbar

## 1. Overview
`src/components/common/UnifiedFilterToolbar.tsx` provides a single, compact, responsive toolbar for search, dropdown filtering, date-range selection, sorting, and one-click reset across TEQVERSE ERP views.

---

## 2. Component Capabilities (`UnifiedFilterToolbarProps`)
- **Debounced Search Input:** Instant search box with configurable placeholder and one-click clear (`X`) button.
- **Configurable Select Dropdowns (`filters`):** Supports any combination of Class, Section, Status, Category, Department, Role, or Payment Mode filters on a single horizontal row.
- **Integrated Date-Range Picker (`dateRange`):**
  - `From` (`startDate`) and `To` (`endDate`) native date inputs.
  - Inline validation badge (`Invalid range: From > To`) when `startDate > endDate`.
  - Quick date preset buttons (`Today`, `This Week`, `This Month`).
- **Sort Field & Direction Controls (`sort`):**
  - Dropdown for allowed sort fields (e.g., `First Name`, `Admission No`, `Class`, `Fee Balance`, `Created Date`) + toggle button for `ASC` / `DESC`.
- **Active Filter Count & Reset (`Clear All`):**
  - Displays the number of active filters and resets search, dropdowns, date range, and sort state in one click.
  - Displays `Showing X of Y records` counter badge.

---

## 3. Server-Side Search, Filter & Sort Integration (`GET /api/v1/students`)
In addition to client-side filtering, `GET /api/v1/students` supports full server-side query parameters:
- `search` — Matches `first_name`, `last_name`, `admission_no`, `father_name`, or `parent_phone` (`ILIKE`).
- `classGrade` — Filters by `class_grade` (ignores `'ALL'`).
- `section` — Filters by `section` (ignores `'ALL'`).
- `status` — Filters by `status` (ignores `'ALL'`).
- `sortBy` — Validated against a strict allowlist (`first_name`, `last_name`, `admission_no`, `class_grade`, `fee_balance`, `created_at`) to prevent SQL injection.
- `sortOrder` — Validated as `'ASC'` or `'DESC'`.
