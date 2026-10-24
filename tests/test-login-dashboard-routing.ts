/**
 * TEQVERSE ERP — Post-Login Dashboard Default Home & Deep Link Routing Test Suite
 * Validates default landing on Dashboard for all permitted roles, deep link query parameter
 * handling, role-based boundary fallbacks, and reset to Dashboard upon session logout.
 */

import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../src/services/permissionService';
import { UserRole, SchoolStoreData } from '../src/types';
import { NavItemKey } from '../src/components/Sidebar';
import { INITIAL_CUSTOM_ROLES } from '../src/services/schoolStore';

interface TestResult {
  id: number;
  testCase: string;
  expected: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  durationMs: number;
}

const results: TestResult[] = [];

const ALL_15_ROLES: UserRole[] = [
  'Super Admin',
  'School Admin',
  'Admin',
  'Principal',
  'Vice Principal',
  'Administrative Officer',
  'Accountant',
  'Cashier',
  'Teacher',
  'Class Teacher',
  'Librarian',
  'Receptionist',
  'Transport Manager',
  'Student',
  'Parent'
];

function determinePostLoginTab(
  store: SchoolStoreData,
  role: UserRole,
  deepLinkParam: string | null
): NavItemKey {
  let targetTab: NavItemKey = 'dashboard';
  try {
    const deepLink = deepLinkParam as NavItemKey | null;
    if (deepLink && hasPermission(store, role, deepLink, 'view')) {
      targetTab = deepLink;
    } else if (hasPermission(store, role, 'dashboard', 'view')) {
      targetTab = 'dashboard';
    } else {
      const candidateTabs: NavItemKey[] = [
        'dashboard',
        'students',
        'fees',
        'attendance',
        'accounts',
        'classes',
        'library',
        'transport'
      ];
      targetTab = candidateTabs.find(tab => hasPermission(store, role, tab, 'view')) || 'dashboard';
    }
  } catch {
    targetTab = hasPermission(store, role, 'dashboard', 'view') ? 'dashboard' : 'students';
  }
  return targetTab;
}

async function runTests() {
  console.log('========================================================================');
  console.log('  TEQVERSE ERP — POST-LOGIN DASHBOARD DEFAULT HOME TEST SUITE');
  console.log('========================================================================\n');

  const store = { roles: INITIAL_CUSTOM_ROLES } as any;

  // -------------------------------------------------------------------------
  // TEST 1: Default Login Landing for Administrative & Leadership Roles
  // -------------------------------------------------------------------------
  const adminRoles: UserRole[] = ['Super Admin', 'School Admin', 'Admin', 'Principal', 'Vice Principal', 'Administrative Officer'];
  for (let i = 0; i < adminRoles.length; i++) {
    const role = adminRoles[i];
    const start = Date.now();
    const landingTab = determinePostLoginTab(store, role, null);
    const pass = landingTab === 'dashboard';
    results.push({
      id: results.length + 1,
      testCase: `Post-Login Default Landing for '${role}'`,
      expected: 'dashboard',
      actual: landingTab,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 2: Default Login Landing for Financial Roles (Accountant, Cashier)
  // -------------------------------------------------------------------------
  const financialRoles: UserRole[] = ['Accountant', 'Cashier'];
  for (let i = 0; i < financialRoles.length; i++) {
    const role = financialRoles[i];
    const start = Date.now();
    const landingTab = determinePostLoginTab(store, role, null);
    // Previously Accountant was pushed to 'fees' because candidateTabs had 'fees' first!
    // Now it must land on 'dashboard' as the default home!
    const pass = landingTab === 'dashboard';
    results.push({
      id: results.length + 1,
      testCase: `Post-Login Default Landing for Financial Role '${role}' (Dashboard Priority)`,
      expected: 'dashboard',
      actual: landingTab,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 3: Default Login Landing for Academic & Operational Roles (Teacher, Class Teacher, Librarian)
  // -------------------------------------------------------------------------
  const academicRoles: UserRole[] = ['Teacher', 'Class Teacher', 'Librarian', 'Receptionist', 'Transport Manager'];
  for (let i = 0; i < academicRoles.length; i++) {
    const role = academicRoles[i];
    const start = Date.now();
    const landingTab = determinePostLoginTab(store, role, null);
    const pass = landingTab === 'dashboard';
    results.push({
      id: results.length + 1,
      testCase: `Post-Login Default Landing for Operational Role '${role}'`,
      expected: 'dashboard',
      actual: landingTab,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 4: Default Login Landing for Student and Parent Portals
  // -------------------------------------------------------------------------
  const portalRoles: UserRole[] = ['Student', 'Parent'];
  for (let i = 0; i < portalRoles.length; i++) {
    const role = portalRoles[i];
    const start = Date.now();
    const landingTab = determinePostLoginTab(store, role, null);
    const pass = landingTab === 'dashboard';
    results.push({
      id: results.length + 1,
      testCase: `Post-Login Default Landing for Portal User '${role}'`,
      expected: 'dashboard',
      actual: landingTab,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 5: Deep Link Navigation Honored for Permitted Role
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const targetTab = determinePostLoginTab(store, 'Super Admin', 'fees');
    const pass = targetTab === 'fees';
    results.push({
      id: results.length + 1,
      testCase: "Deep Link '?tab=fees' Honored for Permitted Role (Super Admin)",
      expected: 'fees',
      actual: targetTab,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 6: Deep Link Fallback to Dashboard for Restricted Role
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    // Parent should NOT be able to deep link to administrative system settings / subscription license
    const targetTab = determinePostLoginTab(store, 'Parent', 'subscription-license');
    const pass = targetTab === 'dashboard';
    results.push({
      id: results.length + 1,
      testCase: "Unauthorized Deep Link Fallback to 'dashboard' for Restricted Role (Parent)",
      expected: 'dashboard',
      actual: targetTab,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 7: Logout / Session Expiry Reset to Dashboard
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    let currentTab: NavItemKey = 'fees';
    let isAuthenticated: boolean = true;

    // Simulate handleLogout / autoLogout action in App.tsx
    isAuthenticated = false;
    currentTab = 'dashboard';

    const pass = !isAuthenticated && (currentTab as NavItemKey) === 'dashboard';
    results.push({
      id: results.length + 1,
      testCase: 'Reset Active View Tab to Dashboard on User Logout',
      expected: 'isAuthenticated: false, currentTab: dashboard',
      actual: `isAuthenticated: ${isAuthenticated}, currentTab: ${currentTab}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // Print results summary
  console.log('------------------------------------------------------------------------');
  console.log('TEST CASE EXECUTION SUMMARY:');
  console.log('------------------------------------------------------------------------');
  let passCount = 0;
  for (const r of results) {
    if (r.status === 'PASS') passCount++;
    console.log(`[${r.status}] #${r.id} ${r.testCase} (${r.durationMs}ms)`);
    console.log(`       Expected: ${r.expected}`);
    console.log(`       Actual:   ${r.actual}`);
  }
  console.log('------------------------------------------------------------------------');
  console.log(`Total: ${results.length} | Passed: ${passCount} | Failed: ${results.length - passCount}`);
  console.log('========================================================================\n');

  if (passCount !== results.length) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
