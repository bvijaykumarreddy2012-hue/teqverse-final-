# TEQVERSE School Management ERP — Post-Login Dashboard Default Home & Deep Linking

## 1. Executive Summary & Architecture

### A. The Requirement
Ensure that upon authentication, the application immediately navigates to **Dashboard** (`dashboard`) as the default home screen for every user role that has dashboard view permissions. Previously, certain roles (e.g. Accountants, Teachers) landed on secondary screens such as Fees or Accounts due to priority order in candidate fallback arrays.

### B. Implementation Architecture (`src/App.tsx`)
1. **Default Post-Login Routing Logic**:
   - In `handleLogin(role, school, session, user)`:
     ```typescript
     let targetTab: NavItemKey = 'dashboard';
     try {
       const urlParams = new URLSearchParams(window.location.search);
       const deepLink = urlParams.get('tab') as NavItemKey | null;

       // 1. Deep Link check: If URL has ?tab=... and role has view permission, navigate to deep link
       if (deepLink && hasPermission(store, role, deepLink, 'view')) {
         targetTab = deepLink;
       } 
       // 2. Default Home: If role has dashboard view permission, land on dashboard
       else if (hasPermission(store, role, 'dashboard', 'view')) {
         targetTab = 'dashboard';
       } 
       // 3. Fallback: Check candidate tabs prioritizing dashboard first
       else {
         const candidateTabs: NavItemKey[] = [
           'dashboard', 'students', 'fees', 'attendance', 'accounts',
           'classes', 'library', 'transport'
         ];
         targetTab = candidateTabs.find(tab => hasPermission(store, role, tab, 'view')) || 'dashboard';
       }
     } catch {
       targetTab = hasPermission(store, role, 'dashboard', 'view') ? 'dashboard' : 'students';
     }
     setCurrentTab(targetTab);
     ```

2. **Session Termination & Clean State Reset**:
   - `handleLogout()`: Resets `currentTab` to `'dashboard'` and purges tokens/session caches.
   - `handleAutoLogout()`: Triggered upon 15 minutes of inactivity; securely resets `currentTab` to `'dashboard'`.
   - Direct-access permission enforcement hook (`useEffect` on `currentTab, userRole`): Repositions unauthorized tabs back to `'dashboard'`.

---

## 2. Automated Test Verification Results

All 18 automated test cases in `tests/test-login-dashboard-routing.ts` executed with 100% pass rate:

| Test ID | Test Description | Expected Result | Actual Result | Status |
| :---: | :--- | :--- | :--- | :---: |
| **#1** | Post-Login Default Landing for `Super Admin` | `dashboard` | `dashboard` | **PASS** |
| **#2** | Post-Login Default Landing for `School Admin` | `dashboard` | `dashboard` | **PASS** |
| **#3** | Post-Login Default Landing for `Admin` | `dashboard` | `dashboard` | **PASS** |
| **#4** | Post-Login Default Landing for `Principal` | `dashboard` | `dashboard` | **PASS** |
| **#5** | Post-Login Default Landing for `Vice Principal` | `dashboard` | `dashboard` | **PASS** |
| **#6** | Post-Login Default Landing for `Administrative Officer` | `dashboard` | `dashboard` | **PASS** |
| **#7** | Post-Login Default Landing for `Accountant` | `dashboard` | `dashboard` | **PASS** |
| **#8** | Post-Login Default Landing for `Cashier` | `dashboard` | `dashboard` | **PASS** |
| **#9** | Post-Login Default Landing for `Teacher` | `dashboard` | `dashboard` | **PASS** |
| **#10** | Post-Login Default Landing for `Class Teacher` | `dashboard` | `dashboard` | **PASS** |
| **#11** | Post-Login Default Landing for `Librarian` | `dashboard` | `dashboard` | **PASS** |
| **#12** | Post-Login Default Landing for `Receptionist` | `dashboard` | `dashboard` | **PASS** |
| **#13** | Post-Login Default Landing for `Transport Manager` | `dashboard` | `dashboard` | **PASS** |
| **#14** | Post-Login Default Landing for `Student` | `dashboard` | `dashboard` | **PASS** |
| **#15** | Post-Login Default Landing for `Parent` | `dashboard` | `dashboard` | **PASS** |
| **#16** | Deep Link `?tab=fees` Honored for Permitted Role (`Super Admin`) | `fees` | `fees` | **PASS** |
| **#17** | Unauthorized Deep Link Fallback to `dashboard` for Restricted Role (`Parent`) | `dashboard` | `dashboard` | **PASS** |
| **#18** | Reset Active View Tab to Dashboard on User Logout | `isAuthenticated: false, currentTab: dashboard` | `isAuthenticated: false, currentTab: dashboard` | **PASS** |

**Summary**: 18/18 Tests Passing (100% Pass Rate). Dashboard default landing and deep link protection are thoroughly verified across all 15 system roles.
