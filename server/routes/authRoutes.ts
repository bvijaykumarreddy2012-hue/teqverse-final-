import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { runMigrations } from '../db/migrate';
import {
  hashPassword,
  verifyPassword,
  verifyPasswordAsync,
  resolveEffectiveUserRole,
  generateToken,
  authenticateToken,
  AuthenticatedRequest
} from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import { getClientIp } from '../utils/clientIp';
import { parseLoginIdentifier, normalizeMobileNumber, validateUsername } from '../../src/utils/usernameValidation';
import { APP_VERSION } from '../../src/version';

const router = Router();

function isSecureCookieRequest(req: Request): boolean {
  if (process.env.NODE_ENV === 'production' && process.env.FORCE_DEV !== 'true') {
    return true;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https');
}

function isCrossOriginHttpsRequest(req: Request): boolean {
  const origin = String(req.headers.origin || '').trim();
  if (!origin || !origin.toLowerCase().startsWith('https://')) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(requestHost && originHost !== requestHost);
  } catch {
    return false;
  }
}

function buildAuthCookieHeader(req: Request, value: string, maxAgeSeconds: number): string {
  const isSecure = isSecureCookieRequest(req);
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  const isCrossOrigin = isCrossOriginHttpsRequest(req) || secFetchSite === 'cross-site';
  const sameSite = isSecure && isCrossOrigin ? 'SameSite=None' : 'SameSite=Lax';
  const attributes = [
    `teqverse_auth_token=${value}`,
    'Path=/',
    'HttpOnly',
    sameSite,
    `Max-Age=${maxAgeSeconds}`
  ];
  if (maxAgeSeconds <= 0) {
    attributes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (isSecure) {
    attributes.push('Secure');
    if (isCrossOrigin) {
      attributes.push('Partitioned');
    }
  }
  return attributes.join('; ');
}

function readAuthCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|; )teqverse_auth_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function recordLoginSecurityAlert(req: Request, attemptedIdentifier: string, institutionId: string | null, reason: string): Promise<void> {
  if (db.engine !== 'PostgreSQL') return;
  try {
    // Table is created by migrations; never execute DDL during authentication requests.
    await db.query(`INSERT INTO teqverse_login_security_alerts
      (id,institution_id,attempted_identifier,reason,request_path,ip_address,user_agent)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [crypto.randomUUID(),institutionId,attemptedIdentifier.slice(0,320),reason,String(req.originalUrl || '/api/auth/login').slice(0,512),getClientIp(req),String(req.headers['user-agent'] || '').slice(0,1000)]);
  } catch (error: any) {
    console.warn('[Login Security Alert Notice]', error?.message || error);
  }
}

// Rate limit login endpoint: 10 attempts per minute per IP
const loginLimiter = rateLimiter({
  windowMs: 60 * 1000,
  maxHits: 10,
  message: 'Too many authentication attempts. Please wait 1 minute before trying again.'
});

let defaultSeedPromise: Promise<void> | null = null;

/**
 * Provision the explicitly configured TEQVERSE platform owner on first matching login.
 * This is intentionally opt-in, production-only, and insert-only: it never elevates or
 * overwrites an existing school user and never resets an existing password.
 */
async function ensureConfiguredPlatformOwner(identifier: string): Promise<void> {
  if (process.env.NODE_ENV !== 'production' ||
      process.env.ENABLE_PRODUCTION_ADMIN_BOOTSTRAP !== 'true' ||
      db.engine !== 'PostgreSQL') return;

  const ownerEmail = String(process.env.TEQVERSE_OWNER_EMAIL || '').trim().toLowerCase();
  const ownerUsername = String(process.env.TEQVERSE_OWNER_USERNAME || '').trim().toLowerCase();
  const ownerPassword = String(process.env.TEQVERSE_OWNER_PASSWORD || '');
  const ownerName = String(process.env.TEQVERSE_OWNER_NAME || 'TEQVERSE Platform Owner').trim();
  const supplied = String(identifier || '').trim().toLowerCase();

  if (!ownerEmail || !ownerUsername || !ownerPassword || ownerPassword.length < 16) return;
  if (supplied !== ownerEmail && supplied !== ownerUsername) return;

  // Do not silently claim an existing school account or change its role.
  const existing = await db.query(
    `SELECT u.id, u.institution_id, u.email, u.username, u.role, u.designation,
            (i.id = 'inst-teqverse-main' OR LOWER(COALESCE(i.code,'')) = 'teqverse-01') AS is_platform_root
       FROM users u
       JOIN institutions i ON i.id = u.institution_id
      WHERE LOWER(COALESCE(u.email, '')) = $1 OR LOWER(COALESCE(u.username, '')) = $2
      LIMIT 2`,
    [ownerEmail, ownerUsername]
  );
  if (existing.length) {
    // Migrate only the exact previously bootstrapped platform identity. Never
    // elevate a school account that merely shares one identifier.
    const priorOwner = existing.length === 1 &&
      String(existing[0].email || '').toLowerCase() === ownerEmail &&
      String(existing[0].username || '').toLowerCase() === ownerUsername &&
      String(existing[0].designation || '').toLowerCase() === 'teqverse platform owner' &&
      existing[0].is_platform_root === true;
    if (priorOwner) {
      await db.queryWithTenantContext(
        existing[0].institution_id,
        `UPDATE users SET role='Platform Owner', status='Active', is_active=TRUE, updated_at=CURRENT_TIMESTAMP
          WHERE id=$1 AND institution_id=$2 AND LOWER(COALESCE(role,''))='super admin'`,
        [existing[0].id, existing[0].institution_id]
      );
    }
    return;
  }

  const institutions = await db.query(
    `SELECT id FROM institutions
      WHERE id = 'inst-teqverse-main' OR LOWER(code) = 'teqverse-01'
      ORDER BY CASE WHEN id = 'inst-teqverse-main' THEN 0 ELSE 1 END
      LIMIT 1`,
    []
  );
  if (!institutions.length) {
    throw new Error('TEQVERSE root institution is missing; owner bootstrap was not performed.');
  }

  const { salt, hash } = hashPassword(ownerPassword);
  const ownerId = `usr-platform-owner-${crypto.randomUUID()}`;
  await db.query(
    `INSERT INTO users
       (id, institution_id, username, email, password_hash, password_salt,
        full_name, role, status, is_active, is_locked, failed_attempts, designation)
     SELECT $1, $2, $3, $4, $5, $6, $7, 'Platform Owner', 'Active', TRUE, FALSE, 0,
            'TEQVERSE Platform Owner'
      WHERE NOT EXISTS (
        SELECT 1 FROM users
         WHERE LOWER(COALESCE(email, '')) = $4 OR LOWER(COALESCE(username, '')) = $3
      )
     ON CONFLICT DO NOTHING`,
    [ownerId, institutions[0].id, ownerUsername, ownerEmail, hash, salt, ownerName]
  );
}

// Seed default institution & admin if database is blank
export async function ensureDefaultInstitutionAndAdmin(force = false): Promise<void> {
  // Production owner provisioning is handled separately by the explicit,
  // identifier-scoped ensureConfiguredPlatformOwner() flow in the login handler.
  // Never run demo/default seeding during serverless API startup: it can block
  // every API route when an unrelated legacy seed secret is absent.
  if (process.env.NODE_ENV === 'production') return;

  if (defaultSeedPromise && !force) {
    return defaultSeedPromise;
  }

  defaultSeedPromise = (async () => {
    const state = db.getLocalState();
    const instId = 'inst-teqverse-main';
    let credentialsCache: { salt: string; hash: string } | null = null;
    const getSeedCredentials = () => {
      if (!credentialsCache) {
        credentialsCache = hashPassword('Admin@1234');
      }
      return credentialsCache;
    };

    let localModified = false;
    let rootInst = (state.institutions || []).find((i: any) => i.id === instId || (i.code && i.code.toLowerCase() === 'teqverse-01'));
    if (!rootInst) {
      rootInst = {
        id: instId,
        code: 'TEQVERSE-01',
        name: 'TEQVERSE International Academy',
        affiliation_no: '1130492/2026',
        board: 'CBSE',
        academic_year: '2025-2026',
        email: 'admin@teqverse.in',
        phone: '+91 98765 43210',
        address: '100 Innovation Campus, Tech Boulevard',
        city: 'Hyderabad',
        state: 'Telangana',
        country: 'India',
        logo_url: '/logo.png',
        primary_color: '#0ea5e9',
        created_at: new Date().toISOString()
      };
      state.institutions = state.institutions || [];
      state.institutions.push(rootInst);
      localModified = true;
    }

    const isDemoSeedingEnabled = process.env.TEQVERSE_ENABLE_DEMO_SEEDING === 'true';
    const initialRootPassword = process.env.INITIAL_ADMIN_PASSWORD || 'Admin@1234';

    const ALL_CANONICAL_USERS = [
      {
        id: 'usr-root-admin',
        username: 'admin',
        email: 'admin@teqverse.in',
        password: initialRootPassword,
        full_name: 'Principal Dr. Rajesh Sharma',
        role: 'Super Admin',
        phone: '+91 98765 43210',
        designation: 'Managing Director & Head of Institution',
      },
      {
        id: 'usr-principal-01',
        username: 'principal',
        email: 'principal@teqverse.in',
        password: 'Principal@1234',
        full_name: 'Dr. A. K. Sharma',
        role: 'Principal',
        phone: '+91 98765 43211',
        designation: 'Principal & Academic Director',
      },
      {
        id: 'usr-teacher-01',
        username: 'teacher',
        email: 'teacher@teqverse.in',
        password: 'Teacher@1234',
        full_name: 'Smt. Lakshmi Priya',
        role: 'Teacher',
        phone: '+91 98765 43212',
        designation: 'Senior Mathematics Faculty & Coordinator',
      },
      {
        id: 'usr-accountant-01',
        username: 'accountant',
        email: 'accounts@teqverse.in',
        password: 'Accounts@1234',
        full_name: 'Sri. R. Venkat',
        role: 'Accountant',
        phone: '+91 98765 43213',
        designation: 'Chief Bursar & Finance Manager',
      },
      {
        id: 'usr-librarian-01',
        username: 'librarian',
        email: 'library@teqverse.in',
        password: 'Library@1234',
        full_name: 'Ms. P. Aruna',
        role: 'Librarian',
        phone: '+91 98765 43214',
        designation: 'Head Librarian & Digital Archives',
      },
      {
        id: 'usr-transport-01',
        username: 'transport',
        email: 'transport@teqverse.in',
        password: 'Transport@1234',
        full_name: 'Sri. K. Ramesh',
        role: 'Transport Manager',
        phone: '+91 98765 43215',
        designation: 'Transport Fleet & Route Supervisor',
      },
      {
        id: 'usr-reception-01',
        username: 'reception',
        email: 'admissions@teqverse.in',
        password: 'Reception@1234',
        full_name: 'Ms. Divya M.',
        role: 'Reception / Admissions',
        phone: '+91 98765 43216',
        designation: 'Front Office & Admissions Coordinator',
      },
      {
        id: 'usr-hr-01',
        username: 'hr',
        email: 'hr@teqverse.in',
        password: 'Payroll@1234',
        full_name: 'Sri. Mohan Rao',
        role: 'HR / Payroll',
        phone: '+91 98765 43217',
        designation: 'HR Officer & Payroll Administrator',
      },
      {
        id: 'usr-parent-01',
        username: 'parent',
        email: 'parent@teqverse.in',
        password: 'Parent@1234',
        full_name: 'Sri. S. N. Reddy',
        role: 'Parent',
        phone: '+91 98765 43218',
        designation: 'Parent / Guardian (Aadhya Reddy)',
      },
      {
        id: 'usr-student-01',
        username: 'student',
        email: 'student@teqverse.in',
        password: 'Student@1234',
        full_name: 'Master Aadhya Reddy',
        role: 'Student',
        phone: '+91 98765 43219',
        designation: 'Class 8-A Scholar (ADM2026001)',
      }
    ];

    const CANONICAL_SEED_USERS = isDemoSeedingEnabled
      ? ALL_CANONICAL_USERS
      : ALL_CANONICAL_USERS.filter(u => u.id === 'usr-root-admin');

    state.users = state.users || [];
    for (const su of CANONICAL_SEED_USERS) {
      const { salt, hash } = hashPassword(su.password);
      const existingIdx = state.users.findIndex((u: any) => u.username === su.username || u.id === su.id);
      const userObj = {
        id: su.id,
        institution_id: instId,
        username: su.username,
        email: su.email,
        password_hash: hash,
        password_salt: salt,
        full_name: su.full_name,
        role: su.role,
        phone: su.phone,
        designation: su.designation,
        status: 'Active',
        is_locked: false,
        failed_attempts: 0,
        created_at: new Date().toISOString()
      };
      if (existingIdx >= 0) {
        state.users[existingIdx] = { ...state.users[existingIdx], ...userObj, is_locked: false, failed_attempts: 0, status: 'Active' };
      } else {
        state.users.push(userObj);
      }
      localModified = true;
    }

    if (localModified) {
      db.saveLocalState();
    }

    // Ensure PostgreSQL schema exists and seed all canonical role accounts
    if (db.engine === 'PostgreSQL') {
      try {
        await runMigrations(force);

        await db.query(`
          INSERT INTO institutions (id, code, name, affiliation_no, board, academic_year, email, phone, address, city, state, country, logo_url, primary_color)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (id) DO NOTHING
        `, [instId, 'TEQVERSE-01', 'TEQVERSE International Academy', '1130492/2026', 'CBSE', '2025-2026', 'admin@teqverse.in', '+91 98765 43210', '100 Innovation Campus, Tech Boulevard', 'Hyderabad', 'Telangana', 'India', '/logo.png', '#0ea5e9']);

        for (const su of CANONICAL_SEED_USERS) {
          const { salt, hash } = hashPassword(su.password);
          await db.query(`
            INSERT INTO users (id, institution_id, username, email, password_hash, password_salt, full_name, role, phone, designation, status, is_locked, failed_attempts)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Active', FALSE, 0)
            ON CONFLICT (institution_id, username) DO NOTHING
          `, [su.id, instId, su.username, su.email, hash, salt, su.full_name, su.role, su.phone, su.designation]);
        }

        await db.query(`
          INSERT INTO identity_policies (institution_id, student_prefix, teacher_prefix, staff_prefix, parent_prefix, username_format, sequence_padding, auto_provision_students, auto_provision_teachers, auto_provision_staff, auto_provision_parents, require_activation, activation_token_expiry_hours, password_min_length)
          VALUES ($1, 'STU', 'TCH', 'STF', 'PAR', '{PREFIX}-{YEAR}-{SEQUENCE}', 4, TRUE, TRUE, TRUE, FALSE, TRUE, 48, 8)
          ON CONFLICT (institution_id) DO NOTHING
        `, [instId]);
      } catch (pgSeedErr: any) {
        defaultSeedPromise = null;
        console.warn('[DB Seed Warning]:', pgSeedErr.message);
      }
    }
  })();

  return defaultSeedPromise;
}

if (!process.env.IS_SERVERLESS && !process.env.VERCEL) {
  setTimeout(() => {
    ensureDefaultInstitutionAndAdmin().catch(console.error);
  }, 200);
}

// 1. LOGIN ENDPOINT
router.post('/login', loginLimiter, async (req: Request, res: Response): Promise<void> => {
  const loginStartMs = performance.now();
  let lookupMs = 0;
  let verifyMs = 0;
  let sessionMs = 0;

  const rawIdentifier = String(req.body.identifier || req.body.username || req.body.email || req.body.phone || '').trim();
  const password = req.body.password;
  const rawInstCode = String(req.body.institutionCode || req.body.institution_id || req.body.institutionId || '').trim();

  if (!rawIdentifier || !password) {
    res.status(400).json({ error: 'Username/identifier and password are required', code: 'MISSING_CREDENTIALS' });
    return;
  }

  const parsed = parseLoginIdentifier(rawIdentifier);

  try {
    // Only the configured owner identifier can trigger the opt-in, insert-only bootstrap.
    try {
      await ensureConfiguredPlatformOwner(rawIdentifier);
    } catch (ownerBootstrapErr: any) {
      console.error('[Auth Owner Bootstrap Failure]:', ownerBootstrapErr?.message || 'Unknown database error');
      if (db.engine === 'PostgreSQL' && process.env.ALLOW_LOCAL_FALLBACK !== 'true') {
        res.status(503).json({
          error: 'Authentication database is temporarily unavailable. Please try again shortly.',
          code: 'DATABASE_UNAVAILABLE'
        });
        return;
      }
    }

    // Avoid synchronous local disk reads on every login when PostgreSQL is authoritative.
    const state = db.engine === 'PostgreSQL' && process.env.ALLOW_LOCAL_FALLBACK !== 'true'
      ? null
      : db.getLocalState();
    let targetUser: any = null;
    let targetInstitution: any = null;
    const lookupStartMs = performance.now();

    // Standardize root institution code aliases
    const ROOT_ALIASES = ['TV-SCH-2026', 'TEQVERSE-01', 'INST-01', 'DEFAULT', 'MAIN', 'TEQVERSE', 'INST-TEQVERSE-MAIN'];
    let searchInstCode = rawInstCode;

    if (rawInstCode && ROOT_ALIASES.includes(rawInstCode.toUpperCase())) {
      searchInstCode = 'TEQVERSE-01';
    }

    const narrowCandidates = (candidates: any[]): any[] => {
      if (candidates.length <= 1) return candidates;
      const lowerRaw = rawIdentifier.toLowerCase();
      if (parsed.type !== 'mobile') {
        const exactUsernameMatches = candidates.filter(
          (u: any) => String(u.username || '').trim().toLowerCase() === lowerRaw
        );
        if (exactUsernameMatches.length === 1) {
          return exactUsernameMatches;
        }
      }
      // If historical soft-deleted duplicates share an email/phone with exactly one live
      // account, resolve the single non-deleted account. Never guess between 2+ live accounts.
      const nonDeleted = candidates.filter((u: any) => !Boolean(u.is_deleted || u.deleted_at));
      if (nonDeleted.length === 1) {
        return nonDeleted;
      }
      return candidates;
    };

    if (db.engine === 'PostgreSQL') {
      try {
        let targetInstId: string | null = null;
        if (searchInstCode) {
          const instRows = await db.query(
            'SELECT id, name, code, academic_year FROM institutions WHERE LOWER(TRIM(code)) = LOWER($1) OR LOWER(TRIM(id)) = LOWER($1) LIMIT 1',
            [searchInstCode]
          );
          if (instRows.length > 0) {
            targetInstId = instRows[0].id;
          } else if (ROOT_ALIASES.includes(rawInstCode.toUpperCase())) {
            targetInstId = 'inst-teqverse-main';
          } else {
            res.status(400).json({
              error: 'Invalid or unrecognized School ID / Institution Code.',
              code: 'INVALID_INSTITUTION_CODE'
            });
            return;
          }
        }

        let candidateRows: any[] = [];
        const isRootAdminAlias = ['admin', 'admin@teqverse.in', 'admin@teqverse.edu'].includes(rawIdentifier.toLowerCase());

        if (parsed.type === 'mobile') {
          const digits = parsed.normalized;
          const tail10 = digits.length >= 10 ? digits.slice(-10) : digits;
          candidateRows = await db.query(
            `SELECT u.*, i.id as resolved_institution_id, i.name as institution_name, i.code as institution_code, i.academic_year
             FROM users u
             LEFT JOIN institutions i ON u.institution_id = i.id
             WHERE ($1::text IS NULL OR u.institution_id = $1)
               AND (
                 (LENGTH(REGEXP_REPLACE(COALESCE(u.phone, ''), '[^0-9]', '', 'g')) >= 10
                  AND RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '[^0-9]', '', 'g'), 10) = $2)
                 OR TRIM(COALESCE(u.phone, '')) = $3
                 OR LOWER(TRIM(COALESCE(u.username, ''))) = LOWER($3)
               )`,
            [targetInstId, tail10, rawIdentifier]
          );
        } else if (parsed.type === 'email' && !isRootAdminAlias) {
          candidateRows = await db.query(
            `SELECT u.*, i.id as resolved_institution_id, i.name as institution_name, i.code as institution_code, i.academic_year
             FROM users u
             LEFT JOIN institutions i ON u.institution_id = i.id
             WHERE ($1::text IS NULL OR u.institution_id = $1)
               AND (
                 LOWER(TRIM(COALESCE(u.email, ''))) = LOWER($2)
                 OR LOWER(TRIM(COALESCE(u.username, ''))) = LOWER($2)
               )`,
            [targetInstId, parsed.normalized]
          );
        } else {
          // Username or root admin alias fallback (preserves legacy username characters and case-insensitive matching)
          const searchVal = isRootAdminAlias ? 'admin' : (parsed.normalized || rawIdentifier);
          candidateRows = await db.query(
            `SELECT u.*, i.id as resolved_institution_id, i.name as institution_name, i.code as institution_code, i.academic_year
             FROM users u
             LEFT JOIN institutions i ON u.institution_id = i.id
             WHERE ($1::text IS NULL OR u.institution_id = $1)
               AND (
                 LOWER(TRIM(COALESCE(u.username, ''))) = LOWER($2)
                 OR LOWER(TRIM(COALESCE(u.username, ''))) = LOWER($3)
                 OR LOWER(TRIM(COALESCE(u.email, ''))) = LOWER($2)
                 OR LOWER(TRIM(COALESCE(u.email, ''))) = LOWER($3)
               )`,
            [targetInstId, searchVal, rawIdentifier]
          );
        }

        if (candidateRows.length === 0 && isRootAdminAlias) {
          await ensureDefaultInstitutionAndAdmin(true);
          candidateRows = await db.query(
            `SELECT u.*, i.id as resolved_institution_id, i.name as institution_name, i.code as institution_code, i.academic_year
             FROM users u
             LEFT JOIN institutions i ON u.institution_id = i.id
             WHERE (LOWER(TRIM(COALESCE(u.username, ''))) = 'admin' OR LOWER(TRIM(COALESCE(u.email, ''))) = 'admin@teqverse.in')`,
            []
          );
        }

        candidateRows = narrowCandidates(candidateRows);

        if (candidateRows.length > 1) {
          const isSharedMobile = parsed.type === 'mobile';
          res.status(409).json({
            error: isSharedMobile
              ? 'Multiple accounts share this mobile number. Please sign in using your unique Username or Email address.'
              : 'Multiple accounts are associated with this identifier. Please log in using your unique Username.',
            code: isSharedMobile ? 'AMBIGUOUS_MOBILE_IDENTITY' : 'AMBIGUOUS_IDENTITY',
            identifierType: parsed.type,
            requiresUniqueIdentifier: true
          });
          return;
        }

        if (candidateRows.length === 1) {
          targetUser = candidateRows[0];
          const resolvedRoleLower = resolveEffectiveUserRole(targetUser, targetUser.institution_id).toLowerCase();
          const isPlatformScopedRole = resolvedRoleLower === 'developer' || resolvedRoleLower === 'platform owner';
          if (!targetUser.resolved_institution_id && !isPlatformScopedRole) {
            res.status(403).json({
              error: 'Your account is linked to an institution record that could not be found. Contact School Administration or TEQVERSE support.',
              code: 'INSTITUTION_NOT_FOUND'
            });
            return;
          }
          const effectiveInstId = String(targetUser.institution_id || '').trim() || (isPlatformScopedRole ? 'teqverse-platform' : '');
          targetInstitution = targetUser.resolved_institution_id
            ? {
                id: effectiveInstId,
                name: targetUser.institution_name,
                code: targetUser.institution_code,
                academic_year: targetUser.academic_year
              }
            : {
                id: effectiveInstId,
                name: 'TEQVERSE Platform',
                code: 'TEQVERSE-PLATFORM',
                academic_year: '2026-2027'
              };
        }
      } catch (pgErr: any) {
        console.error('[Auth PG Query Failure]:', pgErr?.message || 'Unknown database query error');
        // Never convert a PostgreSQL connection, permission, or query error into
        // "Invalid username, email, or password".
        if (process.env.ALLOW_LOCAL_FALLBACK !== 'true') {
          res.status(503).json({
            error: 'Authentication database is temporarily unavailable. Please try again shortly.',
            code: 'DATABASE_UNAVAILABLE'
          });
          return;
        }
      }
    }

    if (!targetUser && (db.engine !== 'PostgreSQL' || process.env.ALLOW_LOCAL_FALLBACK === 'true')) {
      let targetInstId: string | null = null;
      const localState = state || db.getLocalState();
      if (searchInstCode) {
        const instLocal = (localState.institutions || []).find(
          (i: any) =>
            (i.code && String(i.code).trim().toLowerCase() === searchInstCode.toLowerCase()) ||
            (i.id && String(i.id).trim().toLowerCase() === searchInstCode.toLowerCase())
        );
        if (instLocal) {
          targetInstId = instLocal.id;
        } else if (rawInstCode && !ROOT_ALIASES.includes(rawInstCode.toUpperCase())) {
          res.status(400).json({
            error: 'Invalid or unrecognized School ID / Institution Code.',
            code: 'INVALID_INSTITUTION_CODE'
          });
          return;
        }
      }

      let candidateLocal: any[] = [];
      const isRootAdminAlias = ['admin', 'admin@teqverse.in', 'admin@teqverse.edu'].includes(rawIdentifier.toLowerCase());

      if (parsed.type === 'mobile') {
        candidateLocal = (localState.users || []).filter((u: any) => {
          if (targetInstId && (u.institution_id || u.institutionId) !== targetInstId) return false;
          const trimmedUsername = String(u.username || '').trim().toLowerCase();
          if (trimmedUsername === rawIdentifier.toLowerCase()) return true;
          if (!u.phone) return false;
          const norm = normalizeMobileNumber(u.phone);
          return norm === parsed.normalized || String(u.phone).trim() === rawIdentifier || String(u.phone).replace(/\D/g, '').endsWith(parsed.normalized);
        });
      } else if (parsed.type === 'email' && !isRootAdminAlias) {
        const emailLower = parsed.normalized.toLowerCase();
        candidateLocal = (localState.users || []).filter((u: any) => {
          if (targetInstId && (u.institution_id || u.institutionId) !== targetInstId) return false;
          return (
            (u.email && String(u.email).trim().toLowerCase() === emailLower) ||
            (u.username && String(u.username).trim().toLowerCase() === emailLower)
          );
        });
      } else {
        const searchVal = (isRootAdminAlias ? 'admin' : (parsed.normalized || rawIdentifier)).toLowerCase();
        const rawLower = rawIdentifier.toLowerCase();
        candidateLocal = (localState.users || []).filter((u: any) => {
          if (targetInstId && (u.institution_id || u.institutionId) !== targetInstId) return false;
          const uname = String(u.username || '').trim().toLowerCase();
          const uemail = String(u.email || '').trim().toLowerCase();
          return uname === searchVal || uname === rawLower || uemail === searchVal || uemail === rawLower;
        });
      }

      if (candidateLocal.length === 0 && isRootAdminAlias) {
        await ensureDefaultInstitutionAndAdmin(true);
        const newState = db.getLocalState();
        candidateLocal = (newState.users || []).filter((u: any) =>
          String(u.username || '').trim().toLowerCase() === 'admin' ||
          String(u.email || '').trim().toLowerCase() === 'admin@teqverse.in'
        );
      }

      candidateLocal = narrowCandidates(candidateLocal);

      if (candidateLocal.length > 1) {
        const isSharedMobile = parsed.type === 'mobile';
        res.status(409).json({
          error: isSharedMobile
            ? 'Multiple accounts share this mobile number. Please sign in using your unique Username or Email address.'
            : 'Multiple accounts are associated with this identifier. Please log in using your unique Username.',
          code: isSharedMobile ? 'AMBIGUOUS_MOBILE_IDENTITY' : 'AMBIGUOUS_IDENTITY',
          identifierType: parsed.type,
          requiresUniqueIdentifier: true
        });
        return;
      }

      if (candidateLocal.length === 1) {
        targetUser = candidateLocal[0];
        const userInstId = targetUser.institution_id || targetUser.institutionId || null;
        const resolvedRoleLower = resolveEffectiveUserRole(targetUser, userInstId || '').toLowerCase();
        const isPlatformScopedRole = resolvedRoleLower === 'developer' || resolvedRoleLower === 'platform owner';
        targetInstitution = userInstId
          ? ((state || db.getLocalState()).institutions || []).find((i: any) => i.id === userInstId) || null
          : null;
        if (!targetInstitution && !isPlatformScopedRole) {
          res.status(403).json({
            error: 'Your account is linked to an institution record that could not be found. Contact School Administration or TEQVERSE support.',
            code: 'INSTITUTION_NOT_FOUND'
          });
          return;
        }
        if (!targetInstitution && isPlatformScopedRole) {
          targetInstitution = {
            id: userInstId || 'teqverse-platform',
            name: 'TEQVERSE Platform',
            code: 'TEQVERSE-PLATFORM',
            academic_year: '2026-2027'
          };
        }
      }
    }

    lookupMs = Number((performance.now() - lookupStartMs).toFixed(2));

    if (!targetUser) {
      // Dispatch non-essential security alert asynchronously so invalid-username responses are immediate
      void (async () => {
        let attemptedInstitutionId: string | null = null;
        if (rawInstCode && db.engine === 'PostgreSQL') {
          try {
            const institutionRows = await db.query('SELECT id FROM institutions WHERE LOWER(id)=LOWER($1) OR LOWER(code)=LOWER($1) LIMIT 1',[rawInstCode]);
            attemptedInstitutionId = institutionRows[0]?.id || null;
          } catch {}
        }
        await recordLoginSecurityAlert(req, rawIdentifier, attemptedInstitutionId, 'INVALID_USERNAME');
      })();
      res.status(401).json({ error: 'Invalid username, email, or password', code: 'INVALID_CREDENTIALS' });
      return;
    }

    const statusLower = String(targetUser.status || 'active').trim().toLowerCase();
    const roleLower = String(targetUser.role || '').trim().toLowerCase();

    if (Boolean(targetUser.is_deleted || targetUser.deleted_at)) {
      res.status(403).json({
        error: 'This account has been deactivated. Contact School Administration.',
        code: 'ACCOUNT_DEACTIVATED'
      });
      return;
    }

    if (statusLower === 'suspended') {
      res.status(403).json({
        error: 'This account has been suspended by School Administration. Access denied.',
        code: 'ACCOUNT_SUSPENDED'
      });
      return;
    }

    if (statusLower === 'deactivated' || statusLower === 'inactive') {
      res.status(403).json({
        error: 'This account has been deactivated. Contact School Administration.',
        code: 'ACCOUNT_DEACTIVATED'
      });
      return;
    }

    // School registration credentials are not usable until the mailbox owner follows
    // the single-use verification link. Keep this check before any legacy activation path.
    if (statusLower === 'pending email verification' || statusLower === 'email delivery failed') {
      res.status(403).json({
        error: 'Verify your registered email address using the link sent by TEQVERSE before signing in.',
        code: 'EMAIL_VERIFICATION_REQUIRED'
      });
      return;
    }

    // Email ownership and platform approval are separate gates. Verification alone
    // must never activate a newly registered school administrator account.
    if (statusLower === 'pending developer approval') {
      res.status(403).json({
        error: 'Your email is verified. Your school registration is awaiting TEQVERSE Developer approval.',
        code: 'DEVELOPER_APPROVAL_REQUIRED'
      });
      return;
    }

    // Check account status
    if (statusLower === 'pending activation') {
      // Pending accounts may only become usable through the emailed, single-use
      // activation link and explicit password setup. A temporary password must
      // never activate an account at login.
      res.status(403).json({
        error: 'Your account is not activated yet. Open the verification and password-setup link sent to your registered email, or ask your school administrator to resend it.',
        code: 'ACCOUNT_PENDING_ACTIVATION'
      });
      return;
    }

    if (targetUser.is_active === false) {
      res.status(403).json({
        error: 'This account has been deactivated. Contact School Administration.',
        code: 'ACCOUNT_DEACTIVATED'
      });
      return;
    }

    const isRootRecoveryAdmin =
      targetUser.id === 'usr-root-admin' ||
      (String(targetUser.username || '').trim().toLowerCase() === 'admin' &&
        String(targetUser.institution_id || targetUser.institutionId || '').trim() === 'inst-teqverse-main');

    const lockoutMinutes = Math.max(1, Number(process.env.ACCOUNT_LOCKOUT_MINUTES || 15) || 15);
    const lockoutWindowMs = lockoutMinutes * 60 * 1000;

    if (targetUser.is_locked && !isRootRecoveryAdmin) {
      const failedAttemptsCount = Number(targetUser.failed_attempts || 0);
      const rawLockRef = targetUser.updated_at || targetUser.last_login_at || targetUser.created_at;
      const lockedTimestampMs = rawLockRef ? new Date(rawLockRef).getTime() : NaN;
      const isAutoFailedAttemptLock = failedAttemptsCount >= 5;
      const elapsedLockMs = Number.isFinite(lockedTimestampMs) ? Date.now() - lockedTimestampMs : 0;
      const lockoutExpired = isAutoFailedAttemptLock && Number.isFinite(lockedTimestampMs) && elapsedLockMs >= lockoutWindowMs;

      if (!lockoutExpired) {
        if (isAutoFailedAttemptLock) {
          const remainingMinutes = Number.isFinite(lockedTimestampMs)
            ? Math.max(1, Math.ceil((lockoutWindowMs - Math.max(0, elapsedLockMs)) / 60000))
            : lockoutMinutes;
          res.status(403).json({
            error: `Account is temporarily locked due to excessive failed attempts. Try again in ${remainingMinutes} minute${remainingMinutes === 1 ? '' : 's'} or contact Super Admin.`,
            code: 'ACCOUNT_LOCKED',
            retryAfterMinutes: remainingMinutes
          });
          return;
        }
        res.status(403).json({
          error: 'Account is temporarily locked due to excessive failed attempts. Contact Super Admin.',
          code: 'ACCOUNT_LOCKED'
        });
        return;
      }
    }

    // Verify Password (non-blocking worker-thread verification with identical Scrypt/PBKDF2 strength)
    const storedInstitutionId = String(targetUser.institution_id || targetUser.institutionId || '').trim();
    const effectiveInstitutionId = storedInstitutionId || String(targetInstitution?.id || 'teqverse-platform');
    const isNullInstitutionPlatformUser = !storedInstitutionId && effectiveInstitutionId === 'teqverse-platform';
    const verifyStartMs = performance.now();
    const isValid = await verifyPasswordAsync(password, targetUser.password_salt, targetUser.password_hash);
    verifyMs = Number((performance.now() - verifyStartMs).toFixed(2));
    if (!isValid) {
      void recordLoginSecurityAlert(req, rawIdentifier, storedInstitutionId || null, 'INVALID_PASSWORD');
      targetUser.failed_attempts = (targetUser.failed_attempts || 0) + 1;
      if (targetUser.failed_attempts >= 5 && !isRootRecoveryAdmin) {
        targetUser.is_locked = true;
      } else if (isRootRecoveryAdmin) {
        targetUser.is_locked = false;
      }
      targetUser.updated_at = new Date().toISOString();

      const auditId = `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const eventType = targetUser.is_locked ? 'LOCKED' : 'LOGIN_FAILED';

      if (db.engine === 'PostgreSQL') {
        try {
          await db.withTransaction(async (client) => {
            if (isNullInstitutionPlatformUser) {
              await client.query(
                `UPDATE users SET failed_attempts = $1, is_locked = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND (institution_id IS NULL OR institution_id = '')`,
                [targetUser.failed_attempts, targetUser.is_locked, targetUser.id]
              );
            } else {
              await client.query(
                `UPDATE users SET failed_attempts = $1, is_locked = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND institution_id = $4`,
                [targetUser.failed_attempts, targetUser.is_locked, targetUser.id, effectiveInstitutionId]
              );
            }
            await client.query(
              `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
              [
                auditId,
                effectiveInstitutionId,
                targetUser.id,
                eventType,
                targetUser.id,
                String(targetUser.full_name || targetUser.username || 'User').slice(0, 128),
                String(targetUser.role || 'User').slice(0, 64),
                JSON.stringify({ reason: 'Incorrect password', failedAttempts: targetUser.failed_attempts }),
                String(getClientIp(req) || '').slice(0, 64)
              ]
            );
          }, effectiveInstitutionId);
        } catch (pgLockErr: any) {
          console.warn('[PostgreSQL Lockout Update Warning]:', pgLockErr.message);
        }
      } else if (state) {
        const localUsr = (state.users || []).find((u: any) => u.id === targetUser.id);
        if (localUsr) {
          localUsr.failed_attempts = targetUser.failed_attempts;
          localUsr.is_locked = targetUser.is_locked;
          localUsr.updated_at = targetUser.updated_at;
        }
        state.user_audit_events = state.user_audit_events || [];
        state.user_audit_events.push({
          id: auditId,
          institution_id: effectiveInstitutionId,
          user_id: targetUser.id,
          username: targetUser.username,
          event_type: eventType,
          actor_id: targetUser.id,
          actor_name: targetUser.full_name || targetUser.username || 'User',
          actor_role: targetUser.role,
          details: { reason: 'Incorrect password', failedAttempts: targetUser.failed_attempts },
          ip_address: getClientIp(req),
          timestamp: new Date().toISOString()
        });
        db.saveLocalState();
      }

      res.status(401).json({ error: 'Invalid username, email, or password', code: 'INVALID_CREDENTIALS' });
      return;
    }

    // Preserve existing password_hash and password_salt untouched on login.
    // Legacy PBKDF2 and Scrypt formats are verified natively without mutating stored credentials.
    const sessionStartMs = performance.now();
    const effectiveRole = resolveEffectiveUserRole(targetUser, effectiveInstitutionId);
    const displayFullName = targetUser.full_name || targetUser.username || 'User';
    const { token, sessionId, expiresAt } = generateToken({
      id: targetUser.id,
      institutionId: effectiveInstitutionId,
      username: targetUser.username,
      email: targetUser.email || '',
      fullName: displayFullName,
      role: effectiveRole
    });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const deviceInfo = String(req.headers['user-agent'] || 'Client Workstation').slice(0, 250);
    const clientIp = String(getClientIp(req) || '').slice(0, 64);
    const loginAuditId = `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    // Persist login state to PostgreSQL atomically in a single CTE statement inside tenant context
    if (db.engine === 'PostgreSQL') {
      try {
        await db.withTransaction(async (client) => {
          if (isNullInstitutionPlatformUser) {
            await client.query(
              `WITH updated_u AS (
                 UPDATE users
                    SET failed_attempts = 0, is_locked = FALSE, last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                  WHERE id = $1 AND (institution_id IS NULL OR institution_id = '')
                  RETURNING id
               )
               INSERT INTO user_sessions (id, user_id, institution_id, token_hash, device_info, ip_address, is_revoked, expires_at)
               VALUES ($2, $1, $3, $4, $5, $6, FALSE, $7)
               ON CONFLICT (id) DO NOTHING`,
              [targetUser.id, sessionId, effectiveInstitutionId, tokenHash, deviceInfo, clientIp, expiresAt.toISOString()]
            );
          } else {
            await client.query(
              `WITH updated_u AS (
                 UPDATE users
                    SET failed_attempts = 0, is_locked = FALSE, last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                  WHERE id = $1 AND institution_id = $3
                  RETURNING id
               )
               INSERT INTO user_sessions (id, user_id, institution_id, token_hash, device_info, ip_address, is_revoked, expires_at)
               VALUES ($2, $1, $3, $4, $5, $6, FALSE, $7)
               ON CONFLICT (id) DO NOTHING`,
              [targetUser.id, sessionId, effectiveInstitutionId, tokenHash, deviceInfo, clientIp, expiresAt.toISOString()]
            );
          }
        }, effectiveInstitutionId);
      } catch (pgLogErr: any) {
        console.error('[PostgreSQL Session Logging Failure]:', pgLogErr?.message || pgLogErr);
        res.status(503).json({
          error: 'Could not establish a secure session. Please retry.',
          code: 'AUTH_SESSION_PERSIST_FAILED'
        });
        return;
      }

      // Dispatch login audit event asynchronously after committing the session so
      // non-essential audit writes never add latency to the login response.
      void db.queryWithTenantContext(
        effectiveInstitutionId,
        `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1, $2, $3, 'LOGIN_SUCCESS', $4, $5, $6, $7, $8)`,
        [
          loginAuditId,
          effectiveInstitutionId,
          targetUser.id,
          targetUser.id,
          String(displayFullName).slice(0, 128),
          String(effectiveRole || 'User').slice(0, 64),
          JSON.stringify({ platform: deviceInfo }),
          clientIp
        ]
      ).catch((pgAuditErr: any) => {
        console.warn('[PostgreSQL Login Audit Warning]:', pgAuditErr?.message || pgAuditErr);
      });
    } else if (state) {
      // LocalPersistence mode only: never touch disk JSON during PostgreSQL production logins
      targetUser.failed_attempts = 0;
      targetUser.last_login_at = new Date().toISOString();
      const localUsr = (state.users || []).find((u: any) => u.id === targetUser.id);
      if (localUsr) {
        localUsr.failed_attempts = 0;
        localUsr.is_locked = false;
        localUsr.last_login_at = targetUser.last_login_at;
      }

      state.user_sessions = state.user_sessions || [];
      state.user_sessions.push({
        id: sessionId,
        user_id: targetUser.id,
        institution_id: effectiveInstitutionId,
        token_hash: tokenHash,
        device_info: deviceInfo,
        ip_address: clientIp,
        is_revoked: false,
        expires_at: expiresAt.toISOString(),
        created_at: new Date().toISOString()
      });

      state.user_audit_events = state.user_audit_events || [];
      state.user_audit_events.push({
        id: loginAuditId,
        institution_id: effectiveInstitutionId,
        user_id: targetUser.id,
        username: targetUser.username,
        event_type: 'LOGIN_SUCCESS',
        actor_id: targetUser.id,
        actor_name: targetUser.full_name,
        actor_role: effectiveRole,
        details: { platform: deviceInfo },
        ip_address: clientIp,
        timestamp: new Date().toISOString()
      });

      db.saveLocalState();
    }

    sessionMs = Number((performance.now() - sessionStartMs).toFixed(2));
    const totalMs = Number((performance.now() - loginStartMs).toFixed(2));
    res.setHeader('Server-Timing', `lookup;dur=${lookupMs}, verify;dur=${verifyMs}, session;dur=${sessionMs}, total;dur=${totalMs}`);
    res.setHeader('Set-Cookie', buildAuthCookieHeader(req, token, 86400));

    res.json({
      success: true,
      token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: targetUser.id,
        username: targetUser.username,
        email: targetUser.email,
        fullName: targetUser.full_name,
        role: effectiveRole,
        designation: targetUser.designation,
        institutionId: effectiveInstitutionId,
        institutionName: targetInstitution?.name,
        institutionCode: targetInstitution?.code,
        academicYear: targetInstitution?.academic_year,
        // Optional explicit student linkage is returned only when provisioned by the school.
        linkedEntityId: targetUser.linked_entity_id || targetUser.linkedEntityId || null,
        studentId: targetUser.student_id || targetUser.studentId || null,
        linkedStudentIds: targetUser.linked_student_ids || targetUser.linkedStudentIds || targetUser.student_ids || targetUser.studentIds || [],
        mustChangePassword: Boolean(targetUser.must_change_password)
      }
    });
  } catch (err: any) {
    console.error('[Auth Error]:', err);
    res.status(500).json({ error: 'Internal authentication server failure', message: err.message });
  }
});

// 2. ONE-TIME ACTIVATION ENDPOINT (For Pending Activation Users — supports optional customUsername)
router.post('/activate', async (req: Request, res: Response): Promise<void> => {
  const { token, newPassword, securityPhrases, customUsername } = req.body || {};

  if (!token || !newPassword) {
    res.status(400).json({ error: 'Activation token and new private password are required', code: 'MISSING_DATA' });
    return;
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters long', code: 'WEAK_PASSWORD' });
    return;
  }

  try {
    const state = db.engine === 'PostgreSQL' ? null : db.getLocalState();
    let user: any = null;

    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `SELECT * FROM users WHERE activation_token = $1 LIMIT 1`,
        [token.trim()]
      );
      if (rows.length > 0) user = rows[0];
    } else if (state) {
      user = state.users.find((u: any) => u.activation_token === token.trim());
    }

    if (!user) {
      res.status(400).json({ error: 'Invalid or already used activation token.', code: 'INVALID_ACTIVATION_TOKEN' });
      return;
    }

    // Check expiry
    if (user.activation_expires_at && new Date(user.activation_expires_at) < new Date()) {
      res.status(400).json({ error: 'Activation token has expired. Please request a new activation link from Admin.', code: 'EXPIRED_ACTIVATION_TOKEN' });
      return;
    }

    // Optional custom username selection during first-login activation
    let finalUsername = String(user.username || '').trim();
    if (customUsername && String(customUsername).trim()) {
      const rawCustom = String(customUsername).trim();
      if (/^\d{12}$/.test(rawCustom.replace(/[\s-]/g, ''))) {
        res.status(400).json({
          error: 'Aadhaar numbers cannot be used as a login username. Choose a unique custom username.',
          code: 'AADHAAR_NOT_ALLOWED_AS_USERNAME'
        });
        return;
      }
      const check = validateUsername(rawCustom);
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Invalid custom username format.', code: 'INVALID_USERNAME_FORMAT' });
        return;
      }
      const normalizedCustom = check.normalized;
      let taken = false;
      if (db.engine === 'PostgreSQL') {
        const dupRows = await db.query(
          `SELECT id FROM users WHERE LOWER(TRIM(username)) = LOWER($1) AND id <> $2 LIMIT 1`,
          [normalizedCustom, user.id]
        );
        taken = dupRows.length > 0;
      } else if (state) {
        taken = (state.users || []).some(
          (u: any) => String(u.id) !== String(user.id) && String(u.username || '').trim().toLowerCase() === normalizedCustom.toLowerCase()
        );
      }
      if (taken) {
        res.status(409).json({ error: 'This username is already taken. Please choose a different unique username.', code: 'USERNAME_TAKEN' });
        return;
      }
      finalUsername = normalizedCustom;
    }

    // Hash password with unique salt
    const { salt, hash } = hashPassword(newPassword);

    user.username = finalUsername;
    user.password_salt = salt;
    user.password_hash = hash;
    user.status = 'Active';
    user.is_active = true;
    user.is_locked = false;
    user.failed_attempts = 0;
    user.activation_token = null; // Single-use guarantee
    user.activation_expires_at = null;
    user.last_password_reset = new Date().toISOString();
    user.updated_at = new Date().toISOString();

    if (securityPhrases) {
      user.security_phrases = securityPhrases;
    }

    const effectiveRole = resolveEffectiveUserRole(user, user.institution_id);
    // Automatically issue authenticated session token
    const { token: sessionToken, sessionId, expiresAt } = generateToken({
      id: user.id,
      institutionId: user.institution_id,
      username: finalUsername,
      email: user.email || '',
      fullName: user.full_name,
      role: effectiveRole
    });
    const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    if (db.engine === 'PostgreSQL') {
      try {
        await db.withTransaction(async (client) => {
          await client.query(
            `UPDATE users
             SET username = $1, password_salt = $2, password_hash = $3, status = 'Active', is_active = TRUE, is_locked = FALSE, failed_attempts = 0, activation_token = NULL, activation_expires_at = NULL, last_password_reset = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE id = $4 AND institution_id = $5`,
            [finalUsername, salt, hash, user.id, user.institution_id]
          );
          await client.query(
            `INSERT INTO user_sessions (id, user_id, institution_id, token_hash, device_info, ip_address, is_revoked, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)
             ON CONFLICT (id) DO NOTHING`,
            [
              sessionId,
              user.id,
              user.institution_id,
              sessionTokenHash,
              req.headers['user-agent'] || 'Client Workstation',
              getClientIp(req),
              expiresAt.toISOString()
            ]
          );
        }, user.institution_id);
      } catch (sessionError: any) {
        console.error('[Activation Session Persistence Failure]:', sessionError?.message || sessionError);
        res.status(503).json({
          error: 'Could not activate account and establish a secure session. Please retry.',
          code: 'AUTH_SESSION_PERSIST_FAILED'
        });
        return;
      }
    } else if (state) {
      state.user_audit_events.push({
        id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        institution_id: user.institution_id,
        user_id: user.id,
        username: finalUsername,
        event_type: 'ACTIVATED',
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: effectiveRole,
        details: { activationMethod: 'One-Time Cryptographic Token', customUsernameSet: Boolean(customUsername) },
        ip_address: getClientIp(req),
        timestamp: new Date().toISOString()
      });

      state.user_sessions.push({
        id: sessionId,
        user_id: user.id,
        institution_id: user.institution_id,
        token_hash: sessionTokenHash,
        device_info: req.headers['user-agent'] || 'Client Workstation',
        ip_address: getClientIp(req),
        is_revoked: false,
        expires_at: expiresAt.toISOString(),
        created_at: new Date().toISOString()
      });

      db.saveLocalState();
    }

    res.setHeader('Set-Cookie', buildAuthCookieHeader(req, sessionToken, 86400));

    res.json({
      success: true,
      message: 'Account activated successfully. Welcome to TEQVERSE School Management!',
      token: sessionToken,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        username: finalUsername,
        email: user.email,
        fullName: user.full_name,
        role: effectiveRole,
        institutionId: user.institution_id
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Activation failure', message: err.message });
  }
});

// 2B. AUTHENTICATED CUSTOM USERNAME CHANGE (Preserves permanent user.id and all student/parent/staff/ERP links)
router.put('/username', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const actor = req.user!;
  const rawNewUsername = String(req.body?.newUsername || req.body?.username || '').trim();
  if (!rawNewUsername) {
    res.status(400).json({ error: 'A new username is required.', code: 'MISSING_USERNAME' });
    return;
  }

  // Never allow Aadhaar number as a login username
  if (/^\d{12}$/.test(rawNewUsername.replace(/[\s-]/g, ''))) {
    res.status(400).json({
      error: 'Aadhaar numbers cannot be used as a login username. Please choose a unique custom username.',
      code: 'AADHAAR_NOT_ALLOWED_AS_USERNAME'
    });
    return;
  }

  const check = validateUsername(rawNewUsername);
  if (!check.valid) {
    res.status(400).json({ error: check.error || 'Invalid username format.', code: 'INVALID_USERNAME_FORMAT' });
    return;
  }
  const normalizedUsername = check.normalized;

  try {
    const oldUsername = actor.username;
    if (db.engine === 'PostgreSQL') {
      const taken = await db.query(
        `SELECT id FROM users WHERE LOWER(TRIM(username)) = LOWER($1) AND id <> $2 LIMIT 1`,
        [normalizedUsername, actor.id]
      );
      if (taken.length > 0) {
        res.status(409).json({ error: 'This username is already taken. Please choose another.', code: 'USERNAME_TAKEN' });
        return;
      }

      await db.withTransaction(async (client) => {
        await client.query(
          `UPDATE users SET username = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND institution_id = $3`,
          [normalizedUsername, actor.id, actor.institutionId]
        );
        await client.query(
          `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
           VALUES ($1, $2, $3, 'USERNAME_CHANGED', $4, $5, $6, $7, $8)`,
          [
            `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            actor.institutionId,
            actor.id,
            actor.id,
            actor.fullName,
            actor.role,
            JSON.stringify({ previousUsername: oldUsername, newUsername: normalizedUsername }),
            String(getClientIp(req) || '').slice(0, 64)
          ]
        );
      }, actor.institutionId);
    } else {
      const state = db.getLocalState();
      const taken = (state.users || []).some(
        (u: any) => String(u.id) !== String(actor.id) && String(u.username || '').trim().toLowerCase() === normalizedUsername.toLowerCase()
      );
      if (taken) {
        res.status(409).json({ error: 'This username is already taken. Please choose another.', code: 'USERNAME_TAKEN' });
        return;
      }
      const target = (state.users || []).find((u: any) => String(u.id) === String(actor.id));
      if (!target) {
        res.status(404).json({ error: 'User account not found.', code: 'USER_NOT_FOUND' });
        return;
      }
      target.username = normalizedUsername;
      target.updated_at = new Date().toISOString();
      state.user_audit_events = state.user_audit_events || [];
      state.user_audit_events.push({
        id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        institution_id: actor.institutionId,
        user_id: actor.id,
        username: normalizedUsername,
        event_type: 'USERNAME_CHANGED',
        actor_id: actor.id,
        actor_name: actor.fullName,
        actor_role: actor.role,
        details: { previousUsername: oldUsername, newUsername: normalizedUsername },
        ip_address: getClientIp(req),
        timestamp: new Date().toISOString()
      });
      db.saveLocalState();
    }

    res.json({
      success: true,
      userId: actor.id,
      previousUsername: oldUsername,
      username: normalizedUsername,
      message: 'Username updated successfully. All student, parent, and institutional records remain linked.'
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Could not update username.', message: err?.message });
  }
});

// 3. PASSWORD RESET REQUEST
router.post('/reset-password/request', async (req: Request, res: Response): Promise<void> => {
  const { usernameOrEmail } = req.body || {};

  if (!usernameOrEmail || typeof usernameOrEmail !== 'string') {
    res.status(400).json({ error: 'Username, mobile number, or registered email is required', code: 'MISSING_FIELD' });
    return;
  }

  try {
    const state = db.getLocalState();
    const lower = usernameOrEmail.toLowerCase().trim();
    const phoneDigits = normalizeMobileNumber(usernameOrEmail)?.slice(-10) || '';
    let user: any = null;

    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `SELECT * FROM users
         WHERE LOWER(username) = LOWER($1)
            OR (email IS NOT NULL AND email <> '' AND LOWER(email) = LOWER($1))
            OR ($2 <> '' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE '%' || $2)
         LIMIT 1`,
        [lower, phoneDigits]
      );
      if (rows.length > 0) user = rows[0];
    }

    if (!user) {
      user = state.users.find((u: any) => {
        const mUser = u.username && u.username.toLowerCase() === lower;
        const mEmail = u.email && u.email.toLowerCase() === lower;
        const uPhone = normalizeMobileNumber(u.phone || '');
        const mPhone = Boolean(phoneDigits && uPhone && uPhone.endsWith(phoneDigits));
        return mUser || mEmail || mPhone;
      });
    }

    if (!user) {
      // Safe response to prevent account enumeration
      res.json({
        success: true,
        message: 'If the provided account exists, a secure password reset token has been registered.'
      });
      return;
    }

    const resetToken = `rst-${crypto.randomBytes(24).toString('hex')}`;
    const resetExpiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); // 2 hours validity

    if (db.engine === 'PostgreSQL') {
      await db.query(
        `UPDATE users SET reset_token = $1, reset_expires_at = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
        [resetToken, resetExpiresAt, user.id]
      );
    }

    const localUser = state.users.find((u: any) => u.id === user.id);
    if (localUser) {
      localUser.reset_token = resetToken;
      localUser.reset_expires_at = resetExpiresAt;
      localUser.updated_at = new Date().toISOString();
    }

    state.user_audit_events.push({
      id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      institution_id: user.institution_id,
      user_id: user.id,
      username: user.username,
      event_type: 'PASSWORD_RESET_REQUESTED',
      actor_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      details: { expiresAt: resetExpiresAt },
      ip_address: getClientIp(req),
      timestamp: new Date().toISOString()
    });

    db.saveLocalState();

    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL;
    const publicAppUrl = (process.env.PUBLIC_APP_URL || process.env.PUBLIC_APP_ORIGIN || APP_VERSION.productionOrigin || 'https://teqverse.in').replace(/\/$/, '');
    if (user.email && resendKey && fromEmail) {
      const resetUrl = `${publicAppUrl}/?reset=${encodeURIComponent(resetToken)}`;
      const safeName = String(user.full_name || user.username || 'there').replace(/[&<>"]/g, '');
      const mail = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: fromEmail,
          to: [user.email],
          subject: 'Reset your TEQVERSE password',
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033"><h2>Password reset request</h2><p>Hello ${safeName},</p><p>We received a request to reset your TEQVERSE password.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Reset Password</a></p><p>This secure link expires in 2 hours and can only be used once. If you did not request this, ignore this email.</p></div>`
        })
      });
      if (!mail.ok) {
        const detail = await mail.text().catch(() => '');
        console.error('[Password Reset Email] Resend failed:', mail.status, detail.slice(0, 300));
        res.status(503).json({ error: 'Password reset email could not be sent. Please try again later.', code: 'RESET_EMAIL_FAILED' });
        return;
      }
    } else {
      console.warn('[Password Reset Email] Email unavailable or Resend is not configured for account:', user.id);
    }

    // Never expose reset tokens in API responses. Keep account-enumeration-safe messaging.
    res.json({
      success: true,
      message: 'If the provided account exists and has a registered email, a password reset link has been sent.',
      expiresInSeconds: 7200
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Password reset request failed', message: err.message });
  }
});

// 4. PASSWORD RESET CONFIRMATION
router.post('/reset-password/confirm', async (req: Request, res: Response): Promise<void> => {
  const { resetToken, newPassword } = req.body || {};

  if (!resetToken || !newPassword) {
    res.status(400).json({ error: 'Reset token and new password are required', code: 'MISSING_DATA' });
    return;
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long', code: 'WEAK_PASSWORD' });
    return;
  }

  try {
    const state = db.getLocalState();
    let user: any = null;

    if (db.engine === 'PostgreSQL') {
      const rows = await db.query('SELECT * FROM users WHERE reset_token = $1 LIMIT 1', [resetToken.trim()]);
      if (rows.length > 0) user = rows[0];
    }
    if (!user) {
      user = state.users.find((u: any) => u.reset_token === resetToken.trim());
    }

    if (!user) {
      res.status(400).json({ error: 'Invalid or already used password reset token', code: 'INVALID_RESET_TOKEN' });
      return;
    }

    if (user.reset_expires_at && new Date(user.reset_expires_at) < new Date()) {
      res.status(400).json({ error: 'Password reset token has expired. Please request a new token.', code: 'EXPIRED_RESET_TOKEN' });
      return;
    }

    const { salt, hash } = hashPassword(newPassword);

    if (db.engine === 'PostgreSQL') {
      await db.withTransaction(async (client) => {
        await client.query(
          `UPDATE users
           SET password_salt = $1, password_hash = $2, reset_token = NULL, reset_expires_at = NULL,
               is_locked = FALSE, failed_attempts = 0, last_password_reset = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3 AND institution_id = $4`,
          [salt, hash, user.id, user.institution_id]
        );
        await client.query(
          'UPDATE user_sessions SET is_revoked = TRUE WHERE user_id = $1 AND institution_id = $2',
          [user.id, user.institution_id]
        );
      }, user.institution_id);
    }

    const localUser = state.users.find((u: any) => u.id === user.id) || user;
    localUser.password_salt = salt;
    localUser.password_hash = hash;
    localUser.reset_token = null; // Single-use guarantee
    localUser.reset_expires_at = null;
    localUser.is_locked = false;
    localUser.failed_attempts = 0;
    localUser.last_password_reset = new Date().toISOString();
    localUser.updated_at = new Date().toISOString();

    // Revoke all existing sessions for this user across all devices
    state.user_sessions.forEach((s: any) => {
      if (s.user_id === user.id) {
        s.is_revoked = true;
      }
    });

    state.user_audit_events.push({
      id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      institution_id: user.institution_id,
      user_id: user.id,
      username: user.username,
      event_type: 'PASSWORD_RESET_COMPLETED',
      actor_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      details: { sessionsRevoked: true },
      ip_address: getClientIp(req),
      timestamp: new Date().toISOString()
    });

    db.saveLocalState();

    res.json({
      success: true,
      message: 'Password reset successfully. All active sessions have been revoked. Please sign in with your new password.'
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Password reset confirmation error', message: err.message });
  }
});

// 5. LOGOUT ENDPOINT (REVOKES ACTIVE SESSION)
router.post('/logout', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && /^Bearer\s+/i.test(authHeader.trim())
      ? authHeader.trim().replace(/^Bearer\s+/i, '').trim()
      : null;
    const token = bearerToken || readAuthCookieToken(req.headers.cookie);
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      if (db.engine === 'PostgreSQL') {
        await db.queryWithTenantContext(
          req.user!.institutionId,
          'UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND user_id = $2 AND institution_id = $3',
          [tokenHash, req.user!.id, req.user!.institutionId]
        );
      } else {
        const state = db.getLocalState();
        const session = state.user_sessions.find((s: any) => s.token_hash === tokenHash);
        if (session) {
          session.is_revoked = true;
          db.saveLocalState();
        }
      }
    }

    res.setHeader('Set-Cookie', buildAuthCookieHeader(req, '', 0));
    res.json({ success: true, message: 'Logged out successfully, session revoked' });
  } catch (err: any) {
    res.status(500).json({ error: 'Logout error', message: err.message });
  }
});

// 6. CURRENT USER & VALIDATE SESSION
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  let institution: { id: string; name?: string; code?: string; academicYear?: string } | null = null;
  try {
    if (req.user?.institutionId) {
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query(
          'SELECT id, name, code, academic_year FROM institutions WHERE id = $1 LIMIT 1',
          [req.user.institutionId]
        );
        if (rows[0]) {
          institution = {
            id: rows[0].id,
            name: rows[0].name,
            code: rows[0].code,
            academicYear: rows[0].academic_year
          };
        }
      } else {
        const state = db.getLocalState();
        const inst = (state.institutions || []).find((i: any) => i.id === req.user!.institutionId);
        if (inst) {
          institution = {
            id: inst.id,
            name: inst.name,
            code: inst.code,
            academicYear: inst.academic_year || inst.academicYear
          };
        }
      }
    }
  } catch (err: any) {
    console.warn('[Auth /me] Institution metadata lookup warning:', err?.message || err);
  }

  if (
    !institution &&
    req.user?.institutionId === 'teqverse-platform' &&
    ['developer', 'platform owner'].includes(String(req.user?.role || '').trim().toLowerCase())
  ) {
    institution = {
      id: 'teqverse-platform',
      name: 'TEQVERSE Platform',
      code: 'TEQVERSE-PLATFORM',
      academicYear: '2026-2027'
    };
  }

  const { _resolvedPermissions: _internalPerms, ...publicUser } = (req.user || {}) as any;

  res.json({
    authenticated: true,
    user: {
      ...publicUser,
      mustChangePassword: Boolean((req.user as any)?.mustChangePassword ?? (req.user as any)?.must_change_password),
      institutionName: institution?.name ?? req.user?.institutionName,
      institutionCode: institution?.code ?? req.user?.institutionCode,
      academicYear: institution?.academicYear ?? req.user?.academicYear
    },
    ...(institution ? { institution } : {})
  });
});


/**
 * Authenticated device heartbeat. A heartbeat is bound to the verified tenant,
 * user and server-issued session; clients cannot submit another user's identity.
 */
router.post('/presence/heartbeat', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (db.engine !== 'PostgreSQL') {
      res.status(503).json({ success:false, error:'Live presence requires the authoritative PostgreSQL database.', code:'PRESENCE_STORAGE_UNAVAILABLE' });
      return;
    }
    await db.query(`CREATE TABLE IF NOT EXISTS user_presence_heartbeats (
      institution_id varchar(128) NOT NULL,
      user_id varchar(128) NOT NULL,
      session_id varchar(128) NOT NULL,
      client_type varchar(24) NOT NULL DEFAULT 'web',
      last_seen_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (institution_id, user_id, session_id)
    )`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_user_presence_tenant_seen
      ON user_presence_heartbeats(institution_id, last_seen_at DESC)`);
    const clientType = ['web','android','windows','ios'].includes(String(req.body?.clientType||'').toLowerCase())
      ? String(req.body.clientType).toLowerCase() : 'web';
    const rows = await db.queryWithTenantContext(
      req.user!.institutionId,
      `INSERT INTO user_presence_heartbeats(institution_id,user_id,session_id,client_type,last_seen_at)
       SELECT $1,$2,$3,$4,CURRENT_TIMESTAMP
       WHERE EXISTS (
         SELECT 1 FROM user_sessions us
          WHERE us.institution_id=$1 AND us.user_id=$2 AND us.id=$3
            AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP
       )
       ON CONFLICT(institution_id,user_id,session_id)
       DO UPDATE SET client_type=EXCLUDED.client_type,last_seen_at=CURRENT_TIMESTAMP
       RETURNING last_seen_at`,
      [req.user!.institutionId,req.user!.id,req.user!.sessionId,clientType]
    );
    if (!rows.length) {
      res.status(401).json({ success:false, error:'The authenticated session is no longer active.', code:'SESSION_REVOKED' });
      return;
    }
    res.json({ success:true, lastSeenAt:rows[0].last_seen_at, intervalSeconds:60 });
  } catch (error:any) {
    console.error('[Presence Heartbeat]',error?.message||error);
    res.status(503).json({ success:false,error:'Presence service temporarily unavailable.',code:'PRESENCE_HEARTBEAT_FAILED' });
  }
});

export default router;
