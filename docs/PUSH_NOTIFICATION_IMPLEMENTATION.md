# Targeted Push & In-App Notification Implementation

## 1. Architecture Overview
The TEQVERSE ERP notification engine provides a unified, server-authorized notification pipeline backed by PostgreSQL (`in_app_notifications` and `device_tokens` tables) and Capacitor Push / Local Notifications for Android APK builds.

### Core Principles
1. **Database as Durable Source of Truth:** Every notification is atomically persisted in `in_app_notifications` before any external push dispatch is attempted.
2. **Truthful Delivery Status Reporting:**
   - Each notification tracks `delivery_status` (`DELIVERED_IN_APP`) and `push_status` (`DELIVERED`, `PENDING`, `FAILED`, or `SKIPPED`).
   - When `FCM_SERVER_KEY` is configured and active device tokens exist in `device_tokens`, the server dispatches via Firebase Cloud Messaging (`https://fcm.googleapis.com/fcm/send`) and records `push_status = 'DELIVERED'` or `'FAILED'`.
   - When external FCM credentials are not provisioned in the environment, the server persists the notification in PostgreSQL and records `push_status = 'PENDING'` with `push_error = 'FCM_SERVER_KEY not configured; persisted in-app notification record'` — never faking external push success.
3. **Deduplication / Idempotency:**
   - Every notification supports an `idempotency_key` (e.g., `fee-notif-{paymentId}-{userId}`, `salary-notif-{institutionId}-{staffId}-{month}-{year}`).
   - Before inserting, `dispatchDurableNotification()` queries `in_app_notifications` by `(institution_id, user_id, idempotency_key)`. Duplicate retries return `{ deduplicated: true }` without creating duplicate rows or sending duplicate alerts.

---

## 2. Supported Target Audiences (`POST /api/v1/notifications/send-targeted`)

| `targetScope` | Audience Resolution Logic |
|---|---|
| `ALL_STUDENTS` | All active `Student` user accounts in `req.user.institutionId` |
| `ALL_PARENTS` | All active `Parent` user accounts in `req.user.institutionId` |
| `ALL_TEACHERS` | All active `Teacher` and `Class Teacher` user accounts in `req.user.institutionId` |
| `ALL_STAFF` | All active staff/teacher/accountant/admin user accounts in `req.user.institutionId` |
| `CLASS_SECTION` | Resolves all students in `classGrade` (and optional `section`) within `req.user.institutionId`, plus their linked `Student` and/or `Parent` user accounts according to `includeStudents` and `includeParents` flags |
| `INDIVIDUAL_USERS` | Explicit list of `targetUserIds` verified against `req.user.institutionId` (cross-tenant user IDs are filtered out) |

---

## 3. Role-Based Broadcast Authorization

| Role | Permitted Broadcast Scopes |
|---|---|
| `Super Admin`, `School Admin`, `Institution Admin`, `Principal`, `Vice Principal` | All scopes within their institution (`ALL_STUDENTS`, `ALL_PARENTS`, `ALL_TEACHERS`, `ALL_STAFF`, `CLASS_SECTION`, `INDIVIDUAL_USERS`) |
| `Teacher`, `Class Teacher` | `CLASS_SECTION` and `INDIVIDUAL_USERS` only (mass broadcast to `ALL_STAFF` or `ALL_TEACHERS` is blocked with `HTTP 403 TEACHER_SCOPE_RESTRICTED`) |
| `Accountant`, `Cashier`, `Finance Manager` | Fee-related notifications (`category === 'FEES'`) only; non-fee broadcasts blocked with `HTTP 403 ACCOUNTS_SCOPE_RESTRICTED` |
| `HR Manager` | Staff-related notifications (`ALL_STAFF`, `ALL_TEACHERS`, `INDIVIDUAL_USERS`) |
| `Student`, `Parent` | Blocked from `POST /api/v1/notifications/send-targeted` with `HTTP 403 FORBIDDEN_BROADCAST` |

---

## 4. Endpoints
- `POST /api/v1/notifications/device-token` — Registers or updates an Android/Web push token for the authenticated user (`platform: 'ANDROID' | 'WEB' | 'WINDOWS'`).
- `POST /api/v1/notifications/send-targeted` — Resolves target recipients within the caller's institution and dispatches durable notifications.
- `GET /api/v1/notifications` — Returns notifications for the authenticated user (`unreadOnly` filter supported) along with `unreadCount`.
- `PUT /api/v1/notifications/:id/read` — Marks a specific notification as read (`is_read = TRUE`, `read_at = NOW()`).
- `PUT /api/v1/notifications/mark-all-read` — Marks all unread notifications for the authenticated user as read.
