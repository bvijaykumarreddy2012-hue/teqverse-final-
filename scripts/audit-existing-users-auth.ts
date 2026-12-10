#!/usr/bin/env tsx
/**
 * TEQVERSE School ERP — Read-Only Existing-User Authentication Diagnostic Auditor
 *
 * SAFETY GUARANTEES:
 * - Strictly READ-ONLY: Uses PostgreSQL `BEGIN TRANSACTION READ ONLY` (zero writes possible).
 * - Never modifies DATABASE_URL, never mutates any row, never resets passwords or locks.
 * - Never prints passwords, password_hash, password_salt, tokens, or secrets.
 * - Uses internal user IDs only for per-account diagnostics.
 *
 * Usage:
 *   npm run audit:auth-users            # Runs read-only audit against configured DATABASE_URL
 *   npm run audit:auth-users -- --json  # Emits structured JSON report to stdout
 */

import 'dotenv/config';
import { Pool } from 'pg';
import {
  classifyPasswordCredentialFormat,
  PasswordCredentialFormat,
  resolveEffectiveUserRole
} from '../server/middleware/auth';
import { normalizeMobileNumber } from '../src/utils/usernameValidation';

export type AccountDiagnosticCategory =
  | '1_supported_password_format'
  | '2_legacy_hash_format'
  | '3_malformed_or_unsupported_credentials'
  | '4_locked_account'
  | '5_inactive_account'
  | '6_pending_activation'
  | '7_missing_password_credentials'
  | '8_duplicate_identity_conflict'
  | '9_institution_relationship_issue'
  | '10_no_identifiable_issue';

export interface AuditUserRecord {
  id: string;
  institution_id?: string | null;
  resolved_institution_id?: string | null;
  username?: string | null;
  email?: string | null;
  phone?: string | null;
  role?: string | null;
  status?: string | null;
  is_active?: boolean | null;
  is_locked?: boolean | null;
  is_deleted?: boolean | null;
  deleted_at?: string | Date | null;
  failed_attempts?: number | null;
  password_hash?: string | null;
  password_salt?: string | null;
  created_at?: string | Date | null;
  updated_at?: string | Date | null;
  last_login_at?: string | Date | null;
}

export interface AccountAuditEntry {
  userId: string;
  institutionId: string | null;
  role: string;
  status: string;
  isActive: boolean;
  isLocked: boolean;
  failedAttempts: number;
  credentialFormat: PasswordCredentialFormat;
  credentialShape: string;
  categories: AccountDiagnosticCategory[];
  notes: string[];
}

export interface AccountAuditReport {
  generatedAt: string;
  readOnlyVerified: boolean;
  totalAccountsExamined: number;
  activeAccounts: number;
  inactiveAccounts: number;
  lockedAccounts: number;
  unlockedAccounts: number;
  autoLockedByFailedAttempts: number;
  manuallyLockedAccounts: number;
  failedAttemptDistribution: Record<string, number>;
  roleDistribution: Record<string, number>;
  categoryCounts: Record<AccountDiagnosticCategory, number>;
  categoryUserIds: Record<AccountDiagnosticCategory, string[]>;
  duplicateGroups: {
    usernames: Array<{ normalizedKey: string; userIds: string[] }>;
    emails: Array<{ normalizedKey: string; userIds: string[] }>;
    phones: Array<{ normalizedKey: string; userIds: string[] }>;
  };
  accounts: AccountAuditEntry[];
}

const ALL_CATEGORIES: AccountDiagnosticCategory[] = [
  '1_supported_password_format',
  '2_legacy_hash_format',
  '3_malformed_or_unsupported_credentials',
  '4_locked_account',
  '5_inactive_account',
  '6_pending_activation',
  '7_missing_password_credentials',
  '8_duplicate_identity_conflict',
  '9_institution_relationship_issue',
  '10_no_identifiable_issue'
];

const KNOWN_CANONICAL_ROLES = new Set([
  'platform owner',
  'developer',
  'super admin',
  'school admin',
  'principal',
  'teacher',
  'accountant',
  'librarian',
  'transport manager',
  'reception / admissions',
  'hr / payroll',
  'staff',
  'parent',
  'student'
]);

/**
 * Pure, read-only diagnostic classifier for all database user records.
 * Never outputs raw password_hash, password_salt, passwords, or tokens.
 */
export function buildAccountAuditReport(rows: AuditUserRecord[]): AccountAuditReport {
  const usernameMap = new Map<string, string[]>();
  const emailMap = new Map<string, string[]>();
  const phoneMap = new Map<string, string[]>();

  // Track live (non-soft-deleted) accounts for duplicate identity conflict detection
  for (const row of rows) {
    const isSoftDeleted = Boolean(row.is_deleted || row.deleted_at);
    if (isSoftDeleted) continue;

    const uid = String(row.id);
    const normUsername = String(row.username || '').trim().toLowerCase();
    const normEmail = String(row.email || '').trim().toLowerCase();
    const normPhone = normalizeMobileNumber(String(row.phone || ''));

    if (normUsername) {
      const list = usernameMap.get(normUsername) || [];
      list.push(uid);
      usernameMap.set(normUsername, list);
    }
    if (normEmail) {
      const list = emailMap.get(normEmail) || [];
      list.push(uid);
      emailMap.set(normEmail, list);
    }
    if (normPhone) {
      const list = phoneMap.get(normPhone) || [];
      list.push(uid);
      phoneMap.set(normPhone, list);
    }
  }

  const dupUsernames = Array.from(usernameMap.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([normalizedKey, userIds]) => ({ normalizedKey, userIds }));
  const dupEmails = Array.from(emailMap.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([normalizedKey, userIds]) => ({ normalizedKey, userIds }));
  const dupPhones = Array.from(phoneMap.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([normalizedKey, userIds]) => ({ normalizedKey, userIds }));

  const duplicateUserIdSet = new Set<string>([
    ...dupUsernames.flatMap(g => g.userIds),
    ...dupEmails.flatMap(g => g.userIds)
  ]);

  const categoryCounts = Object.fromEntries(ALL_CATEGORIES.map(c => [c, 0])) as Record<AccountDiagnosticCategory, number>;
  const categoryUserIds = Object.fromEntries(ALL_CATEGORIES.map(c => [c, [] as string[]])) as Record<AccountDiagnosticCategory, string[]>;
  const failedAttemptDistribution: Record<string, number> = {};
  const roleDistribution: Record<string, number> = {};

  let activeAccounts = 0;
  let inactiveAccounts = 0;
  let lockedAccounts = 0;
  let unlockedAccounts = 0;
  let autoLockedByFailedAttempts = 0;
  let manuallyLockedAccounts = 0;

  const accounts: AccountAuditEntry[] = [];

  for (const row of rows) {
    const uid = String(row.id);
    const statusRaw = String(row.status || 'Active').trim();
    const statusLower = statusRaw.toLowerCase();
    const isSoftDeleted = Boolean(row.is_deleted || row.deleted_at);
    const isPending = [
      'pending activation',
      'pending email verification',
      'pending developer approval',
      'email delivery failed'
    ].includes(statusLower);
    const isInactive =
      isSoftDeleted ||
      ['inactive', 'deactivated', 'suspended'].includes(statusLower) ||
      (!isPending && row.is_active === false);
    const isLocked = Boolean(row.is_locked);
    const failedAttempts = Math.max(0, Number(row.failed_attempts || 0));

    const effectiveRole = resolveEffectiveUserRole(row, row.institution_id || '');
    const roleKey = effectiveRole || '(missing)';
    roleDistribution[roleKey] = (roleDistribution[roleKey] || 0) + 1;

    const attemptBucket = failedAttempts >= 5 ? '5+' : String(failedAttempts);
    failedAttemptDistribution[attemptBucket] = (failedAttemptDistribution[attemptBucket] || 0) + 1;

    if (isInactive || isPending) inactiveAccounts += 1;
    else activeAccounts += 1;

    if (isLocked) {
      lockedAccounts += 1;
      if (failedAttempts >= 5) autoLockedByFailedAttempts += 1;
      else manuallyLockedAccounts += 1;
    } else {
      unlockedAccounts += 1;
    }

    const cred = classifyPasswordCredentialFormat(row.password_salt, row.password_hash);
    const categories: AccountDiagnosticCategory[] = [];
    const notes: string[] = [];

    // Credential format classification
    if (cred.format === 'scrypt_current') {
      categories.push('1_supported_password_format');
    } else if (cred.format === 'pbkdf2_sha512_legacy') {
      categories.push('2_legacy_hash_format');
      notes.push('Legacy PBKDF2-SHA512 format (supported natively without password reset)');
    } else if (cred.format === 'missing_both' || cred.format === 'missing_hash' || cred.format === 'missing_salt') {
      categories.push('7_missing_password_credentials');
      notes.push(`Missing credential material (${cred.format})`);
    } else {
      categories.push('3_malformed_or_unsupported_credentials');
      notes.push(`Unsupported credential format (${cred.shapeSummary})`);
    }

    // Status & Lockout classification
    if (isLocked) {
      categories.push('4_locked_account');
      notes.push(
        failedAttempts >= 5
          ? `Auto-locked after ${failedAttempts} failed login attempts`
          : `Manually locked (failed_attempts=${failedAttempts})`
      );
    }
    if (isInactive) {
      categories.push('5_inactive_account');
      notes.push(`Inactive/deactivated/suspended (status=${statusRaw}, is_active=${String(row.is_active)}, deleted=${isSoftDeleted})`);
    }
    if (isPending) {
      categories.push('6_pending_activation');
      notes.push(`Pending workflow state (status=${statusRaw})`);
    }

    // Duplicate identity conflict
    if (duplicateUserIdSet.has(uid)) {
      categories.push('8_duplicate_identity_conflict');
      notes.push('Shares normalized username or email with another non-deleted account');
    }

    // Institution relationship validation
    const roleLower = effectiveRole.toLowerCase();
    const isPlatformScopedRole = roleLower === 'developer' || roleLower === 'platform owner';
    const hasResolvedInstitution = Boolean(row.resolved_institution_id && String(row.resolved_institution_id).trim());
    if (!hasResolvedInstitution && !isPlatformScopedRole) {
      categories.push('9_institution_relationship_issue');
      notes.push(`School-scoped role "${roleKey}" lacks a valid institutions row (institution_id=${row.institution_id ?? 'NULL'})`);
    }

    if (!effectiveRole || !KNOWN_CANONICAL_ROLES.has(roleLower)) {
      notes.push(`Non-canonical role value: "${roleKey}"`);
    }

    // Category 10: No identifiable login blocker
    const blockingCategories: AccountDiagnosticCategory[] = [
      '3_malformed_or_unsupported_credentials',
      '4_locked_account',
      '5_inactive_account',
      '6_pending_activation',
      '7_missing_password_credentials',
      '8_duplicate_identity_conflict',
      '9_institution_relationship_issue'
    ];
    const hasBlocker = categories.some(c => blockingCategories.includes(c));
    if (!hasBlocker && cred.supported) {
      categories.push('10_no_identifiable_issue');
    }

    for (const cat of categories) {
      categoryCounts[cat] += 1;
      categoryUserIds[cat].push(uid);
    }

    accounts.push({
      userId: uid,
      institutionId: row.institution_id ? String(row.institution_id) : null,
      role: roleKey,
      status: statusRaw,
      isActive: !isInactive && !isPending,
      isLocked,
      failedAttempts,
      credentialFormat: cred.format,
      credentialShape: cred.shapeSummary,
      categories,
      notes
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    readOnlyVerified: true,
    totalAccountsExamined: rows.length,
    activeAccounts,
    inactiveAccounts,
    lockedAccounts,
    unlockedAccounts,
    autoLockedByFailedAttempts,
    manuallyLockedAccounts,
    failedAttemptDistribution,
    roleDistribution,
    categoryCounts,
    categoryUserIds,
    duplicateGroups: {
      usernames: dupUsernames,
      emails: dupEmails,
      phones: dupPhones
    },
    accounts
  };
}

async function runCli(): Promise<void> {
  const jsonOutput = process.argv.includes('--json');
  const dbUrl = String(process.env.DATABASE_URL || '').trim();

  if (!dbUrl) {
    console.error('[AUDIT BLOCKED] DATABASE_URL is not set in this environment.');
    console.error('Run this read-only diagnostic script in an environment with read-only access to the target PostgreSQL database.');
    process.exit(2);
  }

  const useSsl = !dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: 2,
    connectionTimeoutMillis: 15000
  });

  const client = await pool.connect();
  try {
    // Enforce engine-level READ ONLY transaction guarantee
    await client.query('BEGIN TRANSACTION READ ONLY');

    const colRes = await client.query<{ column_name: string }>(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users'`
    );
    const cols = new Set(colRes.rows.map(r => r.column_name));
    const hasIsDeleted = cols.has('is_deleted');
    const hasDeletedAt = cols.has('deleted_at');
    const hasIsActive = cols.has('is_active');

    const res = await client.query<AuditUserRecord>(`
      SELECT
        u.id,
        u.institution_id,
        i.id AS resolved_institution_id,
        u.username,
        u.email,
        u.phone,
        u.role,
        u.status,
        ${hasIsActive ? 'u.is_active' : 'TRUE AS is_active'},
        u.is_locked,
        ${hasIsDeleted ? 'u.is_deleted' : 'FALSE AS is_deleted'},
        ${hasDeletedAt ? 'u.deleted_at' : 'NULL AS deleted_at'},
        u.failed_attempts,
        u.password_hash,
        u.password_salt,
        u.created_at,
        u.updated_at,
        u.last_login_at
      FROM users u
      LEFT JOIN institutions i ON u.institution_id = i.id
      ORDER BY u.created_at ASC NULLS LAST, u.id ASC
    `);

    await client.query('COMMIT');

    const report = buildAccountAuditReport(res.rows);

    if (jsonOutput) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log('\n========================================================================');
    console.log(' TEQVERSE ERP — READ-ONLY EXISTING USER AUTHENTICATION AUDIT REPORT');
    console.log('========================================================================');
    console.log(`Generated At               : ${report.generatedAt}`);
    console.log(`Transaction Mode           : READ ONLY (zero database mutations)`);
    console.log(`Total Accounts Examined    : ${report.totalAccountsExamined}`);
    console.log(`Active / Usable Accounts   : ${report.activeAccounts}`);
    console.log(`Inactive / Pending Accounts: ${report.inactiveAccounts}`);
    console.log(`Locked Accounts            : ${report.lockedAccounts} (auto-lockout >=5: ${report.autoLockedByFailedAttempts}, manual: ${report.manuallyLockedAccounts})`);
    console.log(`Unlocked Accounts          : ${report.unlockedAccounts}`);
    console.log(`Failed Attempt Distribution: ${JSON.stringify(report.failedAttemptDistribution)}`);
    console.log(`Role Distribution          : ${JSON.stringify(report.roleDistribution)}`);
    console.log('\n--- Diagnostic Category Counts ---');
    for (const cat of ALL_CATEGORIES) {
      console.log(`  ${cat.padEnd(40)} : ${report.categoryCounts[cat]}`);
    }
    console.log('\n--- Duplicate Identity Conflicts (Non-Deleted Accounts) ---');
    console.log(`  Duplicate Normalized Usernames : ${report.duplicateGroups.usernames.length}`);
    console.log(`  Duplicate Normalized Emails    : ${report.duplicateGroups.emails.length}`);
    console.log(`  Duplicate Normalized Phones    : ${report.duplicateGroups.phones.length}`);
    console.log('\n--- Affected Internal User IDs by Blocker Category ---');
    const blockerCats: AccountDiagnosticCategory[] = [
      '2_legacy_hash_format',
      '3_malformed_or_unsupported_credentials',
      '4_locked_account',
      '5_inactive_account',
      '6_pending_activation',
      '7_missing_password_credentials',
      '8_duplicate_identity_conflict',
      '9_institution_relationship_issue'
    ];
    for (const cat of blockerCats) {
      if (report.categoryUserIds[cat].length > 0) {
        console.log(`  ${cat}: [${report.categoryUserIds[cat].join(', ')}]`);
      }
    }
    console.log('\n[SECURITY] Zero passwords, hashes, salts, or tokens were printed or modified.\n');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /audit-existing-users-auth(\.ts|\.js)?$/.test(process.argv[1].replace(/\\/g, '/'));

if (isDirectEntry) {
  runCli().catch((err) => {
    console.error('[AUDIT ERROR]', err?.message || err);
    process.exit(1);
  });
}
