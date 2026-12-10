import crypto from 'crypto';
import { db } from '../db/connection';
import { hashPassword } from '../middleware/auth';
import { validateUsername, normalizeMobileNumber } from '../../src/utils/usernameValidation';

export type IdentityEntityType = 'STUDENT' | 'STAFF' | 'GUARDIAN' | 'DEVELOPER';
export type AadhaarVerificationStatus =
  | 'RECORDED_UNVERIFIED'
  | 'NOT_VERIFIED'
  | 'EXCEPTION_ALT_ID'
  | 'NOT_REQUIRED'
  | 'OFFLINE_VERIFIED';
export type ActivationChannel = 'EMAIL' | 'MOBILE_OTP' | 'ADMIN_GUARDIAN_HANDOVER';

// Ephemeral per-process fallback key when AADHAAR_HMAC_SECRET is not set in dev/test.
// Production should configure dedicated server-side AADHAAR_HMAC_SECRET and AADHAAR_ENCRYPTION_KEY env vars.
const EPHEMERAL_HMAC_FALLBACK = crypto.randomBytes(32).toString('hex');

const KNOWN_PLACEHOLDER_AADHAAR_NUMBERS = new Set([
  '000000000000',
  '111111111111',
  '222222222222',
  '333333333333',
  '444444444444',
  '555555555555',
  '666666666666',
  '777777777777',
  '888888888888',
  '999999999999',
  '123456789012',
  '012345678901',
  '987654321098',
  '109876543210',
  '123412341234',
  '111122223333',
  '000011112222'
]);

function getAadhaarHmacSecret(): string {
  const configured = String(process.env.AADHAAR_HMAC_SECRET || '').trim();
  if (configured.length >= 16) return configured;
  return EPHEMERAL_HMAC_FALLBACK;
}

function getAadhaarEncryptionKey(): Buffer {
  const configured = String(process.env.AADHAAR_ENCRYPTION_KEY || '').trim();
  if (configured.length >= 32) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  // Derive a distinct 32-byte encryption key from the HMAC secret when no dedicated key is set
  return crypto
    .createHmac('sha256', getAadhaarHmacSecret())
    .update('teqverse:aadhaar:aes-256-gcm:key:v1', 'utf8')
    .digest();
}

export function isPlaceholderAadhaar(digits: string): boolean {
  if (!digits || digits.length !== 12) return false;
  if (KNOWN_PLACEHOLDER_AADHAAR_NUMBERS.has(digits)) return true;
  // All 12 digits identical
  if (/^(\d)\1{11}$/.test(digits)) return true;
  // Strictly ascending or descending mod-10 sequence
  let asc = true;
  let desc = true;
  for (let i = 1; i < digits.length; i++) {
    const prev = Number(digits[i - 1]);
    const curr = Number(digits[i]);
    if ((prev + 1) % 10 !== curr) asc = false;
    if ((prev + 9) % 10 !== curr) desc = false;
  }
  return asc || desc;
}

export function normalizeAadhaarNumber(raw?: string | null): {
  valid: boolean;
  digits: string;
  last4: string | null;
  masked: string | null;
  placeholderRejected?: boolean;
  error?: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, digits: '', last4: null, masked: null };
  }
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!/^\d{12}$/.test(digits)) {
    return {
      valid: false,
      digits,
      last4: null,
      masked: null,
      error: 'Aadhaar number must be exactly 12 digits.'
    };
  }
  if (isPlaceholderAadhaar(digits)) {
    return {
      valid: false,
      digits,
      last4: null,
      masked: null,
      placeholderRejected: true,
      error: 'Placeholder or sequential test Aadhaar numbers (e.g., 000000000000, 111111111111, 123456789012) are not accepted.'
    };
  }
  const last4 = digits.slice(-4);
  return {
    valid: true,
    digits,
    last4,
    masked: `XXXX-XXXX-${last4}`
  };
}

/**
 * Encrypts a validated 12-digit Aadhaar number using authenticated AES-256-GCM for
 * strictly protected retention inside global_identity_registry (never returned in APIs or logs).
 */
export function encryptAadhaarValue(digits: string): string {
  const key = getAadhaarEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(digits, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Computes a domain-separated keyed HMAC-SHA256 fingerprint + AES-256-GCM ciphertext for
 * Aadhaar duplicate prevention across all schools.
 * Throws if a non-empty Aadhaar input is malformed or a fake/placeholder sequence.
 */
export function computeAadhaarHmac(rawAadhaar?: string | null): {
  hmac: string | null;
  last4: string | null;
  masked: string | null;
  encrypted: string | null;
  valid: boolean;
} {
  const trimmed = String(rawAadhaar || '').trim();
  if (!trimmed) {
    return { hmac: null, last4: null, masked: null, encrypted: null, valid: false };
  }
  const norm = normalizeAadhaarNumber(trimmed);
  if (!norm.valid) {
    const err: any = new Error(norm.error || 'Invalid Aadhaar number format (must be 12 digits).');
    err.code = norm.placeholderRejected ? 'INVALID_AADHAAR_PLACEHOLDER' : 'INVALID_AADHAAR_FORMAT';
    throw err;
  }
  const hmac = crypto
    .createHmac('sha256', getAadhaarHmacSecret())
    .update(`teqverse:aadhaar:v1:${norm.digits}`, 'utf8')
    .digest('hex');
  return {
    hmac,
    last4: norm.last4,
    masked: norm.masked,
    encrypted: encryptAadhaarValue(norm.digits),
    valid: true
  };
}

export function formatMaskedAadhaar(last4?: string | null): string | null {
  const clean = String(last4 || '').replace(/[^0-9]/g, '');
  return clean.length === 4 ? `XXXX-XXXX-${clean}` : null;
}

/**
 * Sanitizes Aadhaar status.
 * IMPORTANT: Entering an Aadhaar number NEVER constitutes UIDAI / government verification.
 * Default when an Aadhaar number is recorded is 'RECORDED_UNVERIFIED'.
 */
export function sanitizeAadhaarVerificationStatus(
  raw?: string | null,
  hasAadhaarRecorded = false
): AadhaarVerificationStatus {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'RECORDED_UNVERIFIED') return 'RECORDED_UNVERIFIED';
  if (upper === 'EXCEPTION_ALT_ID' || upper === 'NOT_REQUIRED' || upper === 'EXEMPT') {
    return upper === 'EXCEPTION_ALT_ID' ? 'EXCEPTION_ALT_ID' : 'NOT_REQUIRED';
  }
  // Only allow explicit OFFLINE_VERIFIED when passed intentionally by document review; never upgrade generic 'VERIFIED'
  if (upper === 'OFFLINE_VERIFIED') return 'OFFLINE_VERIFIED';
  if (upper === 'NOT_VERIFIED') return hasAadhaarRecorded ? 'RECORDED_UNVERIFIED' : 'NOT_VERIFIED';
  return hasAadhaarRecorded ? 'RECORDED_UNVERIFIED' : 'NOT_VERIFIED';
}

export function resolveActivationChannel(params: {
  email?: string | null;
  phone?: string | null;
  role: string;
}): ActivationChannel {
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return 'EMAIL';
  }
  const cleanPhone = normalizeMobileNumber(params.phone || '');
  if (cleanPhone && cleanPhone.length === 10) {
    return 'MOBILE_OTP';
  }
  return 'ADMIN_GUARDIAN_HANDOVER';
}

function resolveInstitutionCodeLocal(institutionId: string): string {
  const state = db.getLocalState();
  const inst = (state.institutions || []).find((i: any) => String(i.id) === String(institutionId));
  const rawCode = String(inst?.code || institutionId || 'SCH')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  return rawCode || 'SCH';
}

/**
 * Generates an institution-aware, strictly monotonic public ID that never reuses deleted IDs.
 * Examples: SCH001-STU-000001, SCH001-STF-000001, SCH001-PAR-000001, TVS-DEV-000001.
 */
export async function allocateSchoolPublicId(
  institutionId: string,
  entityType: IdentityEntityType,
  pgClient?: any
): Promise<string> {
  if (db.engine === 'PostgreSQL') {
    const executor = pgClient || db;
    const rows = pgClient
      ? (await pgClient.query('SELECT teqverse_next_public_id($1::VARCHAR(64), $2::VARCHAR(24)) AS public_id', [institutionId, entityType])).rows
      : await executor.query('SELECT teqverse_next_public_id($1::VARCHAR(64), $2::VARCHAR(24)) AS public_id', [institutionId, entityType]);
    if (rows[0]?.public_id) {
      return String(rows[0].public_id);
    }
  }

  const state = db.getLocalState();
  if (!state.identity_counters || typeof state.identity_counters !== 'object' || Array.isArray(state.identity_counters)) {
    state.identity_counters = {};
  }
  const counterKey = `${institutionId}:${entityType}`;
  const current = Number(state.identity_counters[counterKey] || 0);
  const nextVal = current + 1;
  state.identity_counters[counterKey] = nextVal;
  db.saveLocalState();

  if (entityType === 'DEVELOPER') {
    return `TVS-DEV-${String(nextVal).padStart(6, '0')}`;
  }
  const code = resolveInstitutionCodeLocal(institutionId);
  const prefix =
    entityType === 'STUDENT' ? 'STU'
      : entityType === 'STAFF' ? 'STF'
        : entityType === 'GUARDIAN' ? 'PAR'
          : 'USR';
  return `${code}-${prefix}-${String(nextVal).padStart(6, '0')}`;
}

/**
 * Generates a guaranteed globally unique username across all schools.
 * Loops with cryptographic suffixes until confirmed unused in PostgreSQL / local state.
 */
export async function generateGuaranteedUniqueUsername(
  institutionId: string,
  role: string,
  baseName?: string,
  pgClient?: any
): Promise<string> {
  const rolePrefix = String(role || 'usr').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 3) || 'usr';
  const namePart = String(baseName || institutionId || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'user';
  const instTag = resolveInstitutionCodeLocal(institutionId).toLowerCase().slice(0, 4);

  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = attempt < 8
      ? String(crypto.randomInt(1000, 9999))
      : crypto.randomBytes(3).toString('hex');
    const rawCandidate = attempt < 4
      ? `${rolePrefix}.${namePart}.${suffix}`
      : `${rolePrefix}.${instTag}.${namePart.slice(0, 5)}.${suffix}`;
    const check = validateUsername(rawCandidate);
    const candidate = check.valid ? check.normalized : `usr.${crypto.randomBytes(4).toString('hex')}`;

    let taken = false;
    if (db.engine === 'PostgreSQL') {
      const rows = pgClient
        ? (await pgClient.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1', [candidate])).rows
        : await db.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1', [candidate]);
      taken = rows.length > 0;
    } else {
      const state = db.getLocalState();
      taken = (state.users || []).some((u: any) => String(u.username || '').trim().toLowerCase() === candidate.toLowerCase());
    }
    if (!taken) return candidate;
  }

  return `usr.${crypto.randomBytes(6).toString('hex')}`;
}

export interface DuplicateIdentityMatch {
  scope: 'SAME_INSTITUTION' | 'CROSS_INSTITUTION';
  entityType: 'student' | 'staff' | 'guardian';
  matchReason: 'AADHAAR_HMAC' | 'CROSS_ROLE_AADHAAR_CONFLICT' | 'ALT_IDENTITY' | 'NAME_AND_DOB' | 'EMP_ID' | 'ADMISSION_NO';
  entityId?: string;
  publicId?: string | null;
  displayName?: string;
  secondaryLabel?: string;
  maskedAadhaar?: string | null;
  status?: string;
  warning: string;
}

export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  sameInstitutionMatches: DuplicateIdentityMatch[];
  crossInstitutionMatchCount: number;
  matches: DuplicateIdentityMatch[];
  reviewId?: string;
}

/**
 * Registers a validated Aadhaar identity into the central global_identity_registry
 * (AES-256-GCM encrypted + keyed HMAC-SHA256 fingerprint + last 4 digits only).
 * Used exclusively for cross-school / cross-role duplicate prevention — NOT UIDAI verification.
 */
export async function registerGlobalIdentityEntry(params: {
  entityType: 'STUDENT' | 'STAFF' | 'GUARDIAN';
  institutionId: string;
  entityId: string;
  aadhaarNo?: string | null;
  retentionDays?: number;
  pgClient?: any;
}): Promise<{ registered: boolean; maskedAadhaar?: string | null }> {
  const info = computeAadhaarHmac(params.aadhaarNo);
  if (!info.valid || !info.hmac || !info.last4) {
    return { registered: false };
  }
  const entryId = `gid-${crypto.randomUUID()}`;
  const retentionUntil = params.retentionDays && params.retentionDays > 0
    ? new Date(Date.now() + params.retentionDays * 24 * 60 * 60 * 1000).toISOString()
    : null;

  if (db.engine === 'PostgreSQL') {
    const exec = params.pgClient
      ? (sql: string, args: any[]) => params.pgClient.query(sql, args)
      : (sql: string, args: any[]) => db.query(sql, args);
    try {
      await exec(
        `INSERT INTO global_identity_registry
           (id, aadhaar_hmac, aadhaar_last4, aadhaar_encrypted, entity_type, institution_id, entity_id, retention_until, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, NOW(), NOW())
         ON CONFLICT (entity_type, institution_id, entity_id)
         DO UPDATE SET
           aadhaar_hmac = EXCLUDED.aadhaar_hmac,
           aadhaar_last4 = EXCLUDED.aadhaar_last4,
           aadhaar_encrypted = EXCLUDED.aadhaar_encrypted,
           is_active = TRUE,
           updated_at = NOW()`,
        [
          entryId,
          info.hmac,
          info.last4,
          info.encrypted,
          params.entityType,
          params.institutionId,
          params.entityId,
          retentionUntil
        ]
      );
    } catch {
      // Non-fatal if additive global_identity_registry table has not been migrated yet
    }
    return { registered: true, maskedAadhaar: info.masked };
  }

  const state = db.getLocalState();
  if (!Array.isArray(state.global_identity_registry)) state.global_identity_registry = [];
  const existingIdx = state.global_identity_registry.findIndex(
    (entry: any) =>
      String(entry.entity_type) === params.entityType &&
      String(entry.institution_id) === String(params.institutionId) &&
      String(entry.entity_id) === String(params.entityId)
  );
  const record = {
    id: existingIdx !== -1 ? state.global_identity_registry[existingIdx].id : entryId,
    aadhaar_hmac: info.hmac,
    aadhaar_last4: info.last4,
    aadhaar_encrypted: info.encrypted,
    entity_type: params.entityType,
    institution_id: params.institutionId,
    entity_id: params.entityId,
    retention_until: retentionUntil,
    is_active: true,
    created_at: existingIdx !== -1 ? state.global_identity_registry[existingIdx].created_at : new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  if (existingIdx !== -1) state.global_identity_registry[existingIdx] = record;
  else state.global_identity_registry.push(record);
  db.saveLocalState();
  return { registered: true, maskedAadhaar: info.masked };
}

/**
 * Looks up an existing GUARDIAN identity globally across all schools by Aadhaar HMAC
 * so a parent with children in multiple schools reuses ONE single parent account.
 * Also reports if the Aadhaar belongs to a non-guardian (e.g., STUDENT or STAFF) so cross-role misuse is rejected.
 */
export async function findGlobalIdentityByAadhaar(rawAadhaar?: string | null): Promise<{
  hmac: string | null;
  last4: string | null;
  masked: string | null;
  entries: Array<{ entityType: 'STUDENT' | 'STAFF' | 'GUARDIAN'; institutionId: string; entityId: string }>;
}> {
  const info = computeAadhaarHmac(rawAadhaar);
  if (!info.valid || !info.hmac) {
    return { hmac: null, last4: null, masked: null, entries: [] };
  }
  const entries: Array<{ entityType: 'STUDENT' | 'STAFF' | 'GUARDIAN'; institutionId: string; entityId: string }> = [];

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        `SELECT entity_type, institution_id, entity_id
           FROM global_identity_registry
          WHERE aadhaar_hmac = $1 AND is_active = TRUE`,
        [info.hmac]
      );
      for (const row of rows) {
        entries.push({
          entityType: String(row.entity_type).toUpperCase() as any,
          institutionId: String(row.institution_id),
          entityId: String(row.entity_id)
        });
      }
    } catch {
      // Fallback if table not migrated yet
    }
    return { hmac: info.hmac, last4: info.last4, masked: info.masked, entries };
  }

  const state = db.getLocalState();
  for (const row of state.global_identity_registry || []) {
    if (row.is_active !== false && String(row.aadhaar_hmac) === info.hmac) {
      entries.push({
        entityType: String(row.entity_type).toUpperCase() as any,
        institutionId: String(row.institution_id),
        entityId: String(row.entity_id)
      });
    }
  }
  return { hmac: info.hmac, last4: info.last4, masked: info.masked, entries };
}

/**
 * Records a privacy-safe audit log entry whenever identity/Aadhaar duplicate checking is executed.
 * Never logs raw Aadhaar numbers, passwords, hashes, or tokens.
 */
export async function recordIdentityAccessAudit(params: {
  institutionId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  outcome: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
}): Promise<void> {
  const entry = {
    id: `iaud-${crypto.randomUUID()}`,
    institution_id: params.institutionId,
    actor_id: params.actorId,
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId || null,
    outcome: params.outcome,
    metadata: params.metadata || {},
    ip_address: params.ipAddress || '',
    created_at: new Date().toISOString()
  };

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO identity_access_audit_logs
           (id, institution_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, outcome, metadata, ip_address, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, NOW())`,
        [
          entry.id,
          entry.institution_id,
          entry.actor_id,
          entry.actor_name,
          entry.actor_role,
          entry.action,
          entry.entity_type,
          entry.entity_id,
          entry.outcome,
          JSON.stringify(entry.metadata),
          entry.ip_address
        ]
      );
    } catch {
      // Do not break admission if audit table migration hasn't been applied yet
    }
  }

  const state = db.getLocalState();
  if (!Array.isArray(state.identity_access_audit_logs)) state.identity_access_audit_logs = [];
  state.identity_access_audit_logs.unshift(entry);
  if (state.identity_access_audit_logs.length > 1000) {
    state.identity_access_audit_logs = state.identity_access_audit_logs.slice(0, 1000);
  }
  db.saveLocalState();
}

/**
 * Lawful, privacy-preserving duplicate detection for students and staff.
 * - Matches keyed HMAC-SHA256 Aadhaar fingerprint across same-institution and (with minimum disclosure) cross-institution scopes.
 * - Cross-institution matches NEVER leak private PII or school names to unauthorized schools.
 * - Parent and child are never cross-matched as duplicates.
 * - Supports alternative identity matching within the same school when Aadhaar is not collected.
 */
export async function detectIdentityDuplicates(params: {
  institutionId: string;
  entityType: 'student' | 'staff';
  excludeEntityId?: string;
  aadhaarNo?: string | null;
  altIdentityType?: string | null;
  altIdentityRef?: string | null;
  fullName?: string | null;
  dob?: string | null;
  actor?: { id: string; fullName: string; role: string };
  ipAddress?: string;
  createReviewOnMatch?: boolean;
}): Promise<DuplicateCheckResult> {
  const matches: DuplicateIdentityMatch[] = [];
  const aadhaarInfo = computeAadhaarHmac(params.aadhaarNo);
  const altType = String(params.altIdentityType || '').trim().toUpperCase();
  const altRef = String(params.altIdentityRef || '').trim().toUpperCase();
  const normName = String(params.fullName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normDob = String(params.dob || '').trim().slice(0, 10);
  const excludeId = String(params.excludeEntityId || '').trim();

  if (db.engine === 'PostgreSQL') {
    if (aadhaarInfo.hmac) {
      // 1. Check central global_identity_registry across ALL schools & ALL entity types (STUDENT/STAFF/GUARDIAN)
      const seenRegistryKeys = new Set<string>();
      try {
        const regRows = await db.query(
          `SELECT entity_type, institution_id, entity_id, aadhaar_last4
             FROM global_identity_registry
            WHERE aadhaar_hmac = $1 AND is_active = TRUE`,
          [aadhaarInfo.hmac]
        );
        const requestedRegType = params.entityType === 'student' ? 'STUDENT' : 'STAFF';
        for (const row of regRows) {
          const rowEntityId = String(row.entity_id);
          const rowInstId = String(row.institution_id);
          const rowEntityType = String(row.entity_type).toUpperCase();
          if (excludeId && rowEntityId === excludeId && rowEntityType === requestedRegType) continue;
          const sameInst = rowInstId === String(params.institutionId);
          const isCrossRole = rowEntityType !== requestedRegType;
          seenRegistryKeys.add(`${rowEntityType}:${rowInstId}:${rowEntityId}`);
          if (sameInst) {
            matches.push({
              scope: 'SAME_INSTITUTION',
              entityType: rowEntityType.toLowerCase() as 'student' | 'staff' | 'guardian',
              matchReason: isCrossRole ? 'CROSS_ROLE_AADHAAR_CONFLICT' : 'AADHAAR_HMAC',
              entityId: rowEntityId,
              maskedAadhaar: formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4),
              warning: isCrossRole
                ? `This Aadhaar number (${formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4)}) is already registered to a ${rowEntityType.toLowerCase()} identity. One person's Aadhaar cannot be reused for another person.`
                : `Duplicate ${params.entityType} identity detected with matching masked Aadhaar (${formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4)}).`
            });
          } else {
            // Minimum disclosure across institutions: NEVER expose another school's PII or school name
            matches.push({
              scope: 'CROSS_INSTITUTION',
              entityType: isCrossRole ? (rowEntityType.toLowerCase() as any) : params.entityType,
              matchReason: isCrossRole ? 'CROSS_ROLE_AADHAAR_CONFLICT' : 'AADHAAR_HMAC',
              maskedAadhaar: formatMaskedAadhaar(aadhaarInfo.last4),
              warning: `This Aadhaar number (${formatMaskedAadhaar(aadhaarInfo.last4)}) is already registered in TEQVERSE. Cross-school details are protected; authorized review is required.`
            });
          }
        }
      } catch {
        // Fallback cleanly if global_identity_registry is not migrated yet
      }

      const table = params.entityType === 'student' ? 'students' : 'staff';
      const nameExpr = params.entityType === 'student' ? "TRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, ''))" : 'name';
      const secondaryExpr = params.entityType === 'student' ? "COALESCE(class_grade, '') || '-' || COALESCE(section, '')" : "COALESCE(designation, '')";
      const deletedClause = params.entityType === 'student' ? 'AND COALESCE(is_deleted, FALSE) = FALSE' : '';
      const regType = params.entityType === 'student' ? 'STUDENT' : 'STAFF';

      try {
        const rows = await db.query(
          `SELECT id, institution_id, public_id, ${nameExpr} AS display_name, ${secondaryExpr} AS secondary_label, aadhaar_last4, status
             FROM ${table}
            WHERE aadhaar_hmac = $1 ${deletedClause}`,
          [aadhaarInfo.hmac]
        );
        for (const row of rows) {
          if (excludeId && String(row.id) === excludeId) continue;
          const regKey = `${regType}:${String(row.institution_id)}:${String(row.id)}`;
          if (seenRegistryKeys.has(regKey)) continue;
          const sameInst = String(row.institution_id) === String(params.institutionId);
          if (sameInst) {
            matches.push({
              scope: 'SAME_INSTITUTION',
              entityType: params.entityType,
              matchReason: 'AADHAAR_HMAC',
              entityId: String(row.id),
              publicId: row.public_id || null,
              displayName: String(row.display_name || ''),
              secondaryLabel: String(row.secondary_label || ''),
              maskedAadhaar: formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4),
              status: String(row.status || 'Active'),
              warning: `Potential duplicate ${params.entityType} detected with matching masked Aadhaar (${formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4)}).`
            });
          } else {
            // Minimum disclosure across institutions: never expose another school's PII
            matches.push({
              scope: 'CROSS_INSTITUTION',
              entityType: params.entityType,
              matchReason: 'AADHAAR_HMAC',
              maskedAadhaar: formatMaskedAadhaar(aadhaarInfo.last4),
              warning: `Potential duplicate ${params.entityType} identity exists in another TEQVERSE institution. Cross-school records are protected; authorized review is required.`
            });
          }
        }
      } catch {
        // Fallback safely if aadhaar_hmac column is not yet migrated in an older DB
      }
    }

    if (altType && altRef) {
      const table = params.entityType === 'student' ? 'students' : 'staff';
      const nameExpr = params.entityType === 'student' ? "TRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, ''))" : 'name';
      const deletedClause = params.entityType === 'student' ? 'AND COALESCE(is_deleted, FALSE) = FALSE' : '';
      try {
        const altRows = await db.query(
          `SELECT id, public_id, ${nameExpr} AS display_name, status
             FROM ${table}
            WHERE institution_id = $1
              AND UPPER(COALESCE(alt_identity_type, '')) = $2
              AND UPPER(COALESCE(alt_identity_ref, '')) = $3
              ${deletedClause}`,
          [params.institutionId, altType, altRef]
        );
        for (const row of altRows) {
          if (excludeId && String(row.id) === excludeId) continue;
          matches.push({
            scope: 'SAME_INSTITUTION',
            entityType: params.entityType,
            matchReason: 'ALT_IDENTITY',
            entityId: String(row.id),
            publicId: row.public_id || null,
            displayName: String(row.display_name || ''),
            status: String(row.status || 'Active'),
            warning: `Matching alternative identity (${altType}) already exists for ${row.display_name}.`
          });
        }
      } catch {
        // Ignore if additive columns not migrated yet
      }
    }
  } else {
    const state = db.getLocalState();
    const seenLocalRegistry = new Set<string>();
    const requestedRegType = params.entityType === 'student' ? 'STUDENT' : 'STAFF';

    // 1. Check central global_identity_registry in local state across ALL schools & ALL entity types
    if (aadhaarInfo.hmac) {
      for (const reg of state.global_identity_registry || []) {
        if (reg.is_active === false || String(reg.aadhaar_hmac) !== aadhaarInfo.hmac) continue;
        const regEntityType = String(reg.entity_type || '').toUpperCase();
        const regInstId = String(reg.institution_id || '');
        const regEntityId = String(reg.entity_id || '');
        if (excludeId && regEntityId === excludeId && regEntityType === requestedRegType) continue;
        const sameInst = regInstId === String(params.institutionId);
        const isCrossRole = regEntityType !== requestedRegType;
        seenLocalRegistry.add(`${regEntityType}:${regInstId}:${regEntityId}`);
        if (sameInst) {
          matches.push({
            scope: 'SAME_INSTITUTION',
            entityType: regEntityType.toLowerCase() as 'student' | 'staff' | 'guardian',
            matchReason: isCrossRole ? 'CROSS_ROLE_AADHAAR_CONFLICT' : 'AADHAAR_HMAC',
            entityId: regEntityId,
            maskedAadhaar: formatMaskedAadhaar(reg.aadhaar_last4 || aadhaarInfo.last4),
            warning: isCrossRole
              ? `This Aadhaar number (${formatMaskedAadhaar(reg.aadhaar_last4 || aadhaarInfo.last4)}) is already registered to a ${regEntityType.toLowerCase()} identity. One person's Aadhaar cannot be reused for another person.`
              : `Duplicate ${params.entityType} identity detected with matching masked Aadhaar (${formatMaskedAadhaar(reg.aadhaar_last4 || aadhaarInfo.last4)}).`
          });
        } else {
          // Minimum disclosure across institutions: NEVER expose another school's PII or school name
          matches.push({
            scope: 'CROSS_INSTITUTION',
            entityType: isCrossRole ? (regEntityType.toLowerCase() as any) : params.entityType,
            matchReason: isCrossRole ? 'CROSS_ROLE_AADHAAR_CONFLICT' : 'AADHAAR_HMAC',
            maskedAadhaar: formatMaskedAadhaar(aadhaarInfo.last4),
            warning: `This Aadhaar number (${formatMaskedAadhaar(aadhaarInfo.last4)}) is already registered in TEQVERSE. Cross-school details are protected; authorized review is required.`
          });
        }
      }
    }

    const collection = params.entityType === 'student' ? (state.students || []) : (state.staff || []);

    for (const row of collection) {
      if (excludeId && String(row.id) === excludeId) continue;
      if (params.entityType === 'student' && (row.is_deleted || row.isDeleted)) continue;

      const rowInstId = String(row.institution_id || row.institutionId || '');
      const sameInst = rowInstId === String(params.institutionId);
      const displayName = params.entityType === 'student'
        ? `${row.first_name || row.firstName || ''} ${row.last_name || row.lastName || ''}`.trim()
        : String(row.name || row.full_name || '').trim();
      const secondaryLabel = params.entityType === 'student'
        ? `${row.class_grade || row.classGrade || ''}-${row.section || ''}`
        : String(row.designation || row.role || '');

      if (aadhaarInfo.hmac && row.aadhaar_hmac && String(row.aadhaar_hmac) === aadhaarInfo.hmac) {
        if (seenLocalRegistry.has(`${requestedRegType}:${rowInstId}:${String(row.id)}`)) continue;
        if (sameInst) {
          matches.push({
            scope: 'SAME_INSTITUTION',
            entityType: params.entityType,
            matchReason: 'AADHAAR_HMAC',
            entityId: String(row.id),
            publicId: row.public_id || row.publicId || null,
            displayName,
            secondaryLabel,
            maskedAadhaar: formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4),
            status: String(row.status || 'Active'),
            warning: `Potential duplicate ${params.entityType} detected with matching masked Aadhaar (${formatMaskedAadhaar(row.aadhaar_last4 || aadhaarInfo.last4)}).`
          });
        } else {
          matches.push({
            scope: 'CROSS_INSTITUTION',
            entityType: params.entityType,
            matchReason: 'AADHAAR_HMAC',
            maskedAadhaar: formatMaskedAadhaar(aadhaarInfo.last4),
            warning: `Potential duplicate ${params.entityType} identity exists in another TEQVERSE institution. Cross-school records are protected; authorized review is required.`
          });
        }
        continue;
      }

      if (sameInst && altType && altRef) {
        const rAltType = String(row.alt_identity_type || row.altIdentityType || '').trim().toUpperCase();
        const rAltRef = String(row.alt_identity_ref || row.altIdentityRef || '').trim().toUpperCase();
        if (rAltType === altType && rAltRef === altRef) {
          matches.push({
            scope: 'SAME_INSTITUTION',
            entityType: params.entityType,
            matchReason: 'ALT_IDENTITY',
            entityId: String(row.id),
            publicId: row.public_id || row.publicId || null,
            displayName,
            secondaryLabel,
            status: String(row.status || 'Active'),
            warning: `Matching alternative identity (${altType}) already exists for ${displayName}.`
          });
          continue;
        }
      }

      if (sameInst && params.entityType === 'student' && normName && normDob) {
        const rDob = String(row.dob || '').trim().slice(0, 10);
        if (displayName.toLowerCase().replace(/\s+/g, ' ') === normName && rDob && rDob === normDob) {
          matches.push({
            scope: 'SAME_INSTITUTION',
            entityType: 'student',
            matchReason: 'NAME_AND_DOB',
            entityId: String(row.id),
            publicId: row.public_id || row.publicId || null,
            displayName,
            secondaryLabel,
            status: String(row.status || 'Active'),
            warning: `A scholar named ${displayName} with the same date of birth (${normDob}) already exists in this school.`
          });
        }
      }
    }
  }

  const sameInstitutionMatches = matches.filter(m => m.scope === 'SAME_INSTITUTION');
  const crossInstitutionMatchCount = matches.filter(m => m.scope === 'CROSS_INSTITUTION').length;

  let reviewId: string | undefined;
  if (matches.length > 0 && params.actor) {
    reviewId = `dup-${crypto.randomUUID()}`;
    const reviewRecord = {
      id: reviewId,
      institution_id: params.institutionId,
      entity_type: params.entityType,
      candidate_name: String(params.fullName || '').trim(),
      masked_aadhaar: aadhaarInfo.masked,
      match_count: matches.length,
      cross_institution_matches: crossInstitutionMatchCount,
      same_institution_entity_ids: sameInstitutionMatches.map(m => m.entityId).filter(Boolean),
      status: 'PENDING_REVIEW',
      requested_by: params.actor.id,
      requested_by_name: params.actor.fullName,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(
          `INSERT INTO identity_duplicate_reviews
             (id, institution_id, entity_type, candidate_name, masked_aadhaar, match_count, cross_institution_matches, same_institution_entity_ids, status, requested_by, requested_by_name, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'PENDING_REVIEW', $9, $10, NOW(), NOW())`,
          [
            reviewRecord.id,
            reviewRecord.institution_id,
            reviewRecord.entity_type,
            reviewRecord.candidate_name,
            reviewRecord.masked_aadhaar,
            reviewRecord.match_count,
            reviewRecord.cross_institution_matches,
            JSON.stringify(reviewRecord.same_institution_entity_ids),
            reviewRecord.requested_by,
            reviewRecord.requested_by_name
          ]
        );
      } catch {
        // Non-fatal if additive table not yet migrated
      }
    }
    const state = db.getLocalState();
    if (!Array.isArray(state.identity_duplicate_reviews)) state.identity_duplicate_reviews = [];
    state.identity_duplicate_reviews.unshift(reviewRecord);
    db.saveLocalState();
  }

  if (params.actor) {
    await recordIdentityAccessAudit({
      institutionId: params.institutionId,
      actorId: params.actor.id,
      actorName: params.actor.fullName,
      actorRole: params.actor.role,
      action: 'IDENTITY_DUPLICATE_CHECK',
      entityType: params.entityType,
      entityId: params.excludeEntityId || null,
      outcome: matches.length > 0 ? 'DUPLICATE_DETECTED' : 'CLEAR',
      metadata: {
        hasAadhaarInput: aadhaarInfo.valid,
        hasAltIdentity: Boolean(altType && altRef),
        sameInstitutionMatches: sameInstitutionMatches.length,
        crossInstitutionMatchCount,
        reviewId: reviewId || null
      },
      ipAddress: params.ipAddress
    });
  }

  return {
    hasDuplicates: matches.length > 0,
    sameInstitutionMatches,
    crossInstitutionMatchCount,
    matches,
    reviewId
  };
}

/**
 * Checks whether an authorized duplicate override review was explicitly approved for this school.
 */
export async function verifyApprovedDuplicateOverride(institutionId: string, reviewId?: string | null): Promise<boolean> {
  const cleanId = String(reviewId || '').trim();
  if (!cleanId) return false;
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        `SELECT status FROM identity_duplicate_reviews WHERE id = $1 AND institution_id = $2 LIMIT 1`,
        [cleanId, institutionId]
      );
      return rows.length > 0 && String(rows[0].status) === 'APPROVED_OVERRIDE';
    } catch {
      return false;
    }
  }
  const state = db.getLocalState();
  const found = (state.identity_duplicate_reviews || []).find(
    (r: any) => String(r.id) === cleanId && String(r.institution_id) === String(institutionId)
  );
  return Boolean(found && String(found.status) === 'APPROVED_OVERRIDE');
}

export interface OnboardingAuditReport {
  generatedAt: string;
  readOnlyVerified: boolean;
  scope: 'PLATFORM' | 'INSTITUTION';
  institutionIds: string[];
  summary: {
    totalStudents: number;
    studentsWithoutLogin: number;
    studentsWithoutLinkedParent: number;
    totalStaff: number;
    staffWithoutLogin: number;
    totalGuardians: number;
    parentsWithoutLogin: number;
    parentsWithMultipleChildren: number;
    duplicateParentAccounts: number;
    sharedMobileGroups: number;
    accountsMissingIdentityDetails: number;
    accountsWithInvalidUsernames: number;
    duplicateIdentityCandidates: number;
    conflictingUsernames: number;
    invalidInstitutionRelationships: number;
    pendingActivationAccounts: number;
    failedProvisioningRecords: number;
  };
  findings: {
    studentsWithoutLogin: Array<{ studentId: string; publicId: string | null; admissionNo: string; fullName: string; institutionId: string }>;
    staffWithoutLogin: Array<{ staffId: string; publicId: string | null; empId: string; fullName: string; role: string; institutionId: string }>;
    parentsWithoutLogin: Array<{ studentId: string; guardianName: string; maskedContact: string; institutionId: string }>;
    parentsWithMultipleChildren: Array<{ userId: string; username: string; childCount: number; institutionIds: string[] }>;
    duplicateParentAccounts: Array<{ maskedContact: string; userIds: string[]; institutionId: string }>;
    sharedMobileGroups: Array<{ maskedMobile: string; accountCount: number; roles: string[] }>;
    accountsMissingIdentityDetails: Array<{ userId: string; username: string; role: string; missingFields: string[]; institutionId: string }>;
    accountsWithInvalidUsernames: Array<{ userId: string; username: string; role: string; reason: string; institutionId: string }>;
    duplicateIdentityCandidates: Array<{ keyType: string; entityIds: string[]; institutionId: string }>;
    conflictingUsernames: Array<{ normalizedUsername: string; userIds: string[] }>;
    invalidInstitutionRelationships: Array<{ userId: string; role: string; institutionId: string | null }>;
  };
}

function maskContactValue(phone?: string | null, email?: string | null): string {
  const digits = normalizeMobileNumber(phone || '');
  if (digits.length === 10) return `******${digits.slice(-4)}`;
  const mail = String(email || '').trim();
  if (mail.includes('@')) {
    const [local, domain] = mail.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  return '—';
}

/**
 * Pure read-only identity & onboarding auditor across one or all schools.
 * Never creates accounts, never mutates credentials, never leaks raw Aadhaar/hashes/salts.
 */
export function buildSchoolOnboardingAuditReport(params: {
  scope: 'PLATFORM' | 'INSTITUTION';
  institutions: any[];
  students: any[];
  staff: any[];
  users: any[];
  guardianProfiles?: any[];
}): OnboardingAuditReport {
  const instIdSet = new Set(params.institutions.map((i: any) => String(i.id)));
  const activeStudents = params.students.filter((s: any) => !(s.is_deleted || s.isDeleted));
  const activeStaff = params.staff.filter((st: any) => !['terminated', 'resigned', 'deactivated'].includes(String(st.status || 'Active').toLowerCase()));
  const liveUsers = params.users.filter((u: any) => !(u.is_deleted || u.deleted_at));

  // Build linked entity sets
  const studentLinkedSet = new Set<string>();
  const staffLinkedSet = new Set<string>();
  const parentPhoneSet = new Set<string>();
  const parentEmailSet = new Set<string>();
  const parentLinkedStudentSet = new Set<string>();
  const usernameBuckets = new Map<string, string[]>();

  for (const u of liveUsers) {
    const instId = String(u.institution_id || u.institutionId || '');
    const roleLower = String(u.role || '').trim().toLowerCase();
    const linkedType = String(u.linked_entity_type || u.linkedEntityType || '').trim().toLowerCase();
    const linkedId = String(u.linked_entity_id || u.linkedEntityId || u.student_id || '').trim();
    const uname = String(u.username || '').trim().toLowerCase();
    if (uname) {
      const list = usernameBuckets.get(uname) || [];
      list.push(String(u.id));
      usernameBuckets.set(uname, list);
    }

    if (roleLower === 'student' || linkedType === 'student') {
      if (linkedId) studentLinkedSet.add(`${instId}:${linkedId}`);
      if (u.student_id) studentLinkedSet.add(`${instId}:${String(u.student_id)}`);
    }
    if (['teacher', 'staff'].includes(linkedType) || ['teacher', 'class teacher', 'staff', 'accountant', 'librarian', 'principal', 'vice principal'].includes(roleLower)) {
      if (linkedId) staffLinkedSet.add(`${instId}:${linkedId}`);
    }
    if (roleLower === 'parent') {
      const p = normalizeMobileNumber(u.phone || '');
      const e = String(u.email || '').trim().toLowerCase();
      if (p) parentPhoneSet.add(`${instId}:${p}`);
      if (e) parentEmailSet.add(`${instId}:${e}`);
      const linkedArr: string[] = Array.isArray(u.linked_student_ids)
        ? u.linked_student_ids.map(String)
        : typeof u.linked_student_ids === 'string'
          ? (() => { try { const parsed = JSON.parse(u.linked_student_ids); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; } })()
          : [];
      if (u.student_id) linkedArr.push(String(u.student_id));
      if (linkedId) linkedArr.push(linkedId);
      for (const sid of linkedArr) parentLinkedStudentSet.add(`${instId}:${sid}`);
    }
  }

  const studentsWithoutLogin = activeStudents
    .filter((s: any) => !studentLinkedSet.has(`${String(s.institution_id || s.institutionId || '')}:${String(s.id)}`))
    .map((s: any) => ({
      studentId: String(s.id),
      publicId: s.public_id || s.publicId || null,
      admissionNo: String(s.admission_no || s.admissionNo || ''),
      fullName: `${s.first_name || s.firstName || ''} ${s.last_name || s.lastName || ''}`.trim(),
      institutionId: String(s.institution_id || s.institutionId || '')
    }));

  const staffWithoutLogin = activeStaff
    .filter((st: any) => !staffLinkedSet.has(`${String(st.institution_id || st.institutionId || '')}:${String(st.id)}`))
    .map((st: any) => ({
      staffId: String(st.id),
      publicId: st.public_id || st.publicId || null,
      empId: String(st.emp_id || st.empId || ''),
      fullName: String(st.name || st.full_name || ''),
      role: String(st.role || 'Staff'),
      institutionId: String(st.institution_id || st.institutionId || '')
    }));

  const parentsWithoutLogin: OnboardingAuditReport['findings']['parentsWithoutLogin'] = [];
  for (const s of activeStudents) {
    const instId = String(s.institution_id || s.institutionId || '');
    const sid = String(s.id);
    if (parentLinkedStudentSet.has(`${instId}:${sid}`)) continue;
    const pPhone = normalizeMobileNumber(s.parent_phone || s.parentPhone || s.father_phone || s.fatherPhone || '');
    const pEmail = String(s.parent_email || s.parentEmail || s.father_email || s.fatherEmail || '').trim().toLowerCase();
    if ((pPhone && parentPhoneSet.has(`${instId}:${pPhone}`)) || (pEmail && parentEmailSet.has(`${instId}:${pEmail}`))) {
      continue;
    }
    parentsWithoutLogin.push({
      studentId: sid,
      guardianName: String(s.father_name || s.fatherName || s.parent_name || s.parentName || 'Parent / Guardian').trim(),
      maskedContact: maskContactValue(pPhone, pEmail),
      institutionId: instId
    });
  }

  const accountsMissingIdentityDetails: OnboardingAuditReport['findings']['accountsMissingIdentityDetails'] = [];
  const invalidInstitutionRelationships: OnboardingAuditReport['findings']['invalidInstitutionRelationships'] = [];
  let pendingActivationAccounts = 0;

  for (const u of liveUsers) {
    const instId = u.institution_id || u.institutionId || null;
    const role = String(u.role || '').trim();
    const roleLower = role.toLowerCase();
    const statusLower = String(u.status || 'Active').trim().toLowerCase();
    if (statusLower.includes('pending') || statusLower === 'provisioning required') {
      pendingActivationAccounts += 1;
    }

    const missingFields: string[] = [];
    if (!String(u.full_name || u.fullName || '').trim()) missingFields.push('full_name');
    if (!String(u.username || '').trim()) missingFields.push('username');
    if (!String(u.phone || '').trim() && !String(u.email || '').trim()) missingFields.push('contact_channel');
    if (!String(u.password_hash || '').trim() || !String(u.password_salt || '').trim()) missingFields.push('password_credentials');
    if (missingFields.length > 0) {
      accountsMissingIdentityDetails.push({
        userId: String(u.id),
        username: String(u.username || ''),
        role,
        missingFields,
        institutionId: String(instId || '')
      });
    }

    const isPlatformRole = roleLower === 'developer' || roleLower === 'platform owner';
    if (!isPlatformRole && (!instId || !instIdSet.has(String(instId)))) {
      invalidInstitutionRelationships.push({
        userId: String(u.id),
        role,
        institutionId: instId ? String(instId) : null
      });
    }
  }

  // Detect duplicate HMAC identity candidates among students and staff
  const duplicateIdentityCandidates: OnboardingAuditReport['findings']['duplicateIdentityCandidates'] = [];
  const studentHmacMap = new Map<string, string[]>();
  for (const s of activeStudents) {
    if (s.aadhaar_hmac) {
      const key = `${String(s.institution_id || s.institutionId || '')}:${String(s.aadhaar_hmac)}`;
      const list = studentHmacMap.get(key) || [];
      list.push(String(s.id));
      studentHmacMap.set(key, list);
    }
  }
  for (const [k, ids] of studentHmacMap.entries()) {
    if (ids.length > 1) {
      duplicateIdentityCandidates.push({
        keyType: 'STUDENT_AADHAAR_HMAC',
        entityIds: ids,
        institutionId: k.split(':')[0]
      });
    }
  }

  const staffHmacMap = new Map<string, string[]>();
  for (const st of activeStaff) {
    if (st.aadhaar_hmac) {
      const key = `${String(st.institution_id || st.institutionId || '')}:${String(st.aadhaar_hmac)}`;
      const list = staffHmacMap.get(key) || [];
      list.push(String(st.id));
      staffHmacMap.set(key, list);
    }
  }
  for (const [k, ids] of staffHmacMap.entries()) {
    if (ids.length > 1) {
      duplicateIdentityCandidates.push({
        keyType: 'STAFF_AADHAAR_HMAC',
        entityIds: ids,
        institutionId: k.split(':')[0]
      });
    }
  }

  const conflictingUsernames = Array.from(usernameBuckets.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([normalizedUsername, userIds]) => ({ normalizedUsername, userIds }));

  // Detect shared mobile groups (families sharing one mobile), duplicate parent accounts, multi-child parents, and invalid usernames
  const mobileGroups = new Map<string, Array<{ id: string; role: string }>>();
  const parentContactBuckets = new Map<string, string[]>();
  const parentsWithMultipleChildren: OnboardingAuditReport['findings']['parentsWithMultipleChildren'] = [];
  const accountsWithInvalidUsernames: OnboardingAuditReport['findings']['accountsWithInvalidUsernames'] = [];

  for (const u of liveUsers) {
    const instId = String(u.institution_id || u.institutionId || '');
    const role = String(u.role || '').trim();
    const roleLower = role.toLowerCase();
    const mobile = normalizeMobileNumber(u.phone || '') || '';
    if (mobile.length === 10) {
      const arr = mobileGroups.get(mobile) || [];
      arr.push({ id: String(u.id), role });
      mobileGroups.set(mobile, arr);
    }

    const uname = String(u.username || '').trim();
    if (uname) {
      if (/^\d{12}$/.test(uname.replace(/[^0-9]/g, '')) && /^\d[\d\s-]*\d$/.test(uname)) {
        accountsWithInvalidUsernames.push({
          userId: String(u.id),
          username: uname,
          role,
          reason: 'Aadhaar-shaped numeric username is prohibited',
          institutionId: instId
        });
      } else {
        const uVal = validateUsername(uname);
        if (!uVal.valid) {
          accountsWithInvalidUsernames.push({
            userId: String(u.id),
            username: uname,
            role,
            reason: uVal.error || 'Invalid username format',
            institutionId: instId
          });
        }
      }
    }

    if (roleLower === 'parent') {
      if (mobile.length === 10) {
        const pKey = `${instId}:phone:${mobile}`;
        const list = parentContactBuckets.get(pKey) || [];
        list.push(String(u.id));
        parentContactBuckets.set(pKey, list);
      }
      const linkedArr: string[] = Array.isArray(u.linked_student_ids)
        ? u.linked_student_ids.map(String)
        : typeof u.linked_student_ids === 'string'
          ? (() => { try { const parsed = JSON.parse(u.linked_student_ids); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; } })()
          : [];
      const distinctChildren = Array.from(new Set(linkedArr.filter(Boolean)));
      if (distinctChildren.length > 1) {
        const metaArr = Array.isArray(u.linked_children_meta) ? u.linked_children_meta : [];
        const childInsts = Array.from(new Set([instId, ...metaArr.map((m: any) => String(m?.institutionId || '')).filter(Boolean)]));
        parentsWithMultipleChildren.push({
          userId: String(u.id),
          username: uname,
          childCount: distinctChildren.length,
          institutionIds: childInsts
        });
      }
    }
  }

  const sharedMobileGroups = Array.from(mobileGroups.entries())
    .filter(([, members]) => members.length > 1)
    .map(([mobile, members]) => ({
      maskedMobile: `******${mobile.slice(-4)}`,
      accountCount: members.length,
      roles: members.map(m => m.role)
    }));

  const duplicateParentAccounts = Array.from(parentContactBuckets.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([key, userIds]) => {
      const [instId, , mobile] = key.split(':');
      return {
        maskedContact: `******${mobile.slice(-4)}`,
        userIds,
        institutionId: instId
      };
    });

  const failedProvisioningRecords =
    activeStudents.filter((s: any) => String(s.provisioning_status || '').toUpperCase() === 'FAILED').length +
    activeStaff.filter((st: any) => String(st.provisioning_status || '').toUpperCase() === 'FAILED').length;

  return {
    generatedAt: new Date().toISOString(),
    readOnlyVerified: true,
    scope: params.scope,
    institutionIds: Array.from(instIdSet),
    summary: {
      totalStudents: activeStudents.length,
      studentsWithoutLogin: studentsWithoutLogin.length,
      studentsWithoutLinkedParent: parentsWithoutLogin.length,
      totalStaff: activeStaff.length,
      staffWithoutLogin: staffWithoutLogin.length,
      totalGuardians: (params.guardianProfiles || []).length,
      parentsWithoutLogin: parentsWithoutLogin.length,
      parentsWithMultipleChildren: parentsWithMultipleChildren.length,
      duplicateParentAccounts: duplicateParentAccounts.length,
      sharedMobileGroups: sharedMobileGroups.length,
      accountsMissingIdentityDetails: accountsMissingIdentityDetails.length,
      accountsWithInvalidUsernames: accountsWithInvalidUsernames.length,
      duplicateIdentityCandidates: duplicateIdentityCandidates.length,
      conflictingUsernames: conflictingUsernames.length,
      invalidInstitutionRelationships: invalidInstitutionRelationships.length,
      pendingActivationAccounts,
      failedProvisioningRecords
    },
    findings: {
      studentsWithoutLogin,
      staffWithoutLogin,
      parentsWithoutLogin,
      parentsWithMultipleChildren,
      duplicateParentAccounts,
      sharedMobileGroups,
      accountsMissingIdentityDetails,
      accountsWithInvalidUsernames,
      duplicateIdentityCandidates,
      conflictingUsernames,
      invalidInstitutionRelationships
    }
  };
}

/**
 * Generates a single-use cryptographic activation payload for a newly provisioned user
 * without ever generating or sharing a static/default password.
 */
export function buildInitialCredentialMaterial(expiryHours = 48): {
  salt: string;
  hash: string;
  activationToken: string;
  activationExpiresAt: string;
} {
  // Cryptographically random unguessable placeholder password until user completes activation.
  const placeholderSecret = crypto.randomBytes(32).toString('hex');
  const { salt, hash } = hashPassword(placeholderSecret);
  const activationToken = `act-${crypto.randomBytes(20).toString('hex')}`;
  const hours = Math.max(1, Math.min(168, Number(expiryHours || 48)));
  const activationExpiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  return { salt, hash, activationToken, activationExpiresAt };
}
