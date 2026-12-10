import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { DEFAULT_ROLE_PERMISSIONS } from '../../src/services/permissionService';

export interface AuthenticatedUser {
  id: string;
  institutionId: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
  designation?: string;
  institutionName?: string;
  institutionCode?: string;
  academicYear?: string;
  sessionId: string;
  linkedEntityId?: string;
  linkedEntityType?: string;
  linkedStudentIds?: string[];
  studentId?: string;
  classGrade?: string;
  permissions?: any[];
  _resolvedPermissions?: {
    userPermissions: any[];
    roleDefinitionFound: boolean;
    rolePermissions: any[];
  };
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

const configuredJwtSecret = String(process.env.JWT_SECRET || '').trim();
if (process.env.NODE_ENV === 'production' && configuredJwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters before starting in production.');
}
const JWT_SECRET = configuredJwtSecret || 'TEQVERSE_ENTERPRISE_ERP_OFFLINE_SECRET_KEY_2026';

// 1. Password Hashing & Salt Verification (scrypt with PBKDF2-SHA512 backward compatibility)
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString('hex');
  return { salt, hash: `scrypt$${derivedKey}` };
}

function isValid64ByteHex(value: string): boolean {
  return value.length === 128 && /^[0-9a-fA-F]{128}$/.test(value);
}

export type PasswordCredentialFormat =
  | 'scrypt_current'
  | 'pbkdf2_sha512_legacy'
  | 'missing_both'
  | 'missing_hash'
  | 'missing_salt'
  | 'unsupported_format';

export interface PasswordCredentialClassification {
  format: PasswordCredentialFormat;
  supported: boolean;
  /** Safe non-secret structural summary for diagnostics (never contains hash or salt bytes). */
  shapeSummary: string;
}

/**
 * Classifies a stored (password_salt, password_hash) pair without ever returning
 * or logging any part of the actual secret material.
 */
export function classifyPasswordCredentialFormat(
  salt: unknown,
  storedHash: unknown
): PasswordCredentialClassification {
  const trimmedSalt = typeof salt === 'string' ? salt.trim() : '';
  const trimmedHash = typeof storedHash === 'string' ? storedHash.trim() : '';

  if (!trimmedHash && !trimmedSalt) {
    return { format: 'missing_both', supported: false, shapeSummary: 'hash=missing, salt=missing' };
  }
  if (!trimmedHash) {
    return { format: 'missing_hash', supported: false, shapeSummary: `hash=missing, salt_len=${trimmedSalt.length}` };
  }
  if (!trimmedSalt) {
    return { format: 'missing_salt', supported: false, shapeSummary: `hash_len=${trimmedHash.length}, salt=missing` };
  }

  if (trimmedHash.startsWith('scrypt$')) {
    const hexPart = trimmedHash.slice(7).trim();
    if (isValid64ByteHex(hexPart)) {
      return {
        format: 'scrypt_current',
        supported: true,
        shapeSummary: `scrypt$hex128, salt_len=${trimmedSalt.length}`
      };
    }
    return {
      format: 'unsupported_format',
      supported: false,
      shapeSummary: `scrypt_malformed(payload_len=${hexPart.length}), salt_len=${trimmedSalt.length}`
    };
  }

  if (isValid64ByteHex(trimmedHash)) {
    return {
      format: 'pbkdf2_sha512_legacy',
      supported: true,
      shapeSummary: `hex128_pbkdf2_sha512, salt_len=${trimmedSalt.length}`
    };
  }

  // Classify common unsupported/external prefixes structurally without leaking data
  let family = 'unknown';
  if (trimmedHash.startsWith('$2a$') || trimmedHash.startsWith('$2b$') || trimmedHash.startsWith('$2y$')) {
    family = 'bcrypt';
  } else if (trimmedHash.startsWith('$argon2')) {
    family = 'argon2';
  } else if (trimmedHash.startsWith('pbkdf2')) {
    family = 'prefixed_pbkdf2';
  } else if (/^[0-9a-fA-F]{64}$/.test(trimmedHash)) {
    family = 'hex64';
  } else if (/^[0-9a-fA-F]{32}$/.test(trimmedHash)) {
    family = 'hex32';
  }

  return {
    format: 'unsupported_format',
    supported: false,
    shapeSummary: `family=${family}, hash_len=${trimmedHash.length}, salt_len=${trimmedSalt.length}`
  };
}

/**
 * Verify a plaintext password against the two confirmed TEQVERSE hash formats:
 * 1. Current Scrypt:  `scrypt$<128-char hex>` (N=16384, r=8, p=1, keylen=64) + password_salt
 * 2. Legacy PBKDF2:   `<128-char hex>` (PBKDF2-SHA512, 100,000 iterations, keylen=64) + password_salt
 *
 * Uses constant-time buffer comparison and never accepts missing hash/salt or unconfirmed formats.
 */
export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  if (typeof password !== 'string' || password.length === 0) return false;
  if (typeof salt !== 'string' || typeof storedHash !== 'string') return false;

  const trimmedHash = storedHash.trim();
  const trimmedSalt = salt.trim();
  if (!trimmedHash || !trimmedSalt) return false;

  // Try exact stored salt first; fall back to trimmed salt only if padded with stray whitespace.
  const saltCandidates = salt === trimmedSalt ? [salt] : [salt, trimmedSalt];

  try {
    if (trimmedHash.startsWith('scrypt$')) {
      const hexHash = trimmedHash.slice(7).trim();
      if (!isValid64ByteHex(hexHash)) return false;
      const storedBuf = Buffer.from(hexHash, 'hex');
      for (const candidateSalt of saltCandidates) {
        const derivedKey = crypto.scryptSync(password, candidateSalt, 64, SCRYPT_PARAMS);
        if (derivedKey.length === storedBuf.length && crypto.timingSafeEqual(derivedKey, storedBuf)) {
          return true;
        }
      }
      return false;
    }

    // Confirmed legacy PBKDF2-SHA512 format (100,000 iterations, 64-byte hex)
    if (!isValid64ByteHex(trimmedHash)) return false;
    const storedBuf = Buffer.from(trimmedHash, 'hex');
    for (const candidateSalt of saltCandidates) {
      const derivedKey = crypto.pbkdf2Sync(password, candidateSalt, 100000, 64, 'sha512');
      if (derivedKey.length === storedBuf.length && crypto.timingSafeEqual(derivedKey, storedBuf)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Non-blocking async password verification using libuv's worker thread pool with
 * the EXACT same cryptographic parameters as verifyPassword (scrypt N=16384,r=8,p=1
 * and legacy PBKDF2-SHA512 100,000 iterations) so concurrent logins never stall
 * the Node.js event loop or health probes.
 */
export async function verifyPasswordAsync(password: string, salt: string, storedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0) return false;
  if (typeof salt !== 'string' || typeof storedHash !== 'string') return false;

  const trimmedHash = storedHash.trim();
  const trimmedSalt = salt.trim();
  if (!trimmedHash || !trimmedSalt) return false;

  const saltCandidates = salt === trimmedSalt ? [salt] : [salt, trimmedSalt];

  try {
    if (trimmedHash.startsWith('scrypt$')) {
      const hexHash = trimmedHash.slice(7).trim();
      if (!isValid64ByteHex(hexHash)) return false;
      const storedBuf = Buffer.from(hexHash, 'hex');
      for (const candidateSalt of saltCandidates) {
        const derivedKey = await new Promise<Buffer>((resolve, reject) => {
          crypto.scrypt(password, candidateSalt, 64, SCRYPT_PARAMS, (err, key) => {
            if (err) reject(err);
            else resolve(key);
          });
        });
        if (derivedKey.length === storedBuf.length && crypto.timingSafeEqual(derivedKey, storedBuf)) {
          return true;
        }
      }
      return false;
    }

    if (!isValid64ByteHex(trimmedHash)) return false;
    const storedBuf = Buffer.from(trimmedHash, 'hex');
    for (const candidateSalt of saltCandidates) {
      const derivedKey = await new Promise<Buffer>((resolve, reject) => {
        crypto.pbkdf2(password, candidateSalt, 100000, 64, 'sha512', (err, key) => {
          if (err) reject(err);
          else resolve(key);
        });
      });
      if (derivedKey.length === storedBuf.length && crypto.timingSafeEqual(derivedKey, storedBuf)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveEffectiveUserRole(dbUser: any, institutionId?: string): string {
  const effectiveInstId = String(institutionId ?? dbUser?.institution_id ?? dbUser?.institutionId ?? '').trim();
  const configuredOwnerId = String(process.env.TEQVERSE_PLATFORM_OWNER_USER_ID || '').trim();
  const isActiveAccount = dbUser?.is_active !== false && String(dbUser?.is_active ?? 'true').toLowerCase() !== 'false';
  const isPlatformOwner =
    Boolean(configuredOwnerId) &&
    configuredOwnerId === String(dbUser?.id || '') &&
    String(dbUser?.institution_id || dbUser?.institutionId || '').trim() === effectiveInstId &&
    (effectiveInstId === 'inst-teqverse-main' ||
      String(process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID || '').trim() === effectiveInstId) &&
    isActiveAccount &&
    String(dbUser?.status || 'active').trim().toLowerCase() === 'active';
  return isPlatformOwner ? 'Platform Owner' : String(dbUser?.role || '').trim();
}

// 2. Cryptographic Session Token Generation & Verification
export function generateToken(payload: { id: string; institutionId: string; username: string; email?: string; fullName: string; role: string; linkedEntityId?: string; studentId?: string; classGrade?: string }): { token: string; sessionId: string; expiresAt: Date } {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours validity

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({
    ...payload,
    sessionId,
    exp: Math.floor(expiresAt.getTime() / 1000)
  })).toString('base64url');

  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  const token = `${header}.${body}.${signature}`;

  return { token, sessionId, expiresAt };
}

export function parseToken(token: string): any | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [header, body, signature] = parts;
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null; // Expired
    }

    return payload;
  } catch {
    return null;
  }
}

function getCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp('(?:^|; )' + name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, '\\$1') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

// 3. Authentication Middleware
export async function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = (req.headers.authorization || req.headers.Authorization) as string | undefined;
  const authorizationHeaderPresent = Boolean(authHeader && authHeader.trim().length > 0);
  let token: string | null = null;

  if (authHeader && /^Bearer\s+/i.test(authHeader.trim())) {
    token = authHeader.trim().replace(/^Bearer\s+/i, '').trim();
  } else if (typeof req.headers['x-access-token'] === 'string') {
    token = req.headers['x-access-token'].trim();
  } else {
    token = getCookieValue(req.headers.cookie, 'teqverse_auth_token') || (req as any).cookies?.teqverse_auth_token || null;
  }

  const tokenPresent = Boolean(token && token.length > 0);

  if (!token) {
    res.status(401).json({
      error: 'Authentication Required',
      code: 'AUTH_REQUIRED',
      diagnostics: { authorizationHeaderPresent, tokenPresent }
    });
    return;
  }

  const payload = parseToken(token);
  if (!payload) {
    res.status(401).json({
      error: 'Session Expired or Invalid Token',
      code: 'INVALID_TOKEN',
      diagnostics: { authorizationHeaderPresent, tokenPresent }
    });
    return;
  }

  // Check if session is revoked in DB or local store (skip local file read in PostgreSQL mode)
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const state = db.engine === 'PostgreSQL' ? null : db.getLocalState();
  const localSession = state ? state.user_sessions.find((s: any) => s.token_hash === tokenHash) : null;
  if (localSession && localSession.is_revoked) {
    res.status(401).json({
      error: 'Session Revoked',
      code: 'SESSION_REVOKED',
      diagnostics: { authorizationHeaderPresent, tokenPresent }
    });
    return;
  }

  const payloadRoleLower = String(payload.role || '').trim().toLowerCase();
  const isPlatformContextToken =
    String(payload.institutionId || '') === 'teqverse-platform' &&
    (payloadRoleLower === 'developer' || payloadRoleLower === 'platform owner');

  let dbUser: any = null;
  let resolvedPermissions: { userPermissions: any[]; roleDefinitionFound: boolean; rolePermissions: any[] } | undefined;

  // PostgreSQL is authoritative in production: verify session, load user, and load
  // role permissions inside ONE tenant-scoped transaction (1 pooled connection instead of 4).
  if (db.engine === 'PostgreSQL') {
    try {
      const authSnapshot = await db.withTransaction(async (client) => {
        const joinCondition = isPlatformContextToken
          ? "u.id = us.user_id AND (u.institution_id = us.institution_id OR u.institution_id IS NULL OR u.institution_id = '')"
          : 'u.id = us.user_id AND u.institution_id = us.institution_id';
        const rowsRes = await client.query(
          `SELECT
             us.is_revoked AS "__session_is_revoked",
             us.expires_at AS "__session_expires_at",
             row_to_json(u) AS "__user_row"
           FROM user_sessions us
           LEFT JOIN users u ON ${joinCondition}
           WHERE us.token_hash = $1 AND us.user_id = $2 AND us.institution_id = $3
           LIMIT 1`,
          [tokenHash, payload.id, payload.institutionId]
        );
        const row = rowsRes.rows[0] || null;
        if (!row) return { sessionActive: false, userRow: null, roleRow: null };
        const expired = row.__session_expires_at && new Date(row.__session_expires_at).getTime() <= Date.now();
        if (row.__session_is_revoked || expired) {
          return { sessionActive: false, userRow: null, roleRow: null };
        }
        const userRow = row.__user_row || null;
        if (!userRow) return { sessionActive: true, userRow: null, roleRow: null };

        const userPerms = parsePermissionList(userRow.permissions);
        let roleRow: any = null;
        if (userPerms.length === 0) {
          const effRole = resolveEffectiveUserRole(userRow, payload.institutionId);
          const roleRes = await client.query(
            `SELECT permissions
             FROM roles
             WHERE institution_id = $1
               AND COALESCE(is_active, TRUE) = TRUE
               AND (($2::text IS NOT NULL AND $2::text <> '' AND id = $2)
                    OR LOWER(TRIM(name)) = LOWER(TRIM($3)))
             ORDER BY CASE WHEN ($2::text IS NOT NULL AND $2::text <> '' AND id = $2) THEN 0 ELSE 1 END,
                      is_system DESC,
                      created_at ASC
             LIMIT 1`,
            [payload.institutionId, userRow.role_id || '', effRole]
          );
          roleRow = roleRes.rows[0] || null;
        }
        return { sessionActive: true, userRow, roleRow };
      }, payload.institutionId);

      if (!authSnapshot.sessionActive) {
        res.status(401).json({ error: 'Session is not active', code: 'SESSION_REVOKED' });
        return;
      }
      dbUser = authSnapshot.userRow;
      if (dbUser) {
        const uPerms = parsePermissionList(dbUser.permissions);
        resolvedPermissions = {
          userPermissions: uPerms,
          roleDefinitionFound: Boolean(authSnapshot.roleRow),
          rolePermissions: parsePermissionList(authSnapshot.roleRow?.permissions)
        };
      }
    } catch (error: any) {
      console.error('[AUTH] PostgreSQL session/user verification failed:', error?.message || error);
      res.status(503).json({ error: 'Authentication service temporarily unavailable', code: 'AUTH_SESSION_LOOKUP_FAILED' });
      return;
    }
  } else {
    if (
      localSession &&
      (localSession.is_revoked || (localSession.expires_at && new Date(localSession.expires_at).getTime() <= Date.now()))
    ) {
      res.status(401).json({ error: 'Session is not active', code: 'SESSION_REVOKED' });
      return;
    }
    dbUser = (state?.users || []).find((u: any) => {
      if (String(u.id) !== String(payload.id)) return false;
      const uInst = String(u.institution_id || u.institutionId || '').trim();
      if (uInst === String(payload.institutionId)) return true;
      return isPlatformContextToken && uInst === '';
    }) || null;
  }

  // Ensure an institution-less match is strictly limited to legitimate platform-scoped roles.
  if (dbUser && isPlatformContextToken && !String(dbUser.institution_id || dbUser.institutionId || '').trim()) {
    const resolvedDbRole = resolveEffectiveUserRole(dbUser, payload.institutionId).toLowerCase();
    if (resolvedDbRole !== 'developer' && resolvedDbRole !== 'platform owner') {
      dbUser = null;
    }
  }

  if (!dbUser) {
    res.status(401).json({ error: 'Account not found in this institution', code: 'AUTH_ACCOUNT_NOT_FOUND' });
    return;
  }

  if (dbUser) {
    const dbStatusLower = String(dbUser.status || '').trim().toLowerCase();
    if (Boolean(dbUser.is_deleted || dbUser.deleted_at)) {
      res.status(403).json({ error: 'Account has been deactivated', code: 'ACCOUNT_DEACTIVATED' });
      return;
    }
    if (dbStatusLower === 'suspended') {
      res.status(403).json({ error: 'Account has been suspended by School Administration', code: 'ACCOUNT_SUSPENDED' });
      return;
    }
    if (['deactivated', 'inactive'].includes(dbStatusLower) || dbUser.is_active === false) {
      res.status(403).json({ error: 'Account has been deactivated', code: 'ACCOUNT_DEACTIVATED' });
      return;
    }
    if (dbStatusLower === 'pending activation') {
      res.status(403).json({ error: 'Account pending initial activation. Please complete account activation.', code: 'ACCOUNT_PENDING_ACTIVATION' });
      return;
    }
    if (dbUser.is_locked) {
      res.status(403).json({ error: 'Account is temporarily locked due to failed authentication attempts.', code: 'ACCOUNT_LOCKED' });
      return;
    }
  }

  // Strict Cross-Tenant Tampering Prevention: reject any mismatched institutionId in headers, query, params, or body
  const headerTenant = req.headers['x-institution-id'];
  const queryTenant = req.query?.institutionId || req.query?.institution_id;
  const paramTenant = req.params?.institutionId || req.params?.institution_id;
  const bodyTenant = req.body && typeof req.body === 'object' ? (req.body.institutionId || req.body.institution_id) : undefined;
  const requestedTenant = headerTenant || paramTenant || queryTenant || bodyTenant;

  if (requestedTenant && typeof requestedTenant === 'string' && requestedTenant !== payload.institutionId) {
    res.status(403).json({
      error: 'Tenant Security Violation: Cross-institution data access is forbidden',
      code: 'TENANT_VIOLATION'
    });
    return;
  }

  req.user = {
    id: payload.id,
    institutionId: payload.institutionId,
    username: dbUser.username || payload.username,
    email: dbUser.email ?? payload.email ?? '',
    fullName: dbUser.full_name || dbUser.fullName || payload.fullName,
    designation: dbUser.designation || undefined,
    // A single, explicitly configured production account may hold both
    // platform capabilities without changing its school-level users.role.
    role: resolveEffectiveUserRole(dbUser, payload.institutionId),
    sessionId: payload.sessionId,
    linkedEntityId: dbUser.linked_entity_id || dbUser.linkedEntityId || payload.linkedEntityId,
    linkedEntityType: dbUser.linked_entity_type || dbUser.linkedEntityType || payload.linkedEntityType,
    linkedStudentIds: (() => {
      const raw = dbUser.linked_student_ids || dbUser.linkedStudentIds || payload.linkedStudentIds;
      if (Array.isArray(raw)) return raw.map((value: any) => String(value?.studentId || value?.student_id || value?.id || value || '').trim()).filter(Boolean);
      if (typeof raw === 'string') {
        try {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed.map((value: any) => String(value?.studentId || value?.student_id || value?.id || value || '').trim()).filter(Boolean) : [];
        } catch { return []; }
      }
      return [];
    })(),
    studentId: dbUser.student_id || dbUser.studentId || payload.studentId,
    classGrade: dbUser.class_grade || dbUser.classGrade || payload.classGrade,
    ...(resolvedPermissions ? { _resolvedPermissions: resolvedPermissions } : {})
  } as any;

  // All downstream async route handlers inherit this tenant context. DatabaseAdapter
  // applies it transaction-locally for each pooled query; no session-level setting
  // is left behind when a connection returns to the pool.
  db.runWithTenantContext(payload.institutionId, () => next());
}

// 4. Role-Based Access Control (RBAC) Guard
export function requireRole(...allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication Required', code: 'AUTH_REQUIRED' });
      return;
    }
    const role = String(req.user.role || '').trim().toLowerCase();
    const allowed = allowedRoles.map(value => String(value || '').trim().toLowerCase());
    const configuredDualRoleOwnerId = String(process.env.TEQVERSE_PLATFORM_OWNER_USER_ID || '').trim();
    const isConfiguredDualRoleOwner =
      Boolean(configuredDualRoleOwnerId) &&
      String(req.user.id) === configuredDualRoleOwnerId &&
      role === 'platform owner';
    // The configured master account retains Developer-only API access as its second capability.
    if (!role || (!allowed.includes(role) && !(isConfiguredDualRoleOwner && allowed.includes('developer')))) {
      res.status(403).json({
        error: 'Access denied for this role',
        code: 'FORBIDDEN_ROLE'
      });
      return;
    }
    next();
  };
}

function parsePermissionList(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export type GranularPermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'export'
  | 'import'
  | 'download'
  | 'print'
  | 'manage_settings';

function permissionEntryAllows(entries: any[], moduleKey: string, action: string): boolean | null {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const normalizedModule = moduleKey.trim().toLowerCase();
  for (const entry of entries) {
    if (typeof entry === 'string') {
      const key = entry.trim().toLowerCase();
      if ((key === 'all' || key === normalizedModule) && action === 'view') return true;
      continue;
    }
    if (entry && typeof entry === 'object') {
      const module = String(entry.module || '').trim().toLowerCase();
      if (module !== normalizedModule && module !== 'all') continue;
      if (entry[action] === false) return false;
      if (entry[action] === true) return true;
      // Backward compatibility: download falls back to export/print if explicitly granted and download unset
      if (action === 'download' && entry.download === undefined && (entry.export === true || entry.print === true)) {
        return true;
      }
      if (action === 'reject' && entry.reject === undefined && entry.approve === true) {
        return true;
      }
      if (action === 'manage_settings' && entry.manage_settings === undefined && entry.configure === true) {
        return true;
      }
      return false;
    }
  }
  // A non-empty explicit grant list is an allow-list, not an additive grant.
  return false;
}

export function requirePermission(moduleKey: string, action: GranularPermissionAction = 'view') {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication Required', code: 'AUTH_REQUIRED' });
      return;
    }
    const role = String(req.user.role || '').trim();
    if (!role || !moduleKey || !action) {
      res.status(403).json({ error: 'Permission denied', code: 'FORBIDDEN_ACTION' });
      return;
    }

    let userPermissions: any[] = [];
    let rolePermissions: any[] = [];
    let roleDefinitionFound = false;

    const roleLower = role.toLowerCase();
    const isPlatformContextUser =
      String(req.user.institutionId || '') === 'teqverse-platform' &&
      (roleLower === 'developer' || roleLower === 'platform owner');

    if (req.user._resolvedPermissions) {
      userPermissions = req.user._resolvedPermissions.userPermissions;
      roleDefinitionFound = req.user._resolvedPermissions.roleDefinitionFound;
      rolePermissions = req.user._resolvedPermissions.rolePermissions;
    } else if (db.engine === 'PostgreSQL') {
      try {
        const users = isPlatformContextUser
          ? await db.query(
              `SELECT permissions, role_id
               FROM users
               WHERE id = $1 AND (institution_id = $2 OR institution_id IS NULL OR institution_id = '')
               LIMIT 1`,
              [req.user.id, req.user.institutionId]
            )
          : await db.query(
              `SELECT permissions, role_id
               FROM users
               WHERE id = $1 AND institution_id = $2
               LIMIT 1`,
              [req.user.id, req.user.institutionId]
            );
        if (users.length === 0) {
          res.status(401).json({ error: 'Account not found in this institution', code: 'AUTH_ACCOUNT_NOT_FOUND' });
          return;
        }

        userPermissions = parsePermissionList(users[0].permissions);

        // Resolve custom role permissions from the authoritative tenant-scoped
        // PostgreSQL roles table. A direct user grant takes precedence over the
        // role definition; an active custom role definition takes precedence
        // over the built-in fallback matrix.
        if (userPermissions.length === 0) {
          let roleRows: any[] = [];
          if (users[0].role_id) {
            roleRows = await db.query(
              `SELECT permissions
               FROM roles
               WHERE id = $1 AND institution_id = $2 AND COALESCE(is_active, TRUE) = TRUE
               LIMIT 1`,
              [users[0].role_id, req.user.institutionId]
            );
          }

          if (roleRows.length === 0) {
            roleRows = await db.query(
              `SELECT permissions
               FROM roles
               WHERE institution_id = $1
                 AND LOWER(TRIM(name)) = LOWER(TRIM($2))
                 AND COALESCE(is_active, TRUE) = TRUE
               ORDER BY is_system DESC, created_at ASC
               LIMIT 1`,
              [req.user.institutionId, role]
            );
          }
          roleDefinitionFound = roleRows.length > 0;
          rolePermissions = parsePermissionList(roleRows[0]?.permissions);
        }
      } catch (error: any) {
        console.error('[RBAC] PostgreSQL permission lookup failed:', error?.message || error);
        res.status(503).json({ error: 'Permission service temporarily unavailable', code: 'RBAC_PERMISSION_LOOKUP_FAILED' });
        return;
      }
    } else {
      const state = db.getLocalState();
      const user = (state.users || []).find((u: any) => {
        if (String(u.id) !== String(req.user!.id)) return false;
        const uInst = String(u.institution_id || u.institutionId || '').trim();
        if (uInst === String(req.user!.institutionId)) return true;
        return isPlatformContextUser && uInst === '';
      });
      if (!user) {
        res.status(401).json({ error: 'Account not found in this institution', code: 'AUTH_ACCOUNT_NOT_FOUND' });
        return;
      }
      userPermissions = parsePermissionList(user.permissions);
      if (userPermissions.length === 0) {
        const roleDef = (state.roles || []).find((r: any) =>
          String(r.name || '').toLowerCase() === role.toLowerCase() &&
          String(r.institution_id || r.institutionId || '') === String(req.user!.institutionId)
        );
        roleDefinitionFound = Boolean(roleDef);
        rolePermissions = parsePermissionList(roleDef?.permissions);
      }
    }

    // Explicit user/role permissions are authoritative allow-lists. Only an account
    // with no custom grants uses the built-in role defaults.
    const explicitPermissions = userPermissions.length > 0 ? userPermissions : rolePermissions;
    let isAllowed: boolean;
    if (userPermissions.length > 0 || roleDefinitionFound) {
      // An explicitly assigned role is authoritative even when its permission
      // list is empty. Empty or malformed custom grants must never fall through
      // to a broader built-in role matrix.
      isAllowed = explicitPermissions.length > 0 &&
        permissionEntryAllows(explicitPermissions, moduleKey, action) === true;
    } else {
      const rolePerms = DEFAULT_ROLE_PERMISSIONS[role] || Object.entries(DEFAULT_ROLE_PERMISSIONS).find(([name]) => name.trim().toLowerCase() === role.trim().toLowerCase())?.[1];
      const actions = rolePerms?.[moduleKey];
      isAllowed = Boolean(rolePerms?.all?.includes(action) || actions?.includes(action));
    }

    if (!isAllowed) {
      res.status(403).json({
        error: 'Permission Denied',
        code: 'FORBIDDEN_ACTION',
        module: moduleKey,
        action
      });
      return;
    }
    next();
  };
}

/**
 * Evaluate the same authoritative permission matrix used by HTTP route guards.
 * Sync batches use this helper to enforce per-operation permissions without
 * terminating the entire batch when one operation is denied.
 */
export async function hasUserPermission(
  user: AuthenticatedUser,
  moduleKey: string,
  action: GranularPermissionAction
): Promise<boolean> {
  let allowed = false;
  const request = { user } as AuthenticatedRequest;
  const response = {
    status() { return this; },
    json() { return this; }
  } as unknown as Response;

  await requirePermission(moduleKey, action)(request, response, () => {
    allowed = true;
  });
  return allowed;
}

// 6. Tenant Isolation Check: verify entity belongs to user's institution
export function enforceTenantIsolation(institutionIdParamKey = 'institutionId') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication Required' });
      return;
    }

    const requestedTenantId =
      req.headers['x-institution-id'] ||
      req.params?.[institutionIdParamKey] ||
      req.query?.[institutionIdParamKey] ||
      req.body?.[institutionIdParamKey];

    if (requestedTenantId && requestedTenantId !== req.user.institutionId) {
      res.status(403).json({
        error: 'Tenant Security Violation: Cross-institution data access is forbidden',
        code: 'TENANT_VIOLATION'
      });
      return;
    }

    next();
  };
}
