import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest, hashPassword, requireRole } from '../middleware/auth';
import { getClientIp } from '../utils/clientIp';
import { validateUsername, normalizeMobileNumber } from '../../src/utils/usernameValidation';
import { createInAppNotification } from './serviceRequestRoutes';

const router = Router();

export function generateSecureTempPassword(): string {
  return `Teq@${crypto.randomInt(100000, 999999)}!`;
}

export async function sendAccountActivationEmail(params: {
  email?: string;
  fullName: string;
  username: string;
  role: string;
  institutionId: string;
  activationToken: string;
  expiryHours?: number;
}): Promise<{ sent: boolean; reason?: string }> {
  const email = String(params.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { sent: false, reason: 'MISSING_OR_INVALID_EMAIL' };
  }
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!resendKey || !fromEmail) {
    console.error('[Account Invitation] RESEND_API_KEY or RESEND_FROM_EMAIL is not configured.');
    return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
  }
  const baseUrl = (process.env.PUBLIC_APP_URL || 'https://teqverse.in').replace(/\/$/, '');
  const activationUrl = `${baseUrl}/?activate=${encodeURIComponent(params.activationToken)}`;
  const safe = (value: string) => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] || ''));
  const schoolRows = db.engine === 'PostgreSQL'
    ? await db.query('SELECT name FROM institutions WHERE id = $1 LIMIT 1', [params.institutionId]).catch(() => [])
    : [];
  const school = String(schoolRows[0]?.name ||
    (db.getLocalState().institutions || []).find((item: any) => String(item.id) === String(params.institutionId))?.name ||
    'Your TEQVERSE School').trim();
  const expiryHours = Math.max(1, Number(params.expiryHours || 48));
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: `Set up your ${params.role} account — ${school}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033"><h2>Welcome to ${safe(school)}</h2><p>Hello ${safe(params.fullName)},</p><p>Your ${safe(params.role)} account has been created.</p><p><b>Username:</b> ${safe(params.username)}</p><p>Verify this email and set your password using the secure one-time link below.</p><p><a href="${activationUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Verify email &amp; set password</a></p><p>This link expires in ${expiryHours} hours and can be used only once. If you were not expecting this account, contact your school administrator.</p></div>`
      })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('[Account Invitation] Resend failed:', response.status, detail.slice(0, 300));
      return { sent: false, reason: 'EMAIL_DELIVERY_FAILED' };
    }
    return { sent: true };
  } catch (error: any) {
    console.error('[Account Invitation] Resend request failed:', error?.message || 'Network error');
    return { sent: false, reason: 'EMAIL_DELIVERY_FAILED' };
  }
}

export function generateUniqueUsername(institutionId: string, role: string, baseName?: string): string {
  const prefix = role ? role.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 3) : 'usr';
  const namePart = baseName
    ? baseName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)
    : (institutionId || 'inst').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  const rand = crypto.randomInt(1000, 9999);
  const candidate = `${prefix}.${namePart || 'user'}.${rand}`;
  const check = validateUsername(candidate);
  return check.valid ? check.normalized : `usr.${rand}`;
}

export async function provisionOrLinkParentAccount(params: {
  institutionId: string;
  studentId: string;
  studentName?: string;
  parentName?: string;
  parentPhone?: string;
  parentEmail?: string;
  requireActivation?: boolean;
  expiryHours?: number;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  ipAddress?: string;
}): Promise<{
  userId: string;
  username: string;
  linkedStudentIds: string[];
  invitationSent?: boolean;
  invitationStatus?: string;
  createdNew: boolean;
  existingAccountLinked?: boolean;
} | null> {
  const { institutionId, studentId, parentName, parentPhone, parentEmail, actorId } = params;
  const cleanPhone = normalizeMobileNumber(parentPhone || '');
  const cleanEmail = (parentEmail || '').trim().toLowerCase();
  const cleanStudentId = String(studentId || '').trim();

  if (!institutionId || !cleanStudentId || (!cleanPhone && !cleanEmail)) return null;

  const fullName = (parentName || 'Parent Guardian').trim();
  const expiryHours = Math.max(1, Math.min(168, Number(params.expiryHours || 48)));
  const now = new Date();
  const activationToken = `act-${crypto.randomBytes(16).toString('hex')}`;
  const newUserId = `usr-par-${crypto.randomUUID()}`;
  const username = generateUniqueUsername(institutionId, 'Parent', fullName);
  const tempPassword = generateSecureTempPassword();
  const { salt, hash } = hashPassword(tempPassword);
  const expiresAt = new Date(now.getTime() + expiryHours * 60 * 60 * 1000).toISOString();

  let account: { userId: string; username: string; linkedStudentIds: string[]; createdNew: boolean } | null = null;

  if (db.engine === 'PostgreSQL') {
    // Serialize parent identity resolution within a school. This prevents two
    // simultaneous sibling admissions from creating two accounts for the same guardian.
    account = await db.withTransaction(async (client: any) => {
      // Lock both supplied identifiers in deterministic order. A request with
      // phone+email and a concurrent request with email-only must serialize too.
      const identityLocks = [cleanPhone && `phone:${cleanPhone}`, cleanEmail && `email:${cleanEmail}`]
        .filter(Boolean)
        .map((key: string) => `${institutionId}:parent:${key}`)
        .sort();
      for (const identityLock of identityLocks) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [identityLock]);
      }

      // Filter in PostgreSQL before taking row locks. Locking the entire parent
      // directory makes unrelated admissions serialize as the school grows.
      // Phone matching canonicalizes common Indian formats (+91, 91, and leading 0).
      const candidates = await client.query(
        `SELECT id, username, phone, email, student_id, linked_student_ids
         FROM users
         WHERE institution_id = $1
           AND LOWER(role) = 'parent'
           AND (
             ($2 <> '' AND LENGTH(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g')) BETWEEN 10 AND 12
               AND RIGHT(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $2)
             OR ($3 <> '' AND LOWER(BTRIM(COALESCE(email, ''))) = $3)
           )
         FOR UPDATE`,
        [institutionId, cleanPhone || '', cleanEmail || '']
      );
      const matches = candidates.rows.filter((row: any) => {
        const rowPhone = normalizeMobileNumber(row.phone || '');
        const rowEmail = String(row.email || '').trim().toLowerCase();
        return Boolean((cleanPhone && rowPhone === cleanPhone) || (cleanEmail && rowEmail === cleanEmail));
      });

      const distinctIds = Array.from(new Set(matches.map((row: any) => String(row.id))));
      if (distinctIds.length > 1) {
        throw new Error('PARENT_IDENTITY_CONFLICT: phone and email match different parent accounts. Review and merge manually before linking.');
      }

      if (matches.length) {
        const existing = matches[0];
        let linked: string[] = [];
        if (Array.isArray(existing.linked_student_ids)) linked = existing.linked_student_ids.map(String);
        else if (typeof existing.linked_student_ids === 'string') {
          try { const parsed = JSON.parse(existing.linked_student_ids); if (Array.isArray(parsed)) linked = parsed.map(String); } catch { linked = []; }
        }
        if (existing.student_id) linked.push(String(existing.student_id));
        if (!linked.includes(cleanStudentId)) linked.push(cleanStudentId);
        linked = Array.from(new Set(linked.filter(Boolean)));
        await client.query(
          "UPDATE users SET linked_student_ids = $1::jsonb, student_id = COALESCE(NULLIF(student_id, ''), $2), linked_entity_type = 'Parent', linked_entity_id = COALESCE(NULLIF(linked_entity_id, ''), $2), updated_at = NOW() WHERE id = $3 AND institution_id = $4",
          [JSON.stringify(linked), cleanStudentId, existing.id, institutionId]
        );
        return { userId: String(existing.id), username: String(existing.username), linkedStudentIds: linked, createdNew: false };
      }

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return null;

      await client.query(
        `INSERT INTO users (
          id, institution_id, username, email, phone, password_hash, password_salt,
          full_name, role, designation, status, is_active, student_id, linked_student_ids,
          linked_entity_type, linked_entity_id, activation_token, activation_expires_at, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Parent', 'Parent / Guardian', 'Pending Activation', TRUE, $9, $10::jsonb, 'Parent', $9, $11, $12, $13)`,
        [newUserId, institutionId, username, cleanEmail, cleanPhone, hash, salt, fullName, cleanStudentId, JSON.stringify([cleanStudentId]), activationToken, expiresAt, actorId || 'system']
      );
      return { userId: newUserId, username, linkedStudentIds: [cleanStudentId], createdNew: true };
    }, institutionId);
  } else {
    const state = db.getLocalState();
    const matches = (state.users || []).filter((u: any) => {
      if ((u.institution_id || u.institutionId) !== institutionId || String(u.role || '').toLowerCase() !== 'parent') return false;
      return Boolean((cleanPhone && normalizeMobileNumber(u.phone || '') === cleanPhone) ||
        (cleanEmail && String(u.email || '').trim().toLowerCase() === cleanEmail));
    });
    if (matches.length > 1) throw new Error('PARENT_IDENTITY_CONFLICT: multiple local parent accounts match this guardian.');
    if (matches.length === 1) {
      const existing = matches[0];
      const linked = Array.isArray(existing.linked_student_ids) ? existing.linked_student_ids.map(String) : [];
      if (existing.student_id) linked.push(String(existing.student_id));
      linked.push(cleanStudentId);
      const uniqueLinked: string[] = [...new Set<string>(linked.map((value: any) => String(value || '')).filter((value: string) => Boolean(value)))];
      existing.linked_student_ids = uniqueLinked;
      existing.student_id = existing.student_id || cleanStudentId;
      existing.linked_entity_type = 'Parent';
      existing.linked_entity_id = existing.linked_entity_id || cleanStudentId;
      existing.updated_at = now.toISOString();
      db.saveLocalState();
      account = { userId: String(existing.id), username: String(existing.username), linkedStudentIds: uniqueLinked, createdNew: false };
    } else if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      const localAccount: any = {
        id: newUserId, institution_id: institutionId, username, email: cleanEmail, phone: cleanPhone,
        password_hash: hash, password_salt: salt, full_name: fullName, role: 'Parent',
        designation: 'Parent / Guardian', status: 'Pending Activation', is_active: true,
        student_id: cleanStudentId, linked_student_ids: [cleanStudentId], linked_entity_type: 'Parent',
        linked_entity_id: cleanStudentId, activation_token: activationToken,
        activation_expires_at: expiresAt, created_at: now.toISOString(), updated_at: now.toISOString()
      };
      state.users.push(localAccount);
      db.saveLocalState();
      account = { userId: newUserId, username, linkedStudentIds: [cleanStudentId], createdNew: true };
    }
  }

  if (!account) return null;
  if (!account.createdNew) return { ...account, existingAccountLinked: true };

  // Account creation is committed. Delivery failures must not turn a valid admission
  // into an error response while leaving a newly-created parent account orphaned.
  let invitation: { sent: boolean; reason?: string } = { sent: false, reason: 'DELIVERY_PENDING' };
  try {
    invitation = await sendAccountActivationEmail({
      email: cleanEmail, fullName, username, role: 'Parent', institutionId, activationToken, expiryHours
    });
  } catch (deliveryError: any) {
    console.error('[Identity] Parent activation email delivery failed:', deliveryError?.message || deliveryError);
    invitation = { sent: false, reason: 'EMAIL_DELIVERY_FAILED' };
  }
  try {
    await createInAppNotification({
      institutionId, recipientUserId: account.userId, recipientRole: 'Parent',
      title: 'Your parent account invitation is ready',
      body: 'Your parent portal account has been created. Use the activation email to verify your account and set your password.',
      category: 'INVITATION', priority: 'NORMAL', actionUrl: '/?activate-account=true',
      sendPush: false,
      dataPayload: { accountUserId: account.userId, role: 'Parent', username, studentId: cleanStudentId, invitationSent: invitation.sent }
    });
  } catch (notificationError: any) {
    console.error('[Identity] Parent invitation notification failed:', notificationError?.message || notificationError);
  }
  return {
    ...account,
    invitationSent: invitation.sent,
    invitationStatus: invitation.sent ? 'SENT' : invitation.reason,
    existingAccountLinked: false
  };
}

export function getInstitutionPolicy(institutionId: string) {
  const state = db.getLocalState();
  const instId = institutionId || 'inst-teqverse-main';
  if (!state.identity_policies) state.identity_policies = [];

  let policy = state.identity_policies.find((p: any) => p.institution_id === instId || p.institutionId === instId);
  if (!policy) {
    policy = {
      institution_id: instId,
      institutionId: instId,
      student_prefix: 'STU',
      teacher_prefix: 'TCH',
      staff_prefix: 'STF',
      parent_prefix: 'PAR',
      username_format: '{PREFIX}.{YEAR}.{SEQUENCE}',
      sequence_padding: 4,
      auto_provision_students: true,
      auto_provision_teachers: true,
      auto_provision_staff: true,
      auto_provision_parents: true,
      require_activation: true,
      activation_token_expiry_hours: 48,
      password_min_length: 8,
      min_password_length: 8,
      require_special_char: true,
      require_number: true,
      require_uppercase: true,
      lockout_threshold: 5,
      lockout_duration_minutes: 30,
      session_timeout_minutes: 60,
      mfa_required_for_admins: false,
      passwordPolicy: {
        minLength: 8,
        requireUppercase: true,
        requireNumbers: true,
        requireSymbols: false
      },
      sessionTimeoutMinutes: 60,
      mfaRequired: false,
      updated_at: new Date().toISOString()
    };
    state.identity_policies.push(policy);
    db.saveLocalState();
  }
  return policy;
}

function mapUserRow(u: any) {
  return {
    id: u.id,
    publicId: u.public_id || u.publicId || null,
    institutionId: u.institution_id || u.institutionId,
    username: u.username,
    fullName: u.full_name || u.fullName || u.name || u.username,
    email: u.email || '',
    phone: u.phone || '',
    role: u.role,
    designation: u.designation || u.role,
    status: u.status || (u.is_active === false ? 'Deactivated' : 'Active'),
    isLocked: Boolean(u.is_locked),
    linkedEntityType: u.linked_entity_type || 'None',
    linkedEntityId: u.linked_entity_id,
    permissions: Array.isArray(u.permissions) ? u.permissions : [],
    lastLoginAt: u.last_login_at || u.lastLoginAt,
    createdAt: u.created_at || u.createdAt || new Date().toISOString()
  };
}

// 0. GET /api/v1/identity/check-username?username=...&firstName=...
router.get('/check-username', async (req: Request, res: Response): Promise<void> => {
  const raw = String(req.query.username || '').trim();
  const firstName = String(req.query.firstName || '').trim();

  if (!raw && !firstName) {
    res.status(400).json({ error: 'Username query parameter is required', code: 'PARAM_REQUIRED' });
    return;
  }

  const candidate = (raw || firstName).toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const validation = validateUsername(candidate);
  if (!validation.valid) {
    res.status(400).json({
      available: false,
      username: candidate,
      error: validation.error || 'Invalid username format.',
      code: 'INVALID_FORMAT'
    });
    return;
  }

  const normalized = validation.normalized;
  let isTaken = false;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
        [normalized]
      );
      isTaken = rows.length > 0;
    } catch {
      const state = db.getLocalState();
      isTaken = (state.users || []).some((u: any) => u.username?.toLowerCase() === normalized.toLowerCase());
    }
  } else {
    const state = db.getLocalState();
    isTaken = (state.users || []).some((u: any) => u.username?.toLowerCase() === normalized.toLowerCase());
  }

  if (!isTaken) {
    res.json({
      available: true,
      username: normalized,
      message: 'Username available.'
    });
    return;
  }

  // Generate alternatives if taken (Part 3: e.g. vijay01, vijay123, vijay2026)
  const base = normalized.replace(/[0-9]+$/, '') || normalized;
  const currentYear = new Date().getFullYear();
  const rawSuggestions = [
    `${base}01`,
    `${base}123`,
    `${base}${currentYear}`,
    `${base}2026`,
    `${base}99`
  ];

  const state = db.getLocalState();
  const takenSet = new Set((state.users || []).map((u: any) => u.username?.toLowerCase()));

  const suggestions = rawSuggestions.filter(s => !takenSet.has(s.toLowerCase())).slice(0, 3);

  res.json({
    available: false,
    username: normalized,
    message: 'Username already exists. Please choose another username.',
    suggestions
  });
});

// 1. GET /api/v1/identity/users
router.get('/users', authenticateToken, requireRole('Super Admin', 'School Admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { role, status, search } = req.query;

  let rawUsers: any[] = [];
  if (db.engine === 'PostgreSQL') {
    try {
      rawUsers = await db.query(
        'SELECT * FROM users WHERE institution_id = $1 ORDER BY created_at DESC',
        [user.institutionId]
      );
    } catch (err: any) {
      res.status(500).json({ error: 'Database error fetching users', details: err.message });
      return;
    }
  } else {
    const state = db.getLocalState();
    rawUsers = (state.users || []).filter((u: any) => (u.institution_id || u.institutionId) === user.institutionId);
  }

  let users = rawUsers.map(mapUserRow);

  if (role && typeof role === 'string') {
    users = users.filter((u: any) => u.role.toLowerCase() === role.toLowerCase());
  }
  if (status && typeof status === 'string') {
    users = users.filter((u: any) => u.status.toLowerCase() === status.toLowerCase());
  }
  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    users = users.filter(
      (u: any) =>
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
    );
  }

  res.json({ total: users.length, users });
});

// 2. POST /api/v1/identity/users
router.post(
  '/users',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const {
      fullName,
      role,
      email,
      phone,
      customUsername,
      designation,
      linkedEntityType,
      linkedEntityId,
      permissions,
      requireActivation,
      password
    } = req.body || {};

    if (!fullName || !role) {
      res.status(400).json({ error: 'Full name and role are required', code: 'VALIDATION_ERROR' });
      return;
    }

    // Strict Privilege Escalation Guards
    if (role === 'Super Admin' && actor.role !== 'Super Admin') {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Only an existing Super Admin can create or provision Super Admin accounts.',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }
    if (actor.role === 'Principal' && (role === 'Super Admin' || role === 'School Admin')) {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Principals cannot provision administrative accounts (Super Admin or School Admin).',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }

    const hasCustomUsername = customUsername !== undefined && customUsername !== null && String(customUsername).length > 0;
    const rawUsername = hasCustomUsername
      ? String(customUsername)
      : generateUniqueUsername(actor.institutionId, role, fullName);

    const uValidation = validateUsername(rawUsername);
    if (!uValidation.valid) {
      res.status(400).json({
        error: uValidation.error || 'Invalid username format.',
        code: 'INVALID_USERNAME'
      });
      return;
    }

    const username = uValidation.normalized;
    const state = db.getLocalState();

    // Teacher/Staff logins created from this screen must point to an existing
    // institution-owned directory record. Never create an unlinked duplicate.
    const normalizedDirectoryType = String(linkedEntityType || '').trim();
    const normalizedDirectoryId = String(linkedEntityId || '').trim();
    if (['Teacher', 'Staff'].includes(normalizedDirectoryType) || ['Teacher', 'Staff'].includes(String(role))) {
      if (!normalizedDirectoryId || normalizedDirectoryType !== String(role)) {
        res.status(400).json({
          error: 'Select an existing Teacher or Staff directory record and use its matching login role.',
          code: 'STAFF_DIRECTORY_LINK_REQUIRED'
        });
        return;
      }

      if (db.engine === 'PostgreSQL') {
        const directoryRows = await db.query(
          'SELECT id, name, status, email, phone FROM staff WHERE id = $1 AND institution_id = $2 LIMIT 1',
          [normalizedDirectoryId, actor.institutionId]
        );
        if (!directoryRows.length) {
          res.status(404).json({
            error: 'Selected Teacher/Staff record does not exist in this institution. Refresh the staff directory.',
            code: 'STAFF_DIRECTORY_RECORD_NOT_FOUND'
          });
          return;
        }
        const directoryStatus = String(directoryRows[0].status || 'Active').toLowerCase();
        if (['inactive', 'suspended', 'terminated', 'resigned', 'deactivated'].includes(directoryStatus)) {
          res.status(409).json({
            error: 'Inactive or separated staff records cannot receive a new login account.',
            code: 'STAFF_DIRECTORY_RECORD_INACTIVE'
          });
          return;
        }
        const duplicateLink = await db.query(
          `SELECT id, username FROM users
           WHERE institution_id = $1
             AND linked_entity_id = $2
             AND LOWER(COALESCE(linked_entity_type, '')) = LOWER($3)
             AND COALESCE(is_active, TRUE) = TRUE
             AND LOWER(COALESCE(status, 'Active')) NOT IN ('inactive', 'suspended', 'deactivated')
           LIMIT 1`,
          [actor.institutionId, normalizedDirectoryId, normalizedDirectoryType]
        );
        if (duplicateLink.length) {
          res.status(409).json({
            error: `This directory record already has a login account ('${duplicateLink[0].username}'). Open that account for editing instead.`,
            code: 'STAFF_DIRECTORY_ALREADY_LINKED',
            existingUserId: duplicateLink[0].id
          });
          return;
        }
        const contactEmail = String(email || '').trim().toLowerCase();
        const contactPhone = String(phone || '').replace(/[^0-9]/g, '');
        const duplicateContact = await db.query(
          `SELECT id, username FROM users
           WHERE institution_id = $1
             AND LOWER(role) IN ('teacher', 'staff')
             AND COALESCE(is_active, TRUE) = TRUE
             AND LOWER(COALESCE(status, 'Active')) NOT IN ('inactive', 'suspended', 'deactivated')
             AND (
               ($2 <> '' AND LOWER(TRIM(COALESCE(email, ''))) = $2)
               OR ($3 <> '' AND regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') = $3)
             )
           LIMIT 1`,
          [actor.institutionId, contactEmail, contactPhone]
        );
        if (duplicateContact.length) {
          res.status(409).json({
            error: `This email/phone already belongs to staff login '${duplicateContact[0].username}'. Edit or link that existing account instead.`,
            code: 'STAFF_LOGIN_CONTACT_ALREADY_EXISTS',
            existingUserId: duplicateContact[0].id
          });
          return;
        }
      } else {
        const directoryRecord = (state.staff || []).find((person: any) =>
          String(person.id || person.staffId || person.staff_id || '') === normalizedDirectoryId &&
          String(person.institution_id || person.institutionId || actor.institutionId) === String(actor.institutionId)
        );
        if (!directoryRecord) {
          res.status(404).json({
            error: 'Selected Teacher/Staff record does not exist in this institution. Refresh the staff directory.',
            code: 'STAFF_DIRECTORY_RECORD_NOT_FOUND'
          });
          return;
        }
        const directoryStatus = String(directoryRecord.status || 'Active').toLowerCase();
        if (['inactive', 'suspended', 'terminated', 'resigned', 'deactivated'].includes(directoryStatus)) {
          res.status(409).json({
            error: 'Inactive or separated staff records cannot receive a new login account.',
            code: 'STAFF_DIRECTORY_RECORD_INACTIVE'
          });
          return;
        }
        const duplicateLink = (state.users || []).find((account: any) =>
          String(account.institution_id || account.institutionId) === String(actor.institutionId) &&
          String(account.linked_entity_id || account.linkedEntityId || '') === normalizedDirectoryId &&
          String(account.linked_entity_type || account.linkedEntityType || '').toLowerCase() === normalizedDirectoryType.toLowerCase() &&
          account.is_active !== false &&
          !['inactive', 'suspended', 'deactivated'].includes(String(account.status || 'Active').toLowerCase())
        );
        if (duplicateLink) {
          res.status(409).json({
            error: `This directory record already has a login account ('${duplicateLink.username}'). Open that account for editing instead.`,
            code: 'STAFF_DIRECTORY_ALREADY_LINKED',
            existingUserId: duplicateLink.id
          });
          return;
        }
        const contactEmail = String(email || '').trim().toLowerCase();
        const contactPhone = String(phone || '').replace(/[^0-9]/g, '');
        const duplicateContact = (state.users || []).find((account: any) => {
          if (String(account.institution_id || account.institutionId) !== String(actor.institutionId)) return false;
          if (!['teacher', 'staff'].includes(String(account.role || '').toLowerCase())) return false;
          if (account.is_active === false || ['inactive', 'suspended', 'deactivated'].includes(String(account.status || 'Active').toLowerCase())) return false;
          const accountEmail = String(account.email || '').trim().toLowerCase();
          const accountPhone = String(account.phone || '').replace(/[^0-9]/g, '');
          return Boolean(contactEmail && accountEmail === contactEmail) ||
            Boolean(contactPhone && accountPhone === contactPhone);
        });
        if (duplicateContact) {
          res.status(409).json({
            error: `This email/phone already belongs to staff login '${duplicateContact.username}'. Edit or link that existing account instead.`,
            code: 'STAFF_LOGIN_CONTACT_ALREADY_EXISTS',
            existingUserId: duplicateContact.id
          });
          return;
        }
      }
    }

    // Global Platform-Wide Uniqueness Check (Part 3: X School & Y School cannot have duplicate usernames)
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query(
        'SELECT id, institution_id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
        [username]
      );
      if (existing.length > 0) {
        res.status(409).json({ error: 'Username already exists. Please choose another username.', code: 'DUPLICATE_USERNAME' });
        return;
      }
    } else {
      const duplicate = (state.users || []).find(
        (u: any) => u.username?.toLowerCase() === username.toLowerCase()
      );
      if (duplicate) {
        res.status(409).json({ error: 'Username already exists. Please choose another username.', code: 'DUPLICATE_USERNAME' });
        return;
      }
    }

    const hasUsableSuppliedPassword = typeof password === 'string' && password.trim().length >= 6;
    const initialPassword = hasUsableSuppliedPassword ? password.trim() : generateSecureTempPassword();
    const { salt, hash } = hashPassword(initialPassword);
    const activationToken = `act-${crypto.randomBytes(16).toString('hex')}`;
    // If a usable password was not explicitly supplied, the generated fallback
    // must never leave the account Active without a credential delivery path.
    const activationRequired = !hasUsableSuppliedPassword || requireActivation === true;
    const userStatus = activationRequired ? 'Pending Activation' : 'Active';
    const activationExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const newUserId = `usr-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(
          `INSERT INTO users (
            id, institution_id, username, email, password_hash, password_salt,
            full_name, role, permissions, phone, designation, status,
            linked_entity_type, linked_entity_id, activation_token, activation_expires_at, is_locked, failed_attempts, created_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, FALSE, 0, $17)`,
          [
            newUserId,
            actor.institutionId,
            username,
            email || '',
            hash,
            salt,
            fullName,
            role,
            JSON.stringify(permissions || []),
            phone || '',
            designation || role,
            userStatus,
            linkedEntityType || 'None',
            linkedEntityId || null,
            activationRequired ? activationToken : null,
            activationRequired ? activationExpiresAt : null,
            actor.id
          ]
        );

        await db.query(
          `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
           VALUES ($1, $2, $3, 'USER_PROVISIONED', $4, $5, $6, $7::jsonb, $8)`,
          [
            `uae-${crypto.randomUUID()}`,
            actor.institutionId,
            newUserId,
            actor.id,
            actor.fullName,
            actor.role,
            JSON.stringify({ message: `Provisioned ${role} account '${username}' for ${fullName}` }),
            getClientIp(req)
          ]
        );
      } catch (err: any) {
        res.status(500).json({ error: 'Database error creating user', details: err.message });
        return;
      }
    }

    const newUser = {
      id: newUserId,
      institution_id: actor.institutionId,
      username,
      full_name: fullName,
      email: email || '',
      phone: phone || '',
      role,
      designation: designation || role,
      password_hash: hash,
      password_salt: salt,
      permissions: permissions || [],
      linked_entity_type: linkedEntityType || 'None',
      linked_entity_id: linkedEntityId,
      status: userStatus,
      activation_token: activationRequired ? activationToken : undefined,
      activation_expires_at: activationRequired ? activationExpiresAt : undefined,
      is_locked: false,
      failed_attempts: 0,
      created_by: actor.id,
      created_at: nowIso,
      updated_at: nowIso
    };

    state.users.push(newUser);
    if (!state.user_audit_events) state.user_audit_events = [];
    state.user_audit_events.unshift({
      id: `uae-${crypto.randomUUID()}`,
      institution_id: actor.institutionId,
      institutionId: actor.institutionId,
      user_id: newUser.id,
      userId: newUser.id,
      event_type: 'USER_PROVISIONED',
      eventType: 'USER_PROVISIONED',
      actor_name: actor.fullName,
      actorName: actor.fullName,
      details: `Provisioned ${role} account '${username}' for ${fullName}`,
      timestamp: nowIso
    });
    db.saveLocalState();

    const invitation = activationRequired
      ? await sendAccountActivationEmail({
          email: newUser.email,
          fullName,
          username,
          role,
          institutionId: actor.institutionId,
          activationToken,
          expiryHours: 48
        })
      : { sent: false, reason: 'ACTIVATION_NOT_REQUIRED' };

    res.status(201).json({
      success: true,
      message: `User account '${username}' created successfully`,
      invitation: { sent: invitation.sent, status: invitation.sent ? 'SENT' : invitation.reason },
      user: {
        id: newUser.id,
        institutionId: actor.institutionId,
        username: newUser.username,
        fullName: newUser.full_name,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
        designation: newUser.designation,
        status: newUser.status,
        linkedEntityType: newUser.linked_entity_type,
        linkedEntityId: newUser.linked_entity_id
      }
    });
  }
);

// 3. POST /api/v1/identity/users/bulk-preview
router.post(
  '/users/bulk-preview',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];

    let existingUsernames = new Set<string>();
    if (db.engine === 'PostgreSQL') {
      const dbUsers = await db.query('SELECT username FROM users WHERE institution_id = $1', [actor.institutionId]);
      existingUsernames = new Set(dbUsers.map((u: any) => (u.username || '').toLowerCase()));
    } else {
      const state = db.getLocalState();
      existingUsernames = new Set(
        (state.users || [])
          .filter((u: any) => (u.institution_id || u.institutionId) === actor.institutionId)
          .map((u: any) => (u.username || '').toLowerCase())
      );
    }

    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    const preview = rows.map((row: any, idx: number) => {
      const fullName = (row.fullName || row.name || '').trim();
      const role = (row.role || 'Student').trim();
      const hasCustomUsername = row.username !== undefined && row.username !== null && String(row.username).length > 0;
      const username = hasCustomUsername
        ? String(row.username)
        : generateUniqueUsername(actor.institutionId, role, fullName);

      if (!fullName) {
        invalidCount++;
        return { ...row, rowIndex: idx + 1, username, status: 'Invalid', reason: 'Missing full name' };
      }

      const uCheck = validateUsername(username);
      if (!uCheck.valid) {
        invalidCount++;
        return { ...row, rowIndex: idx + 1, fullName, role, username, status: 'Invalid', reason: uCheck.error };
      }

      const exists = existingUsernames.has(username.toLowerCase());
      if (exists) {
        duplicateCount++;
        return { ...row, rowIndex: idx + 1, fullName, role, username, status: 'Duplicate', reason: 'Username exists' };
      }
      validCount++;
      return { ...row, rowIndex: idx + 1, fullName, role, username, status: 'Valid' };
    });

    res.json({
      totalRows: rows.length,
      validCount,
      duplicateCount,
      invalidCount,
      preview
    });
  }
);

// 4. POST /api/v1/identity/users/bulk-commit
router.post(
  '/users/bulk-commit',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const createParentAccounts = Boolean(req.body?.createParentAccounts);
    const state = db.getLocalState();
    const createdUsers: any[] = [];
    const skippedRows: any[] = [];

    for (const row of rows) {
      const fullName = (row.fullName || row.name || '').trim();
      if (!fullName) {
        skippedRows.push({ row, reason: 'Missing fullName' });
        continue;
      }
      const role = (row.role || 'Student').trim();
      // Privilege escalation filter
      if (role === 'Super Admin' && actor.role !== 'Super Admin') {
        skippedRows.push({ row, reason: 'Forbidden role escalation' });
        continue;
      }
      if (actor.role === 'Principal' && (role === 'Super Admin' || role === 'School Admin' || role === 'Admin')) {
        skippedRows.push({ row, reason: 'Forbidden role escalation' });
        continue;
      }

      const hasCustomUsername = row.username !== undefined && row.username !== null && String(row.username).length > 0;
      const username = hasCustomUsername
        ? String(row.username)
        : generateUniqueUsername(actor.institutionId, role, fullName);

      const uCheck = validateUsername(username);
      if (!uCheck.valid) {
        skippedRows.push({ row, username, reason: uCheck.error, code: uCheck.code });
        continue;
      }

      // Prevent duplicate accounts during repeated imports
      const alreadyExists = (state.users || []).some(
        (u: any) =>
          (u.institution_id || u.institutionId) === actor.institutionId &&
          u.username?.toLowerCase() === username.toLowerCase()
      );
      if (alreadyExists) {
        skippedRows.push({ row, username, reason: 'Duplicate username' });
        continue;
      }

      const generatedPassword = generateSecureTempPassword();
      const { salt, hash } = hashPassword(generatedPassword);
      const activationToken = `act-${crypto.randomBytes(20).toString('hex')}`;
      const activationExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      const userId = `usr-${crypto.randomUUID()}`;

      if (db.engine === 'PostgreSQL') {
        try {
          await db.query(
            `INSERT INTO users (
              id, institution_id, username, email, password_hash, password_salt,
              full_name, role, phone, designation, status, activation_token,
              activation_expires_at, is_locked, failed_attempts, created_by
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Pending Activation', $11, $12, FALSE, 0, $13)
            ON CONFLICT (institution_id, username) DO NOTHING`,
            [userId, actor.institutionId, username, row.email || '', hash, salt, fullName, role, row.phone || '', row.designation || role, activationToken, activationExpiresAt, actor.id]
          );
        } catch {
          skippedRows.push({ row, username, reason: 'Database conflict' });
          continue;
        }
      }

      const newUser = {
        id: userId,
        institution_id: actor.institutionId,
        username,
        full_name: fullName,
        email: row.email || '',
        phone: row.phone || '',
        role,
        designation: row.designation || role,
        password_hash: hash,
        password_salt: salt,
        status: 'Pending Activation',
        activation_token: activationToken,
        activation_expires_at: activationExpiresAt,
        created_by: actor.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      state.users.push(newUser);
      if (db.engine === 'PostgreSQL') {
        const storedUser = await db.query(
          'SELECT id FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
          [userId, actor.institutionId]
        );
        if (storedUser.length === 0) {
          skippedRows.push({ row, username, reason: 'Account was not persisted in this school database' });
          continue;
        }
      }
      const invitation = await sendAccountActivationEmail({
        email: newUser.email,
        fullName,
        username,
        role,
        institutionId: actor.institutionId,
        activationToken,
        expiryHours: 48
      });
      await createInAppNotification({
        institutionId: actor.institutionId,
        recipientUserId: newUser.id,
        recipientRole: role,
        title: 'Your account invitation is ready',
        body: `Your TEQVERSE ${role} account has been created. Use the activation email to verify your account and set your password.`,
        category: 'INVITATION',
        priority: 'NORMAL',
        actionUrl: '/?activate-account=true',
        sendPush: false,
        dataPayload: { accountUserId: newUser.id, role, username, invitationSent: invitation.sent }
      });
      createdUsers.push({
        id: newUser.id,
        username,
        fullName,
        role,
        status: newUser.status,
        invitationSent: invitation.sent,
        invitationStatus: invitation.sent ? 'SENT' : invitation.reason
      });

      if (createParentAccounts && role === 'Student' && (row.parentPhone || row.phone || row.parentEmail)) {
        const parentProvisioned = await provisionOrLinkParentAccount({
          institutionId: actor.institutionId,
          studentId: row.linkedEntityId || userId,
          studentName: fullName,
          parentName: row.parentName || `Parent of ${fullName}`,
          parentPhone: row.parentPhone || row.phone,
          parentEmail: row.parentEmail,
          requireActivation: true,
          actorId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          ipAddress: getClientIp(req)
        });
        if (parentProvisioned && !parentProvisioned.existingAccountLinked) {
          createdUsers.push({
            id: parentProvisioned.userId,
            username: parentProvisioned.username,
            fullName: row.parentName || `Parent of ${fullName}`,
            role: 'Parent',
            status: 'Pending Activation',
            invitationSent: parentProvisioned.invitationSent === true,
            invitationStatus: parentProvisioned.invitationStatus || 'INVITATION_NOT_SENT'
          });
        }
      }
    }

    db.saveLocalState();
    res.status(201).json({
      success: true,
      createdCount: createdUsers.length,
      skippedCount: skippedRows.length,
      createdUsers,
      skippedRows
    });
  }
);

// 5. PUT /api/v1/identity/users/:userId/profile
// Persist editable account profile fields while keeping credentials server-managed.
router.put(
  '/users/:userId/profile',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userId = String(req.params.userId || '').trim();
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const designation = String(req.body?.designation || '').trim();

    if (!userId || !fullName) {
      res.status(400).json({ error: 'A valid user ID and full name are required.', code: 'PROFILE_FIELDS_REQUIRED' });
      return;
    }
    if (fullName.length > 256 || email.length > 256 || phone.length > 64 || designation.length > 128) {
      res.status(400).json({ error: 'One or more profile fields exceed the allowed length.', code: 'PROFILE_FIELD_TOO_LONG' });
      return;
    }

    try {
      let targetRole = '';
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query(
          'SELECT role FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
          [userId, actor.institutionId]
        );
        if (!rows.length) {
          res.status(404).json({ error: 'User account was not found in this institution.', code: 'USER_NOT_FOUND' });
          return;
        }
        targetRole = String(rows[0].role || '');
        if (actor.role !== 'Super Admin' && targetRole === 'Super Admin') {
          res.status(403).json({ error: 'Only a Super Admin can edit a Super Admin account.', code: 'FORBIDDEN_TARGET_ROLE' });
          return;
        }
        if (actor.role === 'Principal' && ['School Admin', 'Admin'].includes(targetRole)) {
          res.status(403).json({ error: 'Principals cannot edit School Admin or Admin accounts.', code: 'FORBIDDEN_TARGET_ROLE' });
          return;
        }

        const updated = await db.query(
          `UPDATE users
           SET full_name = $1, email = $2, phone = $3, designation = $4, updated_at = CURRENT_TIMESTAMP
           WHERE id = $5 AND institution_id = $6
           RETURNING id, username, full_name, email, phone, role, designation, status, linked_entity_type, linked_entity_id`,
          [fullName, email, phone, designation, userId, actor.institutionId]
        );
        const user = updated[0];
        const state = db.getLocalState();
        if (!Array.isArray(state.user_audit_events)) state.user_audit_events = [];
        state.user_audit_events.unshift({
          id: `uae-${crypto.randomUUID()}`,
          institution_id: actor.institutionId,
          user_id: userId,
          event_type: 'USER_PROFILE_UPDATED',
          actor_id: actor.id,
          actor_name: actor.fullName,
          actor_role: actor.role,
          details: { fullName, email, phone, designation },
          ip_address: getClientIp(req),
          timestamp: new Date().toISOString()
        });
        db.saveLocalState();
        res.json({
          success: true,
          message: 'User profile updated successfully.',
          user: {
            id: user.id,
            username: user.username,
            fullName: user.full_name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            designation: user.designation,
            status: user.status,
            linkedEntityType: user.linked_entity_type,
            linkedEntityId: user.linked_entity_id
          }
        });
        return;
      }

      const state = db.getLocalState();
      const target = (state.users || []).find((entry: any) =>
        String(entry.id) === userId &&
        String(entry.institution_id || entry.institutionId) === String(actor.institutionId)
      );
      if (!target) {
        res.status(404).json({ error: 'User account was not found in this institution.', code: 'USER_NOT_FOUND' });
        return;
      }
      targetRole = String(target.role || '');
      if (actor.role !== 'Super Admin' && targetRole === 'Super Admin') {
        res.status(403).json({ error: 'Only a Super Admin can edit a Super Admin account.', code: 'FORBIDDEN_TARGET_ROLE' });
        return;
      }
      if (actor.role === 'Principal' && ['School Admin', 'Admin'].includes(targetRole)) {
        res.status(403).json({ error: 'Principals cannot edit School Admin or Admin accounts.', code: 'FORBIDDEN_TARGET_ROLE' });
        return;
      }
      target.full_name = fullName;
      target.fullName = fullName;
      target.email = email;
      target.phone = phone;
      target.designation = designation;
      target.updated_at = new Date().toISOString();
      if (!Array.isArray(state.user_audit_events)) state.user_audit_events = [];
      state.user_audit_events.unshift({
        id: `uae-${crypto.randomUUID()}`,
        institution_id: actor.institutionId,
        user_id: userId,
        event_type: 'USER_PROFILE_UPDATED',
        actor_id: actor.id,
        actor_name: actor.fullName,
        actor_role: actor.role,
        details: { fullName, email, phone, designation },
        ip_address: getClientIp(req),
        timestamp: new Date().toISOString()
      });
      db.saveLocalState();
      res.json({
        success: true,
        message: 'User profile updated successfully.',
        user: {
          id: target.id,
          username: target.username,
          fullName,
          email,
          phone,
          role: target.role,
          designation,
          status: target.status,
          linkedEntityType: target.linked_entity_type || target.linkedEntityType,
          linkedEntityId: target.linked_entity_id || target.linkedEntityId
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to update user profile.', details: err.message, code: 'PROFILE_UPDATE_FAILED' });
    }
  }
);

// 6. PUT /api/v1/identity/users/:userId/status
router.put(
  '/users/:userId/status',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const { userId } = req.params;
    const { status } = req.body || {};

    if (userId === actor.id && status !== 'Active') {
      res.status(403).json({
        error: 'Users cannot suspend or deactivate their own active session account.',
        code: 'FORBIDDEN_SELF_MODIFICATION'
      });
      return;
    }

    if (actor.role !== 'Super Admin') {
      let targetCurrentRole: string | null = null;
      if (db.engine === 'PostgreSQL') {
        const uCheck = await db.query('SELECT role FROM users WHERE id = $1 AND institution_id = $2', [userId, actor.institutionId]);
        if (uCheck.length > 0) targetCurrentRole = uCheck[0].role;
      } else {
        const state = db.getLocalState();
        const uCheck = (state.users || []).find((u: any) => u.id === userId && (u.institution_id || u.institutionId) === actor.institutionId);
        if (uCheck) targetCurrentRole = uCheck.role;
      }
      if (targetCurrentRole === 'Super Admin') {
        res.status(403).json({
          error: 'Privilege Violation: Only a Super Admin can modify a Super Admin user account.',
          code: 'FORBIDDEN_TARGET_ROLE'
        });
        return;
      }
      if (actor.role === 'Principal' && (targetCurrentRole === 'School Admin' || targetCurrentRole === 'Admin')) {
        res.status(403).json({
          error: 'Privilege Violation: Principals cannot modify School Admin user accounts.',
          code: 'FORBIDDEN_TARGET_ROLE'
        });
        return;
      }
    }

    if (db.engine === 'PostgreSQL') {
      const updated = await db.query(
        'UPDATE users SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND institution_id = $3 RETURNING id',
        [status, userId, actor.institutionId]
      );
      if (updated.length === 0) {
        res.status(404).json({ error: 'User not found in institution' });
        return;
      }
      if (status !== 'Active') {
        await db.query('UPDATE user_sessions SET is_revoked = TRUE WHERE user_id = $1 AND institution_id = $2', [userId, actor.institutionId]);
      }
    }

    const state = db.getLocalState();
    const target = (state.users || []).find(
      (u: any) => u.id === userId && (u.institution_id || u.institutionId) === actor.institutionId
    );
    if (!target && db.engine !== 'PostgreSQL') {
      res.status(404).json({ error: 'User not found in institution' });
      return;
    }
    if (target) {
      target.status = status;
      target.is_active = status === 'Active';
      target.updated_at = new Date().toISOString();
    }
    if (status !== 'Active') {
      (state.user_sessions || []).forEach((s: any) => {
        if (s.user_id === userId && (s.institution_id || actor.institutionId) === actor.institutionId) {
          s.is_revoked = true;
        }
      });
    }
    state.user_audit_events = state.user_audit_events || [];
    state.user_audit_events.unshift({
      id: `uae-${crypto.randomUUID()}`,
      institution_id: actor.institutionId,
      user_id: userId,
      event_type: status === 'Active' ? 'ACCOUNT_REACTIVATED' : 'ACCOUNT_SUSPENDED',
      actor_id: actor.id,
      actor_name: actor.fullName,
      actor_role: actor.role,
      details: { status, sessionsRevoked: status !== 'Active' },
      ip_address: getClientIp(req),
      timestamp: new Date().toISOString()
    });
    db.saveLocalState();

    res.json({ success: true, message: `User status updated to ${status}`, sessionsRevoked: status !== 'Active' });
  }
);

// 6. PUT /api/v1/identity/users/:userId/link-students
// Link a Parent login to one or more student records in the same institution.
router.put(
  '/users/:userId/link-students',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userId = String(req.params.userId || '').trim();
    const requestedIds = Array.isArray(req.body?.studentIds)
      ? [...new Set(req.body.studentIds.map((value: unknown) => String(value || '').trim()).filter(Boolean))]
      : [];

    if (!userId || requestedIds.length === 0 || requestedIds.length > 20) {
      res.status(400).json({ error: 'Select between 1 and 20 student records to link.', code: 'PARENT_LINK_INPUT_INVALID' });
      return;
    }
    if (userId === actor.id) {
      res.status(403).json({ error: 'You cannot change the student links on your own account.', code: 'FORBIDDEN_SELF_LINK' });
      return;
    }

    try {
      if (db.engine === 'PostgreSQL') {
        const accounts = await db.query(
          `SELECT id, role, linked_student_ids, student_id
             FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1`,
          [userId, actor.institutionId]
        );
        const account = accounts[0];
        if (!account) {
          res.status(404).json({ error: 'Parent login account was not found in this school.', code: 'USER_NOT_FOUND' });
          return;
        }
        if (String(account.role || '').toLowerCase() !== 'parent') {
          res.status(400).json({ error: 'Student links can only be assigned to a Parent login.', code: 'PARENT_ROLE_REQUIRED' });
          return;
        }

        const students = await db.query(
          `SELECT id, admission_no FROM students
            WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE
              AND (id = ANY($2::varchar[]) OR admission_no = ANY($2::varchar[]))`,
          [actor.institutionId, requestedIds]
        );
        const resolvedIds = [...new Set(students.map((student: any) => String(student.id)))];
        if (resolvedIds.length !== requestedIds.length) {
          res.status(400).json({ error: 'One or more selected students do not exist in this school or are inactive.', code: 'STUDENT_LINK_SCOPE_INVALID' });
          return;
        }

        const updated = await db.query(
          `UPDATE users
              SET linked_student_ids = $1::jsonb,
                  student_id = $2,
                  linked_entity_type = 'Parent',
                  linked_entity_id = $2,
                  updated_at = CURRENT_TIMESTAMP
            WHERE id = $3 AND institution_id = $4 AND LOWER(role) = 'parent'
            RETURNING id, username, full_name, role, linked_student_ids, student_id, linked_entity_type, linked_entity_id`,
          [JSON.stringify(resolvedIds), resolvedIds[0], userId, actor.institutionId]
        );
        if (!updated.length) {
          res.status(409).json({ error: 'Parent account changed while linking. Refresh and try again.', code: 'PARENT_LINK_CONFLICT' });
          return;
        }

        await db.query(
          `INSERT INTO user_audit_events
             (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
           VALUES ($1, $2, $3, 'PARENT_STUDENTS_LINKED', $4, $5, $6, $7::jsonb, $8)`,
          [
            `uae-${crypto.randomUUID()}`, actor.institutionId, userId, actor.id,
            actor.fullName, actor.role,
            JSON.stringify({ linkedStudentIds: resolvedIds, linkedCount: resolvedIds.length }),
            getClientIp(req)
          ]
        );

        res.json({
          success: true,
          message: `Parent account linked to ${resolvedIds.length} student record(s). Ask the parent to sign out and sign in again.`,
          user: updated[0]
        });
        return;
      }

      const state = db.getLocalState();
      const account = (state.users || []).find((user: any) =>
        String(user.id) === userId &&
        String(user.institution_id || user.institutionId) === actor.institutionId
      );
      if (!account) {
        res.status(404).json({ error: 'Parent login account was not found in this school.', code: 'USER_NOT_FOUND' });
        return;
      }
      if (String(account.role || '').toLowerCase() !== 'parent') {
        res.status(400).json({ error: 'Student links can only be assigned to a Parent login.', code: 'PARENT_ROLE_REQUIRED' });
        return;
      }
      const students = (state.students || []).filter((student: any) =>
        String(student.institution_id || student.institutionId) === actor.institutionId &&
        !student.isDeleted && !student.is_deleted &&
        (requestedIds.includes(String(student.id || '')) ||
          requestedIds.includes(String(student.admissionNo || student.admission_no || '')))
      );
      const resolvedIds = [...new Set(students.map((student: any) => String(student.id)))];
      if (resolvedIds.length !== requestedIds.length) {
        res.status(400).json({ error: 'One or more selected students do not exist in this school or are inactive.', code: 'STUDENT_LINK_SCOPE_INVALID' });
        return;
      }
      account.linked_student_ids = resolvedIds;
      account.student_id = resolvedIds[0];
      account.linked_entity_type = 'Parent';
      account.linked_entity_id = resolvedIds[0];
      account.updated_at = new Date().toISOString();
      db.saveLocalState();
      res.json({ success: true, message: `Parent account linked to ${resolvedIds.length} student record(s).`, user: account });
    } catch (error: any) {
      console.error('[Identity] Parent-to-student linking failed:', error);
      res.status(500).json({ error: 'Could not link the Parent account to student records.', code: 'PARENT_LINK_FAILED' });
    }
  }
);

// 6. PUT /api/v1/identity/users/:userId/link-directory
// Link an existing login to its real staff directory record without creating a duplicate account.
router.put(
  '/users/:userId/link-directory',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userId = String(req.params.userId || '').trim();
    const linkedEntityType = String(req.body?.linkedEntityType || '').trim();
    const linkedEntityId = String(req.body?.linkedEntityId || '').trim();
    const normalizedType = linkedEntityType.toLowerCase();

    if (!userId || !['teacher', 'staff'].includes(normalizedType) || !linkedEntityId) {
      res.status(400).json({
        error: 'Choose an existing Teacher or Staff login and a directory record.',
        code: 'DIRECTORY_LINK_INPUT_INVALID'
      });
      return;
    }

    if (userId === actor.id) {
      res.status(403).json({ error: 'You cannot change the directory link on your own account.', code: 'FORBIDDEN_SELF_LINK' });
      return;
    }

    try {
      let account: any = null;
      let directoryRecord: any = null;

      if (db.engine === 'PostgreSQL') {
        const accounts = await db.query(
          `SELECT id, username, role, status, COALESCE(is_active, TRUE) AS is_active
           FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1`,
          [userId, actor.institutionId]
        );
        account = accounts[0] || null;
        if (!account) {
          res.status(404).json({ error: 'Login account was not found in this institution.', code: 'USER_NOT_FOUND' });
          return;
        }
        if (!account.is_active || ['inactive', 'suspended', 'deactivated'].includes(String(account.status || '').toLowerCase())) {
          res.status(409).json({ error: 'Activate this login account before linking it to a staff record.', code: 'USER_NOT_ACTIVE' });
          return;
        }
        if (String(account.role || '').toLowerCase() !== normalizedType) {
          res.status(409).json({
            error: `The login role is ${account.role}. Select a ${linkedEntityType} login account or correct the role first.`,
            code: 'USER_ROLE_DIRECTORY_TYPE_MISMATCH'
          });
          return;
        }

        const records = await db.query(
          `SELECT id, name, emp_id, email, phone
           FROM staff WHERE id = $1 AND institution_id = $2 LIMIT 1`,
          [linkedEntityId, actor.institutionId]
        );
        directoryRecord = records[0] || null;
        if (!directoryRecord) {
          res.status(404).json({ error: 'Selected staff directory record was not found in this institution.', code: 'STAFF_DIRECTORY_RECORD_NOT_FOUND' });
          return;
        }

        const duplicate = await db.query(
          `SELECT id, username FROM users
           WHERE institution_id = $1
             AND id <> $2
             AND linked_entity_id = $3
             AND LOWER(COALESCE(linked_entity_type, '')) = $4
             AND COALESCE(is_active, TRUE) = TRUE
           LIMIT 1`,
          [actor.institutionId, userId, linkedEntityId, normalizedType]
        );
        if (duplicate.length > 0) {
          res.status(409).json({
            error: `This directory record is already linked to login '${duplicate[0].username}'.`,
            code: 'STAFF_DIRECTORY_ALREADY_LINKED'
          });
          return;
        }

        await db.query(
          `UPDATE users
           SET linked_entity_type = $1, linked_entity_id = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3 AND institution_id = $4`,
          [linkedEntityType, linkedEntityId, userId, actor.institutionId]
        );
      } else {
        const state = db.getLocalState();
        const users = state.users || [];
        account = users.find((entry: any) =>
          String(entry.id) === userId &&
          String(entry.institution_id || entry.institutionId) === String(actor.institutionId)
        );
        if (!account) {
          res.status(404).json({ error: 'Login account was not found in this institution.', code: 'USER_NOT_FOUND' });
          return;
        }
        if (account.is_active === false || ['inactive', 'suspended', 'deactivated'].includes(String(account.status || '').toLowerCase())) {
          res.status(409).json({ error: 'Activate this login account before linking it to a staff record.', code: 'USER_NOT_ACTIVE' });
          return;
        }
        if (String(account.role || '').toLowerCase() !== normalizedType) {
          res.status(409).json({
            error: `The login role is ${account.role}. Select a ${linkedEntityType} login account or correct the role first.`,
            code: 'USER_ROLE_DIRECTORY_TYPE_MISMATCH'
          });
          return;
        }
        directoryRecord = (state.staff || []).find((entry: any) =>
          String(entry.id || entry.staffId || entry.staff_id || '') === linkedEntityId &&
          String(entry.institution_id || entry.institutionId || actor.institutionId) === String(actor.institutionId)
        );
        if (!directoryRecord) {
          res.status(404).json({ error: 'Selected staff directory record was not found in this institution.', code: 'STAFF_DIRECTORY_RECORD_NOT_FOUND' });
          return;
        }
        const duplicate = users.find((entry: any) =>
          String(entry.id) !== userId &&
          String(entry.institution_id || entry.institutionId) === String(actor.institutionId) &&
          String(entry.linked_entity_id || entry.linkedEntityId || '') === linkedEntityId &&
          String(entry.linked_entity_type || entry.linkedEntityType || '').toLowerCase() === normalizedType &&
          entry.is_active !== false
        );
        if (duplicate) {
          res.status(409).json({
            error: `This directory record is already linked to login '${duplicate.username}'.`,
            code: 'STAFF_DIRECTORY_ALREADY_LINKED'
          });
          return;
        }
        account.linked_entity_type = linkedEntityType;
        account.linkedEntityType = linkedEntityType;
        account.linked_entity_id = linkedEntityId;
        account.linkedEntityId = linkedEntityId;
        account.updated_at = new Date().toISOString();
        db.saveLocalState();
      }

      const state = db.getLocalState();
      if (!Array.isArray(state.user_audit_events)) state.user_audit_events = [];
      state.user_audit_events.unshift({
        id: `uae-${crypto.randomUUID()}`,
        institution_id: actor.institutionId,
        user_id: userId,
        event_type: 'USER_DIRECTORY_LINKED',
        actor_id: actor.id,
        actor_name: actor.fullName,
        actor_role: actor.role,
        details: {
          linkedEntityType,
          linkedEntityId,
          directoryName: directoryRecord?.name || directoryRecord?.full_name || '',
          message: `Linked login ${account.username} to the ${linkedEntityType} directory record.`
        },
        ip_address: getClientIp(req),
        timestamp: new Date().toISOString()
      });
      db.saveLocalState();

      res.json({
        success: true,
        message: `Login '${account.username}' is now linked to ${directoryRecord?.name || 'the selected'} ${linkedEntityType} directory record.`,
        user: {
          id: userId,
          linkedEntityType,
          linkedEntityId,
          directoryName: directoryRecord?.name || directoryRecord?.full_name || ''
        }
      });
    } catch (err: any) {
      res.status(500).json({
        error: 'Failed to link the login account to the staff directory record.',
        code: 'DIRECTORY_LINK_FAILED',
        details: err.message
      });
    }
  }
);

// 7. PUT /api/v1/identity/users/:userId/role
router.put(
  '/users/:userId/role',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const { userId } = req.params;
    const { role, permissions, designation } = req.body || {};

    // 1. Prevent self-role elevation: users cannot elevate or tamper with their own role
    if (userId === actor.id && role && role !== actor.role) {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Users cannot modify or elevate their own role.',
        code: 'FORBIDDEN_SELF_ELEVATION'
      });
      return;
    }

    // School Admin cannot grant another account School Admin or platform-level privileges.
    if (role === 'School Admin' && actor.role !== 'Super Admin') {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Only Super Admin can grant School Admin role.',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }

    // 2. Only existing Super Admin can grant Super Admin role
    if (role === 'Super Admin' && actor.role !== 'Super Admin') {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Only Super Admins can grant the Super Admin role.',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }

    // 3. Principal cannot assign administrative roles (School Admin or Super Admin)
    if (actor.role === 'Principal' && (role === 'Super Admin' || role === 'School Admin' || role === 'Admin')) {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Principals cannot assign administrative roles.',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }

    // 4. Verify target user role hierarchy before modification
    if (actor.role !== 'Super Admin') {
      let targetCurrentRole: string | null = null;
      if (db.engine === 'PostgreSQL') {
        const uCheck = await db.query('SELECT role FROM users WHERE id = $1 AND institution_id = $2', [userId, actor.institutionId]);
        if (uCheck.length > 0) targetCurrentRole = uCheck[0].role;
      } else {
        const state = db.getLocalState();
        const uCheck = (state.users || []).find((u: any) => u.id === userId && (u.institution_id || u.institutionId) === actor.institutionId);
        if (uCheck) targetCurrentRole = uCheck.role;
      }
      if (targetCurrentRole === 'Super Admin') {
        res.status(403).json({
          error: 'Privilege Violation: Only a Super Admin can modify a Super Admin user account.',
          code: 'FORBIDDEN_TARGET_ROLE'
        });
        return;
      }
      if (actor.role === 'Principal' && (targetCurrentRole === 'School Admin' || targetCurrentRole === 'Admin')) {
        res.status(403).json({
          error: 'Privilege Violation: Principals cannot modify School Admin user accounts.',
          code: 'FORBIDDEN_TARGET_ROLE'
        });
        return;
      }
    }

    if (db.engine === 'PostgreSQL') {
      const updated = await db.query(
        `UPDATE users
         SET role = COALESCE($1, role),
             permissions = COALESCE($2::jsonb, permissions),
             designation = COALESCE($3, designation),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $4 AND institution_id = $5
         RETURNING id`,
        [role || null, permissions ? JSON.stringify(permissions) : null, designation || null, userId, actor.institutionId]
      );
      if (updated.length === 0) {
        res.status(404).json({ error: 'User not found in institution' });
        return;
      }
      await db.query('UPDATE user_sessions SET is_revoked = TRUE WHERE user_id = $1 AND institution_id = $2', [userId, actor.institutionId]);
    }

    const state = db.getLocalState();
    const target = (state.users || []).find(
      (u: any) => u.id === userId && (u.institution_id || u.institutionId) === actor.institutionId
    );
    if (!target && db.engine !== 'PostgreSQL') {
      res.status(404).json({ error: 'User not found in institution' });
      return;
    }
    if (target) {
      if (role) target.role = role;
      if (permissions) target.permissions = permissions;
      if (designation) target.designation = designation;
      target.updated_at = new Date().toISOString();
    }
    (state.user_sessions || []).forEach((s: any) => {
      if (s.user_id === userId && (s.institution_id || actor.institutionId) === actor.institutionId) {
        s.is_revoked = true;
      }
    });
    state.user_audit_events = state.user_audit_events || [];
    state.user_audit_events.unshift({
      id: `uae-${crypto.randomUUID()}`,
      institution_id: actor.institutionId,
      user_id: userId,
      event_type: 'ROLE_UPDATED',
      actor_id: actor.id,
      actor_name: actor.fullName,
      actor_role: actor.role,
      details: { newRole: role, sessionsRevoked: true },
      ip_address: getClientIp(req),
      timestamp: new Date().toISOString()
    });
    db.saveLocalState();

    res.json({ success: true, message: 'User role and permissions updated; existing sessions refreshed/revoked' });
  }
);

// 7. POST /api/v1/identity/users/:userId/reset-password
router.post(
  '/users/:userId/reset-password',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const { userId } = req.params;
    const resetToken = `rst-${crypto.randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    if (db.engine === 'PostgreSQL') {
      const updated = await db.query(
        'UPDATE users SET reset_token = $1, reset_expires_at = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND institution_id = $4 RETURNING id',
        [resetToken, expiresAt, userId, actor.institutionId]
      );
      if (updated.length === 0) {
        res.status(404).json({ error: 'User not found in institution' });
        return;
      }
    }

    const state = db.getLocalState();
    const target = (state.users || []).find(
      (u: any) => u.id === userId && (u.institution_id || u.institutionId) === actor.institutionId
    );
    if (!target && db.engine !== 'PostgreSQL') {
      res.status(404).json({ error: 'User not found in institution' });
      return;
    }
    if (target) {
      target.reset_token = resetToken;
      target.reset_expires_at = expiresAt;
      target.updated_at = new Date().toISOString();
      db.saveLocalState();
    }

    res.json({
      success: true,
      message: 'Password reset token generated',
      resetToken,
      expiresAt
    });
  }
);

// 8. GET /api/v1/identity/policy
router.get('/policy', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT * FROM identity_policies WHERE institution_id = $1 LIMIT 1', [user.institutionId]);
      if (rows.length > 0) {
        res.json({ success: true, policy: { ...getInstitutionPolicy(user.institutionId), ...rows[0] } });
        return;
      }
    } catch {
      // Fallback to default policy object
    }
  }
  const policy = getInstitutionPolicy(user.institutionId);
  res.json({ success: true, policy });
});

// 9. PUT /api/v1/identity/policy
router.put(
  '/policy',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const current = getInstitutionPolicy(actor.institutionId);
    Object.assign(current, req.body || {}, { updated_at: new Date().toISOString() });
    db.saveLocalState();

    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(
          `INSERT INTO identity_policies (
            institution_id, student_prefix, teacher_prefix, staff_prefix, parent_prefix,
            auto_provision_students, auto_provision_teachers, auto_provision_staff, auto_provision_parents,
            require_activation, activation_token_expiry_hours, password_min_length, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP)
          ON CONFLICT (institution_id) DO UPDATE SET
            student_prefix = EXCLUDED.student_prefix,
            teacher_prefix = EXCLUDED.teacher_prefix,
            staff_prefix = EXCLUDED.staff_prefix,
            parent_prefix = EXCLUDED.parent_prefix,
            auto_provision_students = EXCLUDED.auto_provision_students,
            auto_provision_teachers = EXCLUDED.auto_provision_teachers,
            auto_provision_staff = EXCLUDED.auto_provision_staff,
            auto_provision_parents = EXCLUDED.auto_provision_parents,
            require_activation = EXCLUDED.require_activation,
            activation_token_expiry_hours = EXCLUDED.activation_token_expiry_hours,
            password_min_length = EXCLUDED.password_min_length,
            updated_at = CURRENT_TIMESTAMP`,
          [
            actor.institutionId,
            current.student_prefix || 'STU',
            current.teacher_prefix || 'TCH',
            current.staff_prefix || 'STF',
            current.parent_prefix || 'PAR',
            Boolean(current.auto_provision_students ?? true),
            Boolean(current.auto_provision_teachers ?? true),
            Boolean(current.auto_provision_staff ?? true),
            Boolean(current.auto_provision_parents ?? false),
            Boolean(current.require_activation ?? true),
            Number(current.activation_token_expiry_hours || 48),
            Number(current.password_min_length || current.min_password_length || 8)
          ]
        );
      } catch (err: any) {
        console.warn('[Identity Policy PG Update Warning]:', err.message);
      }
    }

    res.json({ success: true, policy: current });
  }
);

// 10. GET /api/v1/identity/audit-logs
router.get('/audit-logs', authenticateToken, requireRole('Super Admin', 'School Admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const actor = req.user!;
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM user_audit_events WHERE institution_id = $1 ORDER BY timestamp DESC LIMIT 200',
        [actor.institutionId]
      );
      res.json({ total: rows.length, logs: rows });
      return;
    } catch (err: any) {
      res.status(500).json({ error: 'Database error fetching identity audit logs', details: err.message });
      return;
    }
  }
  const state = db.getLocalState();
  const logs = (state.user_audit_events || []).filter(
    (e: any) => (e.institution_id || e.institutionId) === actor.institutionId
  );
  res.json({ total: logs.length, logs });
});

export default router;
