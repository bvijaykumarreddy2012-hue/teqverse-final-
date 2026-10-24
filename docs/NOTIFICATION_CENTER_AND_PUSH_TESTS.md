# TEQVERSE SCHOOL MANAGEMENT ERP — NOTIFICATION CENTER & PUSH DELIVERY REPORT

## 1. Header Notification Popover Architecture
The header notification bell (`NotificationBellPopover.tsx`) provides an interactive real-time notification drawer in the main application bar for all authenticated users across Web, Windows Electron, and Android Capacitor.

### Key Features
- **Live Unread Counter Badge**: Displays real-time unread count fetched from PostgreSQL `in_app_notifications` table.
- **Interactive List**: Category icons (Fee Payment, Salary Disbursement, Exam Results, Document Review, Leave Updates, System Notices).
- **Read / Unread Toggles**: Individual "Mark as Read" and bulk "Mark All as Read" endpoints (`/api/v1/notifications/mark-read`).
- **Persistent Storage**: All notifications are backed by PostgreSQL and scoped by `institution_id` and `recipient_user_id`.

---

## 2. Event-Driven Notification Generation & Idempotency
Notifications are emitted from authoritative backend events using `idempotency_key` guarantees:

| Trigger Event | Target Recipient | Category | Idempotency Key Format |
| :--- | :--- | :--- | :--- |
| **Fee Payment Recorded** | Parent / Student | Fee Receipt | `fee_pay_${paymentId}` |
| **Salary Disbursed** | Teacher / Staff | Salary Confirmation | `payroll_${payrollId}` |
| **Exam Marks Published** | Student / Parent | Exam Result | `exam_publish_${examId}` |
| **Leave Status Updated** | Staff | Leave Status | `leave_${leaveId}` |
| **Document Reviewed** | Student / Staff | Document Review | `doc_rev_${docId}` |

---

## 3. Push Delivery Status Strategy
- **In-App Persistent Notifications**: 100% OPERATIONAL across all platforms.
- **Firebase Cloud Messaging (FCM)**: Configured for native Android Capacitor builds.
- **Truthful Push Delivery Classification**: When FCM credentials or physical device registration tokens are absent, `push_status` is explicitly flagged as `'BLOCKED'`. Persistent in-app notifications continue delivering without false claims.

---

## 4. Test Verification
- **Test Suite**: `tests/test-notifications-and-profiles.ts` PASSED.
- **Idempotency Check**: Verified duplicate triggers do not generate duplicate rows.
