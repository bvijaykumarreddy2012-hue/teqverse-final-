import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';

export interface AuthenticatedUser {
  id: string;
  institutionId: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
  sessionId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

const JWT_SECRET = process.env.JWT_SECRET || 'TEQVERSE_ENTERPRISE_ERP_OFFLINE_SECRET_KEY_2026';

// 1. Password Hashing & Salt Verification (scrypt with PBKDF2-SHA512 backward compatibility)
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString('hex');
  return { salt, hash: `scrypt$${derivedKey}` };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  if (!password || !salt || !storedHash) return false;
  try {
    if (storedHash.startsWith('scrypt$')) {
      const hexHash = storedHash.slice(7);
      const derivedKey = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS);
      const storedBuf = Buffer.from(hexHash, 'hex');
      if (derivedKey.length !== storedBuf.length) return false;
      return crypto.timingSafeEqual(derivedKey, storedBuf);
    }
    // Legacy PBKDF2-SHA512 fallback for pre-existing records
    const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512');
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (hash.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(hash, storedBuf);
  } catch {
    return false;
  }
}

// 2. Cryptographic Session Token Generation & Verification
export function generateToken(payload: { id: string; institutionId: string; username: string; email: string; fullName: string; role: string }): { token: string; sessionId: string; expiresAt: Date } {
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

// 3. Authentication Middleware
export async function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = (req.headers.authorization || req.headers.Authorization) as string | undefined;
  const authorizationHeaderPresent = Boolean(authHeader && authHeader.trim().length > 0);
  let token: string | null = null;

  if (authHeader && /^Bearer\s+/i.test(authHeader.trim())) {
    token = authHeader.trim().replace(/^Bearer\s+/i, '').trim();
  } else if (typeof req.headers['x-access-token'] === 'string') {
    token = req.headers['x-access-token'].trim();
  } else if (typeof req.query.token === 'string') {
    token = req.query.token.trim();
  } else if ((req as any).cookies?.teqverse_auth_token) {
    token = (req as any).cookies.teqverse_auth_token;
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

  // Check if session is revoked in DB or local store
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const state = db.getLocalState();
  const localSession = state.user_sessions.find((s: any) => s.token_hash === tokenHash);
  if (localSession && localSession.is_revoked) {
    res.status(401).json({
      error: 'Session Revoked',
      code: 'SESSION_REVOKED',
      diagnostics: { authorizationHeaderPresent, tokenPresent }
    });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT is_revoked FROM user_sessions WHERE token_hash = $1', [tokenHash]);
      if (rows.length > 0 && rows[0].is_revoked) {
        res.status(401).json({
          error: 'Session Revoked',
          code: 'SESSION_REVOKED',
          diagnostics: { authorizationHeaderPresent, tokenPresent }
        });
        return;
      }
    } catch {
      // Non-blocking fallback
    }
  }

  // Verify user status in DB / local state
  let dbUser: any = null;
  if (db.engine === 'PostgreSQL') {
    try {
      const uRows = await db.query('SELECT status, is_locked, permissions FROM users WHERE id = $1', [payload.id]);
      if (uRows.length > 0) dbUser = uRows[0];
    } catch {
      // Fallback to local state
    }
  }
  if (!dbUser) {
    dbUser = state.users.find((u: any) => u.id === payload.id);
  }

  if (dbUser) {
    if (dbUser.status === 'Suspended') {
      res.status(403).json({ error: 'Account has been suspended by School Administration', code: 'ACCOUNT_SUSPENDED' });
      return;
    }
    if (dbUser.status === 'Deactivated' || dbUser.status === 'Inactive') {
      res.status(403).json({ error: 'Account has been deactivated', code: 'ACCOUNT_DEACTIVATED' });
      return;
    }
    if (dbUser.status === 'Pending Activation') {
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
    username: payload.username,
    email: payload.email,
    fullName: payload.fullName,
    role: payload.role,
    sessionId: payload.sessionId
  };

  next();
}

// 4. Role-Based Access Control (RBAC) Guard
export function requireRole(...allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication Required', code: 'AUTH_REQUIRED' });
      return;
    }

    // Super Admin and Admin have universal access
    if (req.user.role === 'Super Admin' || req.user.role === 'Admin') {
      next();
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access Denied: Role '${req.user.role}' is not authorized to access this resource`,
        code: 'FORBIDDEN_ROLE',
        allowedRoles
      });
      return;
    }

    next();
  };
}

// 5. Granular Action-Level Module Permission Guard
export function requirePermission(moduleKey: string, action: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' | 'print' = 'view') {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication Required', code: 'AUTH_REQUIRED' });
      return;
    }

    // Super Admin and Admin have full permissions by default
    if (req.user.role === 'Super Admin' || req.user.role === 'Admin') {
      next();
      return;
    }

    const state = db.getLocalState();
    let userPermissions: any[] = [];

    // 1. Fetch user explicit permissions
    const user = state.users.find((u: any) => u.id === req.user!.id);
    if (user && Array.isArray(user.permissions) && user.permissions.length > 0) {
      userPermissions = user.permissions;
    } else {
      // 2. Fetch role default permissions
      const roleDef = state.roles.find((r: any) => r.name === req.user!.role && (!r.institution_id || r.institution_id === req.user!.institutionId));
      if (roleDef && Array.isArray(roleDef.permissions)) {
        userPermissions = roleDef.permissions;
      }
    }

    // Standard role defaults for baseline ERP operations
    const defaultRolePerms: Record<string, Record<string, string[]>> = {
      'Principal': {
        dashboard: ['view', 'print', 'export'],
        students: ['view', 'create', 'edit', 'print', 'export'],
        attendance: ['view', 'create', 'edit', 'approve', 'print', 'export'],
        fees: ['view', 'print', 'export'],
        exams: ['view', 'create', 'edit', 'approve', 'print', 'export'],
        staff: ['view', 'print', 'export']
      },
      'Cashier': {
        fees: ['view', 'create', 'edit', 'print', 'export'],
        students: ['view', 'print'],
        dashboard: ['view']
      },
      'Accountant': {
        fees: ['view', 'create', 'edit', 'print', 'export'],
        students: ['view', 'print'],
        dashboard: ['view']
      },
      'Teacher': {
        attendance: ['view', 'create', 'edit', 'print'],
        exams: ['view', 'create', 'edit', 'print'],
        students: ['view', 'print'],
        dashboard: ['view']
      },
      'Staff': {
        attendance: ['view'],
        dashboard: ['view']
      },
      'Student': {
        dashboard: ['view'],
        attendance: ['view'],
        exams: ['view', 'print'],
        fees: ['view', 'print']
      },
      'Parent': {
        dashboard: ['view'],
        attendance: ['view'],
        exams: ['view', 'print'],
        fees: ['view', 'print']
      }
    };

    const modPerm = userPermissions.find((p: any) => p.module === moduleKey);
    let isAllowed = false;

    if (modPerm) {
      isAllowed = Boolean(modPerm[action]);
    } else {
      const rolePerms = defaultRolePerms[req.user.role];
      if (rolePerms && rolePerms[moduleKey] && rolePerms[moduleKey].includes(action)) {
        isAllowed = true;
      }
    }

    if (!isAllowed) {
      res.status(403).json({
        error: `Permission Denied: User with role '${req.user.role}' lacks '${action}' permission for module '${moduleKey}'`,
        code: 'FORBIDDEN_ACTION',
        module: moduleKey,
        action
      });
      return;
    }

    next();
  };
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
