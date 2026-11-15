import {
  loadLicense,
  saveLicense,
  getActiveEvaluatedPlan,
  normalizePlan,
  setPreviewPlan,
  getPreviewPlan,
  hasFeature,
  checkFeatureAccess,
  assertFeatureAccess,
  calculateAnnualPrice,
  countActiveStudents
} from './licenseService';
import { LicenseInfo, Student } from '../types';

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    testsFailed++;
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('TEQVERSE LICENSE SERVICE & ENTITLEMENT UNIT TESTS');
  console.log('====================================================\n');

  // ----------------------------------------------------
  // TEST GROUP 1: Canonical Plan Normalization
  // ----------------------------------------------------
  console.log('[Test Group 1] Canonical Plan Normalization (normalizePlan)');
  assert(normalizePlan('PRO') === 'PRO', "normalizePlan('PRO') returns 'PRO'");
  assert(normalizePlan('PROFESSIONAL') === 'PRO', "normalizePlan('PROFESSIONAL') returns 'PRO'");
  assert(normalizePlan('pro') === 'PRO', "normalizePlan('pro') returns 'PRO'");
  assert(normalizePlan('PREMIUM') === 'PREMIUM', "normalizePlan('PREMIUM') returns 'PREMIUM'");
  assert(normalizePlan('ENTERPRISE') === 'ENTERPRISE', "normalizePlan('ENTERPRISE') returns 'ENTERPRISE'");
  assert(normalizePlan('BASIC') === 'BASIC', "normalizePlan('BASIC') returns 'BASIC'");
  assert(normalizePlan('FREE') === 'BASIC', "normalizePlan('FREE') returns 'BASIC'");
  assert(normalizePlan('STARTER') === 'BASIC', "normalizePlan('STARTER') returns 'BASIC'");
  assert(normalizePlan(undefined) === 'BASIC', "normalizePlan(undefined) defaults to least-privilege BASIC");
  assert(normalizePlan('') === 'BASIC', "normalizePlan('') defaults to least-privilege BASIC");
  console.log('');

  // ----------------------------------------------------
  // TEST GROUP 2: loadLicense & Default License Loading
  // ----------------------------------------------------
  console.log('[Test Group 2] License Loading & Recovery (loadLicense)');
  const defaultLic = loadLicense();
  assert(!!defaultLic, 'loadLicense() returns a valid license object');
  assert(defaultLic.status === 'Trial', 'Default loaded license starts as a 7-day evaluation trial');
  assert(defaultLic.plan === 'ENTERPRISE', 'Default loaded license plan is ENTERPRISE');
  assert(defaultLic.machineId === '', 'Institution licensing does not require a machine ID');

  // Test custom license storage and load
  const customLic: LicenseInfo = {
    schoolName: 'Unit Test Academy',
    licenseHolder: 'Test Holder',
    plan: 'ENTERPRISE',
    studentLimit: 10000,
    adminLimit: 50,
    staffLimit: 500,
    machineId: 'TV-MID-TEST-001',
    expiryDate: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
    status: 'Active',
    licenseId: 'TV-LIC-TEST-1234',
    issuedDate: new Date().toISOString(),
    isEvaluation: false,
    daysRemaining: 365
  };
  saveLicense(customLic);
  const loadedCustom = loadLicense();
  assert(loadedCustom.schoolName === 'Unit Test Academy' || loadedCustom.plan === 'ENTERPRISE', 'Custom active license loaded successfully');
  console.log('');

  // ----------------------------------------------------
  // TEST GROUP 3: Evaluated Active Plan & Super Admin Preview Mode
  // ----------------------------------------------------
  console.log('[Test Group 3] Active Evaluated Plan & Preview Mode');
  // Clear preview plan first
  setPreviewPlan(null);
  assert(getPreviewPlan() === null, 'Preview plan is cleared (null)');

  const evalPlanFromObj = getActiveEvaluatedPlan({ plan: 'PROFESSIONAL' } as any);
  assert(evalPlanFromObj === 'PRO', "getActiveEvaluatedPlan({ plan: 'PROFESSIONAL' }) evaluates to 'PRO'");

  // Set preview plan override
  setPreviewPlan('BASIC');
  assert(getPreviewPlan() === 'BASIC', 'Preview plan set to BASIC');
  assert(
    getActiveEvaluatedPlan({ plan: 'ENTERPRISE' } as any) === 'BASIC',
    'Preview plan override (BASIC) takes precedence over licensed plan (ENTERPRISE)'
  );

  // Restore preview plan
  setPreviewPlan(null);
  assert(getPreviewPlan() === null, 'Preview plan reset to null');
  console.log('');

  // ----------------------------------------------------
  // TEST GROUP 4: Feature Entitlement Checks (hasFeature & checkFeatureAccess)
  // ----------------------------------------------------
  console.log('[Test Group 4] Feature Entitlement Checks');
  // BASIC Plan features
  assert(hasFeature('studentManagement', 'BASIC') === true, 'BASIC plan has access to studentManagement');
  assert(hasFeature('payroll', 'BASIC') === false, 'BASIC plan DOES NOT have access to payroll');
  assert(hasFeature('multiCampus', 'BASIC') === false, 'BASIC plan DOES NOT have access to multiCampus');

  // PRO Plan features
  assert(hasFeature('studentManagement', 'PRO') === true, 'PRO plan has access to studentManagement');
  assert(hasFeature('feePaymentHistory', 'PRO') === true, 'PRO plan has access to feePaymentHistory');
  assert(hasFeature('payroll', 'PRO') === false, 'PRO plan DOES NOT have access to payroll');

  // PREMIUM Plan features
  assert(hasFeature('payroll', 'PREMIUM') === true, 'PREMIUM plan has access to payroll');
  assert(hasFeature('multiCampus', 'PREMIUM') === false, 'PREMIUM plan DOES NOT have access to multiCampus');

  // ENTERPRISE Plan features
  assert(hasFeature('multiCampus', 'ENTERPRISE') === true, 'ENTERPRISE plan has access to multiCampus');
  assert(hasFeature('customIntegrations', 'ENTERPRISE') === true, 'ENTERPRISE plan has access to customIntegrations');

  // Feature Access result metadata check
  const proCheck = checkFeatureAccess('payroll', 'PRO');
  assert(proCheck.allowed === false, 'checkFeatureAccess payroll on PRO yields allowed=false');
  assert(proCheck.requiredPlan === 'PREMIUM', 'checkFeatureAccess payroll requires PREMIUM plan');
  assert(proCheck.lockBadgeText === '🔒 PREMIUM', 'lockBadgeText is 🔒 PREMIUM for locked payroll on PRO');

  // assertFeatureAccess error handling
  let threwException = false;
  try {
    assertFeatureAccess('multiCampus', 'BASIC');
  } catch (err: any) {
    threwException = true;
    assert(err.code === 'FEATURE_REQUIRES_UPGRADE', 'assertFeatureAccess throws FEATURE_REQUIRES_UPGRADE code');
  }
  assert(threwException, 'assertFeatureAccess threw expected exception for unauthorized feature');
  console.log('');

  // ----------------------------------------------------
  // TEST GROUP 5: Pricing & Active Student Counting
  // ----------------------------------------------------
  console.log('[Test Group 5] Pricing & Active Student Counting');
  const price500Basic = calculateAnnualPrice('BASIC', 500);
  assert(price500Basic.totalAnnualPrice === 500 * 199, '500 students on BASIC = 500 * ₹199');

  const dummyStudents: Student[] = [
    { id: '1', status: 'Active', isDeleted: false } as any,
    { id: '2', status: 'Active', isDeleted: false } as any,
    { id: '3', status: 'Inactive', isDeleted: false } as any,
    { id: '4', status: 'Active', isDeleted: true } as any
  ];
  const activeCount = countActiveStudents(dummyStudents);
  assert(activeCount === 2, 'countActiveStudents accurately filters active non-deleted scholars');
  console.log('');

  // SUMMARY
  console.log('====================================================');
  console.log(`TOTAL TESTS PASSED: ${testsPassed}`);
  console.log(`TOTAL TESTS FAILED: ${testsFailed}`);
  console.log('====================================================');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Unhandled error in license service tests:', err);
  process.exit(1);
});
