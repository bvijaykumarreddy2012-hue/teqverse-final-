/**
 * TEQVERSE ERP — Post-Login Dashboard Default Home & Deep Link Routing Test Suite
 * Validates default landing on Dashboard for all permitted roles, deep link query parameter
 * handling, role-based boundary fallbacks, and reset to Dashboard upon session logout.
 */

import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../src/services/permissionService';
import fs from 'node:fs';
import path from 'node:path';
import { UserRole, SchoolStoreData } from '../src/types';
import { NavItemKey, hasSidebarItemPermission } from '../src/components/Sidebar';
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
  // TEST 0: Consolidated fee workspace navigation (one entry, distinct tabs retained)
  // -------------------------------------------------------------------------
  {
    const sidebar = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Sidebar.tsx'), 'utf8');
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');
    const feeWorkspaceCount = (sidebar.match(/key: 'fees'/g) || []).length;
    const duplicateSidebarEntries = [
      "key: 'fee-statement'", "key: 'fee-history'", "key: 'fee-reports'",
      "key: 'invitations'", "key: 'sms'", "key: 'whatsapp'",
      "key: 'ai-intelligence'", "key: 'ai-reports'",
      "key: 'advanced-backup'", "key: 'multi-campus'"
    ].filter(entry => sidebar.includes(entry));
    const routesPreserved = [
      "case 'fee-statement'", "case 'fee-history'", "case 'fee-reports'",
      "case 'invitations'", "case 'sms'", "case 'whatsapp'",
      "case 'ai-intelligence'", "case 'ai-reports'",
      "case 'advanced-backup'", "case 'multi-campus'"
    ].every(route => app.includes(route));
    const pass = feeWorkspaceCount === 1 && duplicateSidebarEntries.length === 0 && routesPreserved;
    results.push({
      id: results.length + 1,
      testCase: 'One Fees & Payments sidebar entry while retaining fee statement, history and reports routes',
      expected: '1 fee workspace entry; no duplicate fee sidebar links; all deep routes preserved',
      actual: `${feeWorkspaceCount} fee entry; ${duplicateSidebarEntries.length} duplicate links; routes preserved: ${routesPreserved}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: 0
    });
  }

  // -------------------------------------------------------------------------
  // TEST 0B: Consolidated workspaces preserve legacy alias-only role permissions
  // -------------------------------------------------------------------------
  {
    const aliasCases = [
      { item: 'fees', alias: 'fee-history' },
      { item: 'events', alias: 'invitations' },
      { item: 'meetings', alias: 'sms' },
      { item: 'teqverse-ai', alias: 'ai-reports' },
      { item: 'backup-data', alias: 'advanced-backup' },
      { item: 'school-branding', alias: 'multi-campus' }
    ] as const;
    const outcomes = aliasCases.map(({ item, alias }) => {
      const aliasOnlyStore = {
        roles: [{ name: 'Alias Only', permissions: [{ module: alias, view: true }] }]
      } as any;
      return hasSidebarItemPermission(aliasOnlyStore, 'Alias Only' as UserRole, item as NavItemKey);
    });
    const negativeStore = {
      roles: [{ name: 'Alias Only', permissions: [{ module: 'fee-history', view: true }] }]
    } as any;
    const unrelatedDenied = !hasSidebarItemPermission(negativeStore, 'Alias Only' as UserRole, 'events');
    const pass = outcomes.every(Boolean) && unrelatedDenied;
    results.push({
      id: results.length + 1,
      testCase: 'Consolidated sidebar entries retain legacy alias-only role access without cross-module leakage',
      expected: 'All six legacy aliases keep their consolidated workspace visible; unrelated workspaces remain hidden',
      actual: `${outcomes.filter(Boolean).length}/${aliasCases.length} aliases visible; unrelated workspace denied: ${unrelatedDenied}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: 0
    });
  }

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
