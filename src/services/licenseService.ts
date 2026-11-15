import { LicenseInfo, PlanLimitConfig, PlanType, Student } from '../types';
import { apiClient } from './apiClient';

export type CanonicalPlan = 'BASIC' | 'PRO' | 'PREMIUM' | 'ENTERPRISE';

// Annual Active-Student Based Pricing Rates
export const ANNUAL_PER_STUDENT_PRICING: Record<
  CanonicalPlan,
  { ratePerStudent: number | null; label: string; perText: string; title: string; maxStudentsText?: string }
> = {
  BASIC: {
    ratePerStudent: 199,
    label: '₹199',
    perText: '₹199 / active student / year',
    title: 'Basic Plan',
    maxStudentsText: 'Up to 300 active students'
  },
  PRO: {
    ratePerStudent: 249,
    label: '₹249',
    perText: '₹249 / active student / year',
    title: 'Professional Plan',
    maxStudentsText: 'Up to 750 active students'
  },
  PREMIUM: {
    ratePerStudent: 299,
    label: '₹299',
    perText: '₹299 / active student / year',
    title: 'Premium Plan',
    maxStudentsText: 'Up to 1,500 active students'
  },
  ENTERPRISE: {
    ratePerStudent: null,
    label: '₹349 - ₹999',
    perText: 'Custom / ₹349 - ₹999 / active student / year',
    title: 'Enterprise Plan',
    maxStudentsText: '1,500+ / 5,000+ active students'
  }
};

// Plan Hierarchy Ranking
export const PLAN_RANKS: Record<string, number> = {
  FREE: 1,
  STARTER: 1,
  BASIC: 1,
  PRO: 2,
  PROFESSIONAL: 2,
  PREMIUM: 3,
  ENTERPRISE: 4
};

export function normalizePlan(plan?: PlanType | string): CanonicalPlan {
  if (!plan) return 'ENTERPRISE';
  const upper = plan.toUpperCase();
  if (upper === 'PRO' || upper === 'PROFESSIONAL') return 'PRO';
  if (upper === 'PREMIUM') return 'PREMIUM';
  if (upper === 'ENTERPRISE') return 'ENTERPRISE';
  return 'BASIC';
}

/**
 * Indian currency format helper (e.g. ₹1,00,000)
 */
export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount);
}

/**
 * Calculates real annual price based on actual active students
 */
export function calculateAnnualPrice(
  plan: CanonicalPlan,
  activeStudentCount: number
): {
  ratePerStudent: number | null;
  totalAnnualPrice: number | null;
  formattedTotal: string;
  formattedRate: string;
  formulaText: string;
} {
  const cfg = ANNUAL_PER_STUDENT_PRICING[plan];
  if (cfg.ratePerStudent === null) {
    return {
      ratePerStudent: null,
      totalAnnualPrice: null,
      formattedTotal: 'Custom',
      formattedRate: cfg.label,
      formulaText: 'Custom / ₹349 - ₹999 / active student / year (1,500+ students)'
    };
  }

  const total = activeStudentCount * cfg.ratePerStudent;
  return {
    ratePerStudent: cfg.ratePerStudent,
    totalAnnualPrice: total,
    formattedTotal: formatInr(total),
    formattedRate: formatInr(cfg.ratePerStudent),
    formulaText: `${activeStudentCount.toLocaleString('en-IN')} active students × ₹${cfg.ratePerStudent} = ${formatInr(total)}/year`
  };
}

// -------------------------------------------------------------
// CENTRAL FEATURE ENTITLEMENT ENGINE
// -------------------------------------------------------------
export type FeatureKey =
  // Basic features (BASIC)
  | 'studentManagement'
  | 'parentManagement'
  | 'attendanceBasic'
  | 'feeCollection'
  | 'feeReceipt'
  | 'examBasic'
  | 'examResults'
  | 'certificatesBasic'
  | 'idCardsBasic'
  | 'libraryBasic'
  | 'inventoryBasic'
  | 'basicReports'
  // Professional features (PRO)
  | 'feePaymentHistory'
  | 'feeStatement'
  | 'feeAdvancedReports'
  | 'accountStatement'
  | 'studentStatement'
  | 'feeLedger'
  | 'attendanceAdvanced'
  | 'examAdvanced'
  | 'advancedReports'
  | 'bulkExport'
  | 'sms'
  | 'whatsapp'
  | 'advancedCommunication'
  | 'advancedIdCards'
  | 'advancedCertificates'
  | 'hallTickets'
  | 'meetings'
  | 'eventsInvitations'
  | 'transportFleet'
  | 'hostel'
  // Premium features (PREMIUM)
  | 'teqverseAI'
  | 'aiReports'
  | 'advancedAnalytics'
  | 'automation'
  | 'advancedBackup'
  | 'advancedIntegrations'
  | 'advancedDocumentProcessing'
  | 'payroll'
  | 'gpsTelemetry'
  // Enterprise features (ENTERPRISE)
  | 'multiCampus'
  | 'apiAccess'
  | 'customIntegrations'
  | 'customWorkflows'
  | 'enterpriseRbac'
  | 'customBranding'
  | 'enterpriseBackup'
  | 'dedicatedDeployment';

export interface FeatureDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  requiredPlan: CanonicalPlan;
  category: 'Academics' | 'Finance' | 'Communication' | 'AI & Automation' | 'Administration' | 'Platform';
  unlockedBenefits?: string[];
}

export const FEATURE_REGISTRY: Record<FeatureKey, FeatureDefinition> = {
  // BASIC TIER
  studentManagement: {
    key: 'studentManagement',
    label: 'Student Directory & Lifecycle',
    description: 'Student enrollments, bio-data records, and classroom roster management',
    requiredPlan: 'BASIC',
    category: 'Academics'
  },
  parentManagement: {
    key: 'parentManagement',
    label: 'Parent & Guardian Directory',
    description: 'Primary emergency contacts and parent communication records',
    requiredPlan: 'BASIC',
    category: 'Communication'
  },
  attendanceBasic: {
    key: 'attendanceBasic',
    label: 'Basic Daily Attendance',
    description: 'Class-wise roll call and manual daily attendance marking',
    requiredPlan: 'BASIC',
    category: 'Academics'
  },
  feeCollection: {
    key: 'feeCollection',
    label: 'Fee Collection Counter',
    description: 'Accept student tuition payments, cash and bank deposits',
    requiredPlan: 'BASIC',
    category: 'Finance'
  },
  feeReceipt: {
    key: 'feeReceipt',
    label: 'Basic Fee Receipts',
    description: 'Printable GST/school fee receipt generator with seal',
    requiredPlan: 'BASIC',
    category: 'Finance'
  },
  examBasic: {
    key: 'examBasic',
    label: 'Basic Examinations',
    description: 'Exam scheduling and subject marks recording',
    requiredPlan: 'BASIC',
    category: 'Academics'
  },
  examResults: {
    key: 'examResults',
    label: 'Basic Exam Results',
    description: 'Standard marks entry and term pass/fail tabulation',
    requiredPlan: 'BASIC',
    category: 'Academics'
  },
  certificatesBasic: {
    key: 'certificatesBasic',
    label: 'Basic Certificates',
    description: 'Standard Study Certificate generation',
    requiredPlan: 'BASIC',
    category: 'Academics'
  },
  idCardsBasic: {
    key: 'idCardsBasic',
    label: 'Basic ID Cards',
    description: 'Single template printable scholar identification cards',
    requiredPlan: 'BASIC',
    category: 'Administration'
  },
  libraryBasic: {
    key: 'libraryBasic',
    label: 'Basic Library Catalog',
    description: 'Book registry and issue/return ledger',
    requiredPlan: 'BASIC',
    category: 'Administration'
  },
  inventoryBasic: {
    key: 'inventoryBasic',
    label: 'Basic Inventory',
    description: 'School supplies, textbooks and uniform stock tracking',
    requiredPlan: 'BASIC',
    category: 'Administration'
  },
  basicReports: {
    key: 'basicReports',
    label: 'Basic Reports',
    description: 'Standard student counts, fee summaries and attendance registers',
    requiredPlan: 'BASIC',
    category: 'Administration'
  },

  // PRO TIER
  feePaymentHistory: {
    key: 'feePaymentHistory',
    label: 'Payment History & Ledger',
    description: 'Multi-term transaction logs, payment mode splits, and reverse entries',
    requiredPlan: 'PRO',
    category: 'Finance',
    unlockedBenefits: [
      'Multi-year transaction timeline & ledger search',
      'UPI / NetBanking / Cheque payment reconciliation',
      'Instant payment receipt reprint and duplicate issuance',
      'Transaction reversal and auditing logs'
    ]
  },
  feeStatement: {
    key: 'feeStatement',
    label: 'Student Fee Statement',
    description: 'Complete student-wise debit/credit statement with due aging breakdown',
    requiredPlan: 'PRO',
    category: 'Finance',
    unlockedBenefits: [
      'Comprehensive student fee statement with dues aging',
      'Official printable account statements for parents',
      'Installment breakdown and term-wise ledger balance',
      'Concession, scholarship, and discount audit tracking'
    ]
  },
  feeAdvancedReports: {
    key: 'feeAdvancedReports',
    label: 'Advanced Fee Reports',
    description: 'Category-wise collection reports, defaulter aging, and discount tracking',
    requiredPlan: 'PRO',
    category: 'Finance',
    unlockedBenefits: [
      'Defaulters aging analysis (>₹10,000 / >30 days)',
      'Head-wise collections (Tuition, Bus, Lab, Exam)',
      'Bank deposit reconciliation summaries',
      'Annual P&L fee realization percentages'
    ]
  },
  accountStatement: {
    key: 'accountStatement',
    label: 'Account Daybook Statement',
    description: 'Double-entry daybook journals and income/expense ledgers',
    requiredPlan: 'PRO',
    category: 'Finance'
  },
  studentStatement: {
    key: 'studentStatement',
    label: 'Scholar Academic Statement',
    description: 'Multi-term academic progress report card and cumulative records',
    requiredPlan: 'PRO',
    category: 'Academics'
  },
  feeLedger: {
    key: 'feeLedger',
    label: 'Fee Treasury Ledger',
    description: 'Audited financial balance sheet and collection counters',
    requiredPlan: 'PRO',
    category: 'Finance'
  },
  attendanceAdvanced: {
    key: 'attendanceAdvanced',
    label: 'Advanced Attendance Analytics',
    description: 'QR Code/Biometric scanner, monthly heatmap, and absentee alerts',
    requiredPlan: 'PRO',
    category: 'Academics'
  },
  examAdvanced: {
    key: 'examAdvanced',
    label: 'Advanced Examination Suite',
    description: 'Board paper generation, CBSE/ICSE grade calculation, and percentile ranks',
    requiredPlan: 'PRO',
    category: 'Academics'
  },
  advancedReports: {
    key: 'advancedReports',
    label: 'Advanced Institutional Reports',
    description: 'Deep cohort analysis, demographic splits, and multi-year comparisons',
    requiredPlan: 'PRO',
    category: 'Administration'
  },
  bulkExport: {
    key: 'bulkExport',
    label: 'Bulk Excel & CSV Exports',
    description: 'Export hundreds of scholar profiles, ledgers, and exam scores in one click',
    requiredPlan: 'PRO',
    category: 'Platform'
  },
  sms: {
    key: 'sms',
    label: 'Direct SMS Gateway',
    description: 'Automated SMS delivery for fee reminders, attendance, and exam passes',
    requiredPlan: 'PRO',
    category: 'Communication'
  },
  whatsapp: {
    key: 'whatsapp',
    label: 'WhatsApp Broadcast Messaging',
    description: 'Official WhatsApp circular notifications with PDF receipt attachments',
    requiredPlan: 'PRO',
    category: 'Communication'
  },
  advancedCommunication: {
    key: 'advancedCommunication',
    label: 'Parent Communication Suite',
    description: 'Bulk SMS, WhatsApp templates, and automated circular dispatches',
    requiredPlan: 'PRO',
    category: 'Communication'
  },
  advancedIdCards: {
    key: 'advancedIdCards',
    label: 'Multi-Template ID Card Generator',
    description: 'Smart Barcode/QR RFID encoded ID badges with bulk A4 sheet printing',
    requiredPlan: 'PRO',
    category: 'Administration'
  },
  advancedCertificates: {
    key: 'advancedCertificates',
    label: 'Official Certificate Suite',
    description: 'Transfer Certificate (TC), Bonafide, Character, and Conduct certificates',
    requiredPlan: 'PRO',
    category: 'Administration'
  },
  hallTickets: {
    key: 'hallTickets',
    label: 'Hall Ticket & Admit Card Generator',
    description: 'Board examination hall tickets with scholar photos, timetable, and QR codes',
    requiredPlan: 'PRO',
    category: 'Academics'
  },
  meetings: {
    key: 'meetings',
    label: 'PTM & Staff Meeting Minutes',
    description: 'Minutes of Meeting (MoM), parent-teacher agenda, and staff action trackers',
    requiredPlan: 'PRO',
    category: 'Communication'
  },
  eventsInvitations: {
    key: 'eventsInvitations',
    label: 'Event & Festival Invitations',
    description: '18+ professional graphic invitation card templates with custom branding',
    requiredPlan: 'PRO',
    category: 'Communication'
  },
  transportFleet: {
    key: 'transportFleet',
    label: 'Transport Fleet & Route Logistics',
    description: 'Bus route allocation, driver rosters, stop pickups, and fee linking',
    requiredPlan: 'PRO',
    category: 'Administration'
  },
  hostel: {
    key: 'hostel',
    label: 'Hostel & Boarding Administration',
    description: 'Room allocations, warden registers, mess plans, and residential fees',
    requiredPlan: 'PRO',
    category: 'Administration'
  },

  // PREMIUM TIER
  teqverseAI: {
    key: 'teqverseAI',
    label: 'TEQVERSE AI School Assistant',
    description: 'Institutional AI engine answering operational, fee, and absentee queries in real-time',
    requiredPlan: 'PREMIUM',
    category: 'AI & Automation',
    unlockedBenefits: [
      'Grounded conversational assistant querying authorized school database',
      'Daily absentees and Class 8-A roll call intelligence',
      'Automated parent fee collection follow-up generation',
      'Multilingual voice commands across Telugu, Hindi, Tamil & English'
    ]
  },
  aiReports: {
    key: 'aiReports',
    label: 'AI Principal Daily Reports',
    description: 'Automated executive operational briefing with anomaly detection and recommendations',
    requiredPlan: 'PREMIUM',
    category: 'AI & Automation'
  },
  advancedAnalytics: {
    key: 'advancedAnalytics',
    label: 'Advanced AI Analytics & P&L',
    description: 'Predictive revenue forecasting, student churn models, and fee realization curves',
    requiredPlan: 'PREMIUM',
    category: 'Finance'
  },
  automation: {
    key: 'automation',
    label: 'Smart ERP Automation',
    description: 'Scheduled fee notices, automated daily SMS dispatches, and trigger pipelines',
    requiredPlan: 'PREMIUM',
    category: 'AI & Automation'
  },
  advancedBackup: {
    key: 'advancedBackup',
    label: 'Scheduled Automated Backups',
    description: 'Automated background local snapshots, encrypted archives, and cloud vault sync',
    requiredPlan: 'PREMIUM',
    category: 'Platform'
  },
  advancedIntegrations: {
    key: 'advancedIntegrations',
    label: 'Payment Gateways & Biometric SDK',
    description: 'Razorpay, PayU UPI auto-reconciliation, and biometric machine API hooks',
    requiredPlan: 'PREMIUM',
    category: 'Platform'
  },
  advancedDocumentProcessing: {
    key: 'advancedDocumentProcessing',
    label: 'Universal OCR & Doc Intelligence',
    description: 'Aadhaar, Marksheet, and TC scan-to-form auto-fill with Word and Excel exports',
    requiredPlan: 'PREMIUM',
    category: 'AI & Automation'
  },
  payroll: {
    key: 'payroll',
    label: 'Staff HR & Payroll Payslips',
    description: 'Staff salary calculation, HRA/PF/ESI deductions, and monthly salary slips',
    requiredPlan: 'PREMIUM',
    category: 'Administration'
  },
  gpsTelemetry: {
    key: 'gpsTelemetry',
    label: 'Live Bus GPS Telemetry',
    description: 'Real-time vehicle map tracking, speed limits, and parent stop alerts',
    requiredPlan: 'PREMIUM',
    category: 'Administration'
  },

  // ENTERPRISE TIER
  multiCampus: {
    key: 'multiCampus',
    label: 'Multi-Campus Architecture',
    description: 'Centralized group administration over multiple schools, branches, and boards',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform',
    unlockedBenefits: [
      'Manage multiple schools and branches under one central login',
      'Cross-campus transfer workflows and aggregate board statistics',
      'Unified treasury and group-wide financial balance sheets',
      'Custom campus-specific fee schedules and academic calendars'
    ]
  },
  apiAccess: {
    key: 'apiAccess',
    label: 'Enterprise REST API Access',
    description: 'Full programmatic access to students, attendance, fee, and results endpoints',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform',
    unlockedBenefits: [
      'High-throughput REST API with OAuth2 and secure API keys',
      'Webhooks for real-time fee payments and biometric check-ins',
      'Custom SIS / Government Education Portal synchronizer',
      'Custom database connectors and warehouse ingestion'
    ]
  },
  customIntegrations: {
    key: 'customIntegrations',
    label: 'Custom Integrations & ERP Hooks',
    description: 'Bespoke third-party integrations, bank host-to-host feeds, and ERP sync',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform'
  },
  customWorkflows: {
    key: 'customWorkflows',
    label: 'Custom Approval Workflows',
    description: 'Custom multi-tier approvals for admissions, fee waivers, and refunds',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform'
  },
  enterpriseRbac: {
    key: 'enterpriseRbac',
    label: 'Enterprise RBAC & Audit Trails',
    description: 'Custom role creator, 50+ granular capability switches, and IP-locked sessions',
    requiredPlan: 'ENTERPRISE',
    category: 'Administration'
  },
  customBranding: {
    key: 'customBranding',
    label: 'Bespoke White-Label Branding',
    description: 'Custom school domain, branded mobile APK splash, and official digital seals',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform'
  },
  enterpriseBackup: {
    key: 'enterpriseBackup',
    label: 'Enterprise Multi-Node Replication',
    description: 'Real-time multi-server clustering and zero data loss replication',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform'
  },
  dedicatedDeployment: {
    key: 'dedicatedDeployment',
    label: 'Dedicated On-Premise / Cloud Deployment',
    description: 'Isolated private server deployment with 24/7 dedicated engineering SLA',
    requiredPlan: 'ENTERPRISE',
    category: 'Platform'
  }
};

// Safe cross-environment storage helper (supports Browser localStorage & Node.js/Server memory fallback)
const inMemoryStorage = new Map<string, string>();

function getStorageItem(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem) {
      return localStorage.getItem(key);
    }
  } catch {
    // Ignore
  }
  return inMemoryStorage.get(key) || null;
}

function setStorageItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.setItem) {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore
  }
  inMemoryStorage.set(key, value);
}

function removeStorageItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.removeItem) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
  inMemoryStorage.delete(key);
}

// -------------------------------------------------------------
// SUPER ADMIN PLAN PREVIEW / TEST MODE
// -------------------------------------------------------------
const STORAGE_KEY_PREVIEW_PLAN = 'teqverse_license_preview_plan';

export function getPreviewPlan(): CanonicalPlan | null {
  try {
    const val = getStorageItem(STORAGE_KEY_PREVIEW_PLAN);
    if (val && ['BASIC', 'PRO', 'PREMIUM', 'ENTERPRISE'].includes(val)) {
      return val as CanonicalPlan;
    }
  } catch {
    // ignore
  }
  return null;
}

export function setPreviewPlan(plan: CanonicalPlan | null): void {
  try {
    if (plan) {
      setStorageItem(STORAGE_KEY_PREVIEW_PLAN, plan);
    } else {
      removeStorageItem(STORAGE_KEY_PREVIEW_PLAN);
    }
    if (typeof window !== 'undefined' && window.dispatchEvent) {
      window.dispatchEvent(
        new CustomEvent('teqverse-preview-plan-changed', {
          detail: { previewPlan: plan }
        })
      );
    }
  } catch {
    // ignore
  }
}

/**
 * Returns the currently active evaluated plan.
 * If Super Admin preview mode is active, returns preview plan.
 * Otherwise, returns the licensed plan (defaults to ENTERPRISE).
 */
export function getActiveEvaluatedPlan(license?: LicenseInfo): CanonicalPlan {
  const preview = getPreviewPlan();
  if (preview) {
    return preview;
  }
  if (license?.plan) {
    return normalizePlan(license.plan);
  }
  try {
    const saved = getStorageItem(STORAGE_KEY_LICENSE);
    if (saved) {
      const p = JSON.parse(saved);
      if (p?.plan) {
        return normalizePlan(p.plan);
      }
    }
  } catch {
    // ignore
  }
  return 'ENTERPRISE';
}

/**
 * Executes a backend/API action with plan feature guard. Rejects unauthorized plan features.
 */
export function executePlanGuardedAction<T>(
  featureKey: FeatureKey,
  action: () => T,
  plan?: PlanType | CanonicalPlan
): {
  success: boolean;
  data?: T;
  error?: {
    code: 'FEATURE_REQUIRES_UPGRADE';
    requiredPlan: CanonicalPlan;
    currentPlan: CanonicalPlan;
    message: string;
  };
} {
  try {
    assertFeatureAccess(featureKey, plan);
    return { success: true, data: action() };
  } catch (err: any) {
    return {
      success: false,
      error: {
        code: 'FEATURE_REQUIRES_UPGRADE',
        requiredPlan: err.requiredPlan,
        currentPlan: err.currentPlan,
        message: err.message
      }
    };
  }
}

/**
 * Central Feature Entitlement Check
 */
export function hasFeature(featureKey: FeatureKey, plan?: PlanType | CanonicalPlan): boolean {
  const currentPlan = plan ? normalizePlan(plan) : getActiveEvaluatedPlan();
  const def = FEATURE_REGISTRY[featureKey];
  if (!def) return true;

  const currentRank = PLAN_RANKS[currentPlan] || 4;
  const requiredRank = PLAN_RANKS[def.requiredPlan] || 1;

  return currentRank >= requiredRank;
}

export interface FeatureAccessResult {
  allowed: boolean;
  featureKey: FeatureKey;
  label: string;
  description: string;
  requiredPlan: CanonicalPlan;
  currentPlan: CanonicalPlan;
  planBadge: 'BASIC' | 'PRO' | 'PREMIUM' | 'ENT';
  lockBadgeText: '🔒 PRO' | '🔒 PREMIUM' | '🔒 ENT' | '';
  ratePerStudent: string;
  unlockedBenefits: string[];
}

export function checkFeatureAccess(
  featureKey: FeatureKey,
  plan?: PlanType | CanonicalPlan
): FeatureAccessResult {
  const currentPlan = plan ? normalizePlan(plan) : getActiveEvaluatedPlan();
  const def = FEATURE_REGISTRY[featureKey] || {
    key: featureKey,
    label: featureKey,
    description: 'TEQVERSE ERP Module',
    requiredPlan: 'BASIC' as CanonicalPlan,
    category: 'Platform' as const
  };

  const currentRank = PLAN_RANKS[currentPlan] || 4;
  const requiredRank = PLAN_RANKS[def.requiredPlan] || 1;
  const allowed = currentRank >= requiredRank;

  const planBadge: 'BASIC' | 'PRO' | 'PREMIUM' | 'ENT' =
    def.requiredPlan === 'ENTERPRISE' ? 'ENT' : def.requiredPlan;

  const lockBadgeText = allowed
    ? ''
    : def.requiredPlan === 'ENTERPRISE'
    ? '🔒 ENT'
    : (`🔒 ${def.requiredPlan}` as '🔒 PRO' | '🔒 PREMIUM');

  const pricing = ANNUAL_PER_STUDENT_PRICING[def.requiredPlan];

  return {
    allowed,
    featureKey,
    label: def.label,
    description: def.description,
    requiredPlan: def.requiredPlan,
    currentPlan,
    planBadge,
    lockBadgeText,
    ratePerStudent: pricing.perText,
    unlockedBenefits: def.unlockedBenefits || [
      `${def.label} complete workflow`,
      `Full data reporting & export integration`,
      `Automated alerts and notifications`,
      `Audited role-based security access`
    ]
  };
}

/**
 * Backend / API request assertion: rejects unauthorized requests
 */
export function assertFeatureAccess(featureKey: FeatureKey, plan?: PlanType | CanonicalPlan): void {
  const result = checkFeatureAccess(featureKey, plan);
  if (!result.allowed) {
    const err: any = new Error(
      `FEATURE_REQUIRES_UPGRADE: Feature '${result.label}' requires ${result.requiredPlan} plan. Current plan is ${result.currentPlan}.`
    );
    err.code = 'FEATURE_REQUIRES_UPGRADE';
    err.requiredPlan = result.requiredPlan;
    err.currentPlan = result.currentPlan;
    throw err;
  }
}

// -------------------------------------------------------------
// LEGACY COMPATIBILITY HELPERS
// -------------------------------------------------------------
export const PLAN_CONFIGS: Record<PlanType, PlanLimitConfig> = {
  FREE: {
    title: 'Basic Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: ['Student Management', 'Parent Management', 'Basic Attendance', 'Basic Fees']
  },
  STARTER: {
    title: 'Basic Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: ['Student Management', 'Parent Management', 'Basic Attendance', 'Basic Fees']
  },
  BASIC: {
    title: 'Basic Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: [
      'Student Management',
      'Parent Management',
      'Basic Attendance',
      'Basic Fee Collection',
      'Basic Fee Receipt',
      'Basic Examinations',
      'Basic Results',
      'Basic Certificates',
      'Basic ID Cards',
      'Basic Library',
      'Basic Inventory',
      'Basic Reports'
    ]
  },
  PROFESSIONAL: {
    title: 'Professional Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: [
      'Everything in Basic',
      'Payment History',
      'Fee Statements',
      'Advanced Fee Reports',
      'Advanced Attendance',
      'Advanced Examination Reports',
      'Bulk Excel Export',
      'Advanced PDF Reports',
      'Advanced ID Card Management',
      'Advanced Certificate Management',
      'SMS & WhatsApp',
      'Advanced Communication'
    ]
  },
  PRO: {
    title: 'Professional Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: [
      'Everything in Basic',
      'Payment History',
      'Fee Statements',
      'Advanced Fee Reports',
      'Advanced Attendance',
      'Advanced Examination Reports',
      'Bulk Excel Export',
      'Advanced PDF Reports',
      'Advanced ID Card Management',
      'Advanced Certificate Management',
      'SMS & WhatsApp',
      'Advanced Communication'
    ]
  },
  PREMIUM: {
    title: 'Premium Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: [
      'Everything in Professional',
      'TEQVERSE AI',
      'AI Assistant',
      'AI Reports',
      'Advanced Analytics',
      'Automation',
      'Advanced Backup',
      'Advanced Integrations',
      'Advanced Document Processing',
      'Staff HR & Payroll Payslips'
    ]
  },
  ENTERPRISE: {
    title: 'Enterprise Plan',
    maxStudents: 50000,
    maxAdminUsers: 999,
    maxStaff: 9999,
    maxClasses: 120,
    pricePerYearInr: 0,
    features: [
      'Everything in Premium',
      'Multi-Campus Architecture',
      'Enterprise RBAC',
      'Custom Workflows',
      'Custom Integrations',
      'API Access',
      'Custom Reports',
      'Enterprise Backup',
      'Custom Branding',
      'Dedicated Deployment',
      '24/7 Enterprise Support'
    ]
  }
};

export function checkPlanAccess(
  feature: any,
  currentPlan: PlanType | CanonicalPlan
): { allowed: boolean; requiredPlan: PlanType | CanonicalPlan; label: string } {
  // Map old keys to new central engine
  const keyMap: Record<string, FeatureKey> = {
    STUDENTS: 'studentManagement',
    ATTENDANCE: 'attendanceBasic',
    FEES_BASIC: 'feeCollection',
    TIMETABLE: 'studentManagement',
    EXAMS_BASIC: 'examBasic',
    HALL_TICKET: 'hallTickets',
    ID_CARD_ADVANCED: 'advancedIdCards',
    MEETINGS: 'meetings',
    EVENTS_INVITATIONS: 'eventsInvitations',
    CERTIFICATES: 'advancedCertificates',
    LIBRARY: 'libraryBasic',
    TRANSPORT: 'transportFleet',
    INVENTORY: 'inventoryBasic',
    HR_PAYROLL: 'payroll',
    LAN_NETWORK: 'advancedBackup',
    AUDIT_LOGS: 'advancedReports',
    CUSTOM_BRANDING: 'customBranding',
    MULTI_CAMPUS: 'multiCampus'
  };

  const mappedKey = keyMap[feature] || (feature as FeatureKey);
  const res = checkFeatureAccess(mappedKey, currentPlan);
  return {
    allowed: res.allowed,
    requiredPlan: res.requiredPlan,
    label: res.label
  };
}

// -------------------------------------------------------------
// LICENSE STORAGE & ACTIVATION
// -------------------------------------------------------------
const STORAGE_KEY_LICENSE = 'teqverse_school_license_trial_v4';
const STORAGE_KEY_MACHINE_ID = 'teqverse_school_machine_id';

export function getOrCreateMachineId(): string {
  return '';
}

export function getDefaultLicense(): LicenseInfo {
  const now = new Date();
  const expiry = new Date(now.getTime() + 7 * 86400000);
  return {
    schoolName: 'Registered Institution',
    licenseHolder: 'TEQVERSE 7-Day Evaluation',
    plan: 'ENTERPRISE',
    studentLimit: 50000,
    adminLimit: 999,
    staffLimit: 9999,
    machineId: '',
    expiryDate: expiry.toISOString(),
    status: 'Trial',
    licenseId: 'TV-TRIAL-PENDING-SERVER',
    issuedDate: now.toISOString(),
    isEvaluation: true,
    daysRemaining: 7
  };
}

export function clearPreviewPlanOnStartup(): void {
  try { removeStorageItem(STORAGE_KEY_PREVIEW_PLAN); } catch { /* ignore */ }
}

export function loadLicense(): LicenseInfo {
  clearPreviewPlanOnStartup();
  try {
    const saved = getStorageItem(STORAGE_KEY_LICENSE);
    if (saved) {
      const parsed: LicenseInfo = JSON.parse(saved);
      if (parsed.serverVerifiedAt) {
        const expiry = parsed.expiryDate ? new Date(parsed.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        if (Number.isFinite(expiry) && expiry <= Date.now() && parsed.status !== 'Suspended') {
          parsed.status = 'Expired';
          parsed.daysRemaining = 0;
        } else if (Number.isFinite(expiry)) {
          parsed.daysRemaining = Math.max(0, Math.ceil((expiry - Date.now()) / 86400000));
        }
        parsed.machineId = '';
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to load cached license', e);
  }
  const trial = getDefaultLicense();
  saveLicense(trial);
  return trial;
}

export function saveLicense(lic: LicenseInfo): void {
  try { setStorageItem(STORAGE_KEY_LICENSE, JSON.stringify(lic)); }
  catch (e) { console.error('Failed to save license', e); }
}

export function countActiveStudents(students: Student[]): number {
  if (!students || !Array.isArray(students)) return 0;
  return students.filter(s => s && s.status === 'Active' && !s.isDeleted).length;
}

export async function activateLicenseKey(
  inputKey: string,
  _schoolName: string = 'Registered Institution'
): Promise<{ success: boolean; message: string; license?: LicenseInfo }> {
  const response = await apiClient.post<{ success: boolean; message: string; license: LicenseInfo }>(
    '/api/license/activate',
    { activationKey: inputKey.trim() }
  );
  if (response.status < 200 || response.status >= 300 || !response.data?.license) {
    return { success: false, message: response.error || response.data?.message || 'Activation failed. Check the key or contact TEQVERSE support.' };
  }
  const license = { ...response.data.license, machineId: '' } as LicenseInfo;
  saveLicense(license);
  return { success: true, message: response.data.message || 'License activated successfully for this institution.', license };
}

export function resetToTrial(): LicenseInfo {
  const trial = getDefaultLicense();
  saveLicense(trial);
  return trial;
}
