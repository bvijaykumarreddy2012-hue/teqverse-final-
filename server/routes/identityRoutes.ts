import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest, hashPassword, requireRole } from '../middleware/auth';
import { getClientIp } from '../utils/clientIp';
import { validateUsername, normalizeMobileNumber } from '../../src/utils/usernameValidation';
import { createInAppNotification } from './serviceRequestRoutes';
import {
  allocateSchoolPublicId,
  generateGuaranteedUniqueUsername,
  resolveActivationChannel,
  detectIdentityDuplicates,
  recordIdentityAccessAudit,
  buildSchoolOnboardingAuditReport,
  buildInitialCredentialMaterial,
  formatMaskedAadhaar,
  registerGlobalIdentityEntry,
  findGlobalIdentityByAadhaar,
  computeAadhaarHmac
} from '../services/identityProvisioningService';
import { isValidEmailAddress, sendAccountCredentialsEmail } from '../services/emailService';

const router = Router();

export function generateSecureTempPassword(): string {
  return `Teq@${crypto.randomInt(100000, 999999)}!`;
}

export async function sendAccountActivationEmail(params: {
  email?: string;
  fullName: string;
  username: string;
  temporaryPassword?: string;
  role: string;
  institutionId: string;
  activationToken: string;
  expiryHours?: number;
  studentName?: string;
  isPasswordReset?: boolean;
}): Promise<{ sent: boolean; reason?: string }> {
  return sendAccountCredentialsEmail(params);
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

export async function upsertGuardianRelationship(params: {
  institutionId: string;
  studentId: string;
  fullName: string;
  phone?: string;
  email?: string;
  relationship: string;
  isPrimary: boolean;
  linkedUserId?: string;
  aadhaarLast4?: string | null;
  aadhaarVerificationStatus?: string;
}): Promise<{ guardianId: string; publicId: string } | null> {
  const fullName = String(params.fullName || '').trim();
  const cleanPhone = normalizeMobileNumber(params.phone || '');
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  if (!params.institutionId || !params.studentId || !fullName || (!cleanPhone && !cleanEmail)) return null;

  if (db.engine === 'PostgreSQL') {
    return null; // Handled transactionally inside PostgreSQL admission path
  }

  const state = db.getLocalState();
  if (!Array.isArray(state.guardian_profiles)) state.guardian_profiles = [];
  if (!Array.isArray(state.student_guardians)) state.student_guardians = [];

  let guardian = state.guardian_profiles.find((g: any) =>
    String(g.institution_id || g.institutionId) === String(params.institutionId) &&
    (
      (cleanPhone && normalizeMobileNumber(g.phone || '') === cleanPhone && String(g.full_name || '').trim().toLowerCase() === fullName.toLowerCase()) ||
      (cleanEmail && String(g.email || '').trim().toLowerCase() === cleanEmail)
    )
  );

  if (!guardian) {
    const publicId = await allocateSchoolPublicId(params.institutionId, 'GUARDIAN');
    guardian = {
      id: `gdn-${crypto.randomUUID()}`,
      public_id: publicId,
      institution_id: params.institutionId,
      full_name: fullName,
      phone: cleanPhone || params.phone || '',
      email: cleanEmail || '',
      aadhaar_last4: params.aadhaarLast4 || null,
      aadhaar_verification_status: params.aadhaarVerificationStatus || 'NOT_VERIFIED',
      linked_user_id: params.linkedUserId || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    state.guardian_profiles.push(guardian);
  } else if (params.linkedUserId && !guardian.linked_user_id) {
    guardian.linked_user_id = params.linkedUserId;
    guardian.updated_at = new Date().toISOString();
  }

  const existingLink = state.student_guardians.find((sg: any) =>
    String(sg.institution_id) === String(params.institutionId) &&
    String(sg.student_id) === String(params.studentId) &&
    String(sg.guardian_id) === String(guardian.id)
  );
  if (!existingLink) {
    state.student_guardians.push({
      id: `sgl-${crypto.randomUUID()}`,
      institution_id: params.institutionId,
      student_id: params.studentId,
      guardian_id: guardian.id,
      relationship: params.relationship || 'Parent',
      is_primary: Boolean(params.isPrimary),
      can_receive_notifications: true,
      created_at: new Date().toISOString()
    });
  }
  db.saveLocalState();
  return { guardianId: String(guardian.id), publicId: String(guardian.public_id) };
}

export async function provisionOrLinkParentAccount(params: {
  institutionId: string;
  studentId: string;
  studentName?: string;
  classGrade?: string;
  section?: string;
  admissionNo?: string;
  studentPublicId?: string | null;
  parentName?: string;
  parentPhone?: string;
  parentEmail?: string;
  parentAadhaar?: string;
  relationship?: string;
  isPrimary?: boolean;
  requireActivation?: boolean;
  expiryHours?: number;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  ipAddress?: string;
}): Promise<{
  userId: string;
  publicId?: string | null;
  username: string;
  email?: string;
  status?: string;
  linkedStudentIds: string[];
  activationChannel?: string;
  invitationSent?: boolean;
  emailSent?: boolean;
  invitationStatus?: string;
  initialPassword?: string;
  createdNew: boolean;
  existingAccountLinked?: boolean;
  crossSchoolLinked?: boolean;
} | null> {
  const { institutionId, studentId, parentName, parentPhone, parentEmail, parentAadhaar, actorId } = params;
  const cleanPhone = normalizeMobileNumber(parentPhone || '');
  const cleanEmail = (parentEmail || '').trim().toLowerCase();
  const hasValidEmail = isValidEmailAddress(cleanEmail);
  const hasValidPhone = Boolean(cleanPhone && cleanPhone.length === 10);
  const cleanStudentId = String(studentId || '').trim();

  // Validate optional parent Aadhaar and check central global_identity_registry for cross-school parent reuse
  let parentAadhaarInfo: { hmac: string | null; last4: string | null; masked: string | null; valid: boolean } = {
    hmac: null,
    last4: null,
    masked: null,
    valid: false
  };
  let globalGuardianUserId: string | null = null;
  if (parentAadhaar && String(parentAadhaar).trim()) {
    const aadhaarComputed = computeAadhaarHmac(parentAadhaar);
    parentAadhaarInfo = aadhaarComputed;
    const globalLookup = await findGlobalIdentityByAadhaar(parentAadhaar);
    const nonGuardianMatch = globalLookup.entries.find(e => e.entityType !== 'GUARDIAN');
    if (nonGuardianMatch) {
      throw new Error('PARENT_AADHAAR_ROLE_CONFLICT: This Aadhaar number is already registered to a student or staff record.');
    }
    const existingGuardianEntry = globalLookup.entries.find(e => e.entityType === 'GUARDIAN');
    if (existingGuardianEntry) {
      globalGuardianUserId = existingGuardianEntry.entityId;
    }
  }

  if (!institutionId || !cleanStudentId || (!hasValidPhone && !hasValidEmail && !parentAadhaarInfo.valid)) return null;

  const fullName = (parentName || 'Parent Guardian').trim();
  const expiryHours = Math.max(1, Math.min(168, Number(params.expiryHours || 48)));
  const now = new Date();
  const initialMat = buildInitialCredentialMaterial(expiryHours);
  const parentTempPassword = hasValidEmail ? generateSecureTempPassword() : null;
  const { salt, hash } = parentTempPassword ? hashPassword(parentTempPassword) : { salt: initialMat.salt, hash: initialMat.hash };
  const activationToken = initialMat.activationToken;
  const expiresAt = initialMat.activationExpiresAt;
  const initialParentStatus = hasValidEmail ? 'Active' : 'Pending Activation';
  const newUserId = `usr-par-${crypto.randomUUID()}`;
  const username = await generateGuaranteedUniqueUsername(institutionId, 'Parent', fullName);
  const activationChannel = resolveActivationChannel({ email: cleanEmail, phone: cleanPhone, role: 'Parent' });

  const childMetaEntry = {
    studentId: cleanStudentId,
    institutionId,
    studentName: String(params.studentName || '').trim(),
    classGrade: String(params.classGrade || '').trim(),
    section: String(params.section || '').trim(),
    admissionNo: String(params.admissionNo || '').trim(),
    publicId: params.studentPublicId || null
  };

  const mergeLinkedChildrenMeta = (rawMeta: any): any[] => {
    const arr = Array.isArray(rawMeta)
      ? rawMeta
      : typeof rawMeta === 'string'
        ? (() => { try { const parsed = JSON.parse(rawMeta); return Array.isArray(parsed) ? parsed : []; } catch { return []; } })()
        : [];
    const filtered = arr.filter((item: any) => String(item?.studentId || '') !== cleanStudentId);
    filtered.push(childMetaEntry);
    return filtered;
  };

  let account: { userId: string; publicId?: string | null; username: string; linkedStudentIds: string[]; createdNew: boolean; crossSchoolLinked?: boolean } | null = null;

  if (db.engine === 'PostgreSQL') {
    account = await db.withTransaction(async (client: any) => {
      const identityLocks = [
        parentAadhaarInfo.hmac && `global:parent:aadhaar:${parentAadhaarInfo.hmac}`,
        cleanPhone && `${institutionId}:parent:phone:${cleanPhone}`,
        cleanEmail && `${institutionId}:parent:email:${cleanEmail}`
      ]
        .filter(Boolean)
        .sort() as string[];
      for (const identityLock of identityLocks) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [identityLock]);
      }

      // 1. Cross-school parent reuse by global Aadhaar guardian identity
      if (globalGuardianUserId) {
        const globalParentRows = await client.query(
          `SELECT id, institution_id, public_id, username, student_id, linked_student_ids, linked_children_meta
             FROM users
            WHERE id = $1 AND LOWER(role) = 'parent'
            FOR UPDATE`,
          [globalGuardianUserId]
        );
        if (globalParentRows.rows.length > 0) {
          const existing = globalParentRows.rows[0];
          let linked: string[] = [];
          if (Array.isArray(existing.linked_student_ids)) linked = existing.linked_student_ids.map(String);
          else if (typeof existing.linked_student_ids === 'string') {
            try { const parsed = JSON.parse(existing.linked_student_ids); if (Array.isArray(parsed)) linked = parsed.map(String); } catch { linked = []; }
          }
          if (existing.student_id) linked.push(String(existing.student_id));
          if (!linked.includes(cleanStudentId)) linked.push(cleanStudentId);
          linked = Array.from(new Set(linked.filter(Boolean)));
          const nextMeta = mergeLinkedChildrenMeta(existing.linked_children_meta);
          await client.query(
            `UPDATE users
                SET linked_student_ids = $1::jsonb,
                    linked_children_meta = $2::jsonb,
                    student_id = COALESCE(NULLIF(student_id, ''), $3),
                    linked_entity_type = 'Parent',
                    linked_entity_id = COALESCE(NULLIF(linked_entity_id, ''), $3),
                    updated_at = NOW()
              WHERE id = $4`,
            [JSON.stringify(linked), JSON.stringify(nextMeta), cleanStudentId, existing.id]
          );
          return {
            userId: String(existing.id),
            publicId: existing.public_id || null,
            username: String(existing.username),
            linkedStudentIds: linked,
            createdNew: false,
            crossSchoolLinked: String(existing.institution_id) !== String(institutionId)
          };
        }
      }

      // 2. Same-school parent reuse by normalized phone or email
      const candidates = await client.query(
        `SELECT id, public_id, username, phone, email, student_id, linked_student_ids, linked_children_meta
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
        const nextMeta = mergeLinkedChildrenMeta(existing.linked_children_meta);
        await client.query(
          "UPDATE users SET linked_student_ids = $1::jsonb, linked_children_meta = $2::jsonb, student_id = COALESCE(NULLIF(student_id, ''), $3), linked_entity_type = 'Parent', linked_entity_id = COALESCE(NULLIF(linked_entity_id, ''), $3), updated_at = NOW() WHERE id = $4 AND institution_id = $5",
          [JSON.stringify(linked), JSON.stringify(nextMeta), cleanStudentId, existing.id, institutionId]
        );
        return { userId: String(existing.id), publicId: existing.public_id || null, username: String(existing.username), linkedStudentIds: linked, createdNew: false, crossSchoolLinked: false };
      }

      // 3. Create new parent account (supports email OR mobile-only onboarding)
      const parentPublicId = await allocateSchoolPublicId(institutionId, 'GUARDIAN', client).catch(() => null);
      await client.query(
        `INSERT INTO users (
          id, public_id, institution_id, username, email, phone, password_hash, password_salt,
          full_name, role, designation, status, is_active, student_id, linked_student_ids, linked_children_meta,
          linked_entity_type, linked_entity_id, activation_token, activation_expires_at,
          activation_channel, recovery_channel, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Parent', $10, $18, TRUE, $11, $12::jsonb, $13::jsonb, 'Parent', $11, $14, $15, $16, $16, $17)`,
        [
          newUserId, parentPublicId, institutionId, username, hasValidEmail ? cleanEmail : '', cleanPhone, hash, salt,
          fullName, params.relationship ? `${params.relationship} / Guardian` : 'Parent / Guardian',
          cleanStudentId, JSON.stringify([cleanStudentId]), JSON.stringify([childMetaEntry]),
          activationToken, expiresAt, activationChannel, actorId || 'system', initialParentStatus
        ]
      );
      if (hasValidEmail) {
        await client.query(`UPDATE users SET must_change_password = TRUE WHERE id = $1`, [newUserId]).catch(() => {});
      }
      return { userId: newUserId, publicId: parentPublicId, username, linkedStudentIds: [cleanStudentId], createdNew: true, crossSchoolLinked: false };
    }, institutionId);
  } else {
    const state = db.getLocalState();

    // 1. Cross-school parent reuse by global Aadhaar guardian identity
    let existingGlobalParent: any = null;
    if (globalGuardianUserId) {
      existingGlobalParent = (state.users || []).find(
        (u: any) => String(u.id) === String(globalGuardianUserId) && String(u.role || '').toLowerCase() === 'parent' && !u.is_deleted && !u.deleted_at
      ) || null;
    }

    if (existingGlobalParent) {
      const linked = Array.isArray(existingGlobalParent.linked_student_ids) ? existingGlobalParent.linked_student_ids.map(String) : [];
      if (existingGlobalParent.student_id) linked.push(String(existingGlobalParent.student_id));
      linked.push(cleanStudentId);
      const uniqueLinked: string[] = [...new Set<string>(linked.map((value: any) => String(value || '')).filter(Boolean))];
      existingGlobalParent.linked_student_ids = uniqueLinked;
      existingGlobalParent.linked_children_meta = mergeLinkedChildrenMeta(existingGlobalParent.linked_children_meta);
      existingGlobalParent.student_id = existingGlobalParent.student_id || cleanStudentId;
      existingGlobalParent.linked_entity_type = 'Parent';
      existingGlobalParent.linked_entity_id = existingGlobalParent.linked_entity_id || cleanStudentId;
      existingGlobalParent.updated_at = now.toISOString();
      db.saveLocalState();
      account = {
        userId: String(existingGlobalParent.id),
        publicId: existingGlobalParent.public_id || null,
        username: String(existingGlobalParent.username),
        linkedStudentIds: uniqueLinked,
        createdNew: false,
        crossSchoolLinked: String(existingGlobalParent.institution_id || existingGlobalParent.institutionId) !== String(institutionId)
      };
    } else {
      // 2. Same-school parent reuse by phone or email
      const matches = (state.users || []).filter((u: any) => {
        if ((u.institution_id || u.institutionId) !== institutionId || String(u.role || '').toLowerCase() !== 'parent') return false;
        if (u.is_deleted || u.deleted_at) return false;
        return Boolean((hasValidPhone && normalizeMobileNumber(u.phone || '') === cleanPhone) ||
          (hasValidEmail && String(u.email || '').trim().toLowerCase() === cleanEmail));
      });
      if (matches.length > 1) throw new Error('PARENT_IDENTITY_CONFLICT: multiple local parent accounts match this guardian.');
      if (matches.length === 1) {
        const existing = matches[0];
        const linked = Array.isArray(existing.linked_student_ids) ? existing.linked_student_ids.map(String) : [];
        if (existing.student_id) linked.push(String(existing.student_id));
        linked.push(cleanStudentId);
        const uniqueLinked: string[] = [...new Set<string>(linked.map((value: any) => String(value || '')).filter((value: string) => Boolean(value)))];
        existing.linked_student_ids = uniqueLinked;
        existing.linked_children_meta = mergeLinkedChildrenMeta(existing.linked_children_meta);
        existing.student_id = existing.student_id || cleanStudentId;
        existing.linked_entity_type = 'Parent';
        existing.linked_entity_id = existing.linked_entity_id || cleanStudentId;
        existing.updated_at = now.toISOString();
        db.saveLocalState();
        account = { userId: String(existing.id), publicId: existing.public_id || null, username: String(existing.username), linkedStudentIds: uniqueLinked, createdNew: false, crossSchoolLinked: false };
      } else {
        const parentPublicId = await allocateSchoolPublicId(institutionId, 'GUARDIAN');
        const localAccount: any = {
          id: newUserId, public_id: parentPublicId, institution_id: institutionId, username,
          email: hasValidEmail ? cleanEmail : '', phone: cleanPhone,
          password_hash: hash, password_salt: salt, full_name: fullName, role: 'Parent',
          designation: params.relationship ? `${params.relationship} / Guardian` : 'Parent / Guardian',
          status: initialParentStatus, is_active: true,
          must_change_password: hasValidEmail,
          student_id: cleanStudentId, linked_student_ids: [cleanStudentId],
          linked_children_meta: [childMetaEntry],
          linked_entity_type: 'Parent',
          linked_entity_id: cleanStudentId, activation_token: activationToken,
          activation_expires_at: expiresAt, activation_channel: activationChannel,
          recovery_channel: activationChannel, created_by: actorId || 'system',
          created_at: now.toISOString(), updated_at: now.toISOString()
        };
        state.users.push(localAccount);
        db.saveLocalState();
        account = { userId: newUserId, publicId: parentPublicId, username, linkedStudentIds: [cleanStudentId], createdNew: true, crossSchoolLinked: false };
      }
    }
  }

  if (!account) return null;

  // Register parent Aadhaar in central global_identity_registry keyed to this guardian userId
  if (parentAadhaar && parentAadhaarInfo.valid) {
    await registerGlobalIdentityEntry({
      entityType: 'GUARDIAN',
      institutionId,
      entityId: account.userId,
      aadhaarNo: parentAadhaar
    });
  }

  await upsertGuardianRelationship({
    institutionId,
    studentId: cleanStudentId,
    fullName,
    phone: cleanPhone,
    email: hasValidEmail ? cleanEmail : '',
    relationship: params.relationship || 'Parent',
    isPrimary: params.isPrimary !== false,
    linkedUserId: account.userId,
    aadhaarLast4: parentAadhaarInfo.last4,
    aadhaarVerificationStatus: parentAadhaarInfo.valid ? 'RECORDED_UNVERIFIED' : 'NOT_VERIFIED'
  });

  if (!account.createdNew) {
    return { ...account, activationChannel, existingAccountLinked: true };
  }

  // Account creation is committed. Delivery failures must not turn a valid admission
  // into an error response while leaving a newly-created parent account orphaned.
  let invitation: { sent: boolean; reason?: string } = hasValidEmail
    ? { sent: false, reason: 'DELIVERY_PENDING' }
    : { sent: true, reason: 'MOBILE_ACTIVATION_READY' };
  if (hasValidEmail) {
    try {
      invitation = await sendAccountCredentialsEmail({
        email: cleanEmail,
        fullName,
        username,
        temporaryPassword: parentTempPassword || undefined,
        role: 'Parent',
        institutionId,
        activationToken,
        expiryHours,
        studentName: params.studentName
      });
    } catch (deliveryError: any) {
      console.error('[Identity] Parent credential email delivery failed:', deliveryError?.message || deliveryError);
      invitation = { sent: false, reason: 'EMAIL_DELIVERY_FAILED' };
    }
  }
  try {
    await createInAppNotification({
      institutionId, recipientUserId: account.userId, recipientRole: 'Parent',
      title: hasValidEmail ? 'Your parent login credentials are ready' : 'Your parent account invitation is ready',
      body: hasValidEmail
        ? `Your parent portal account (${username}) is active. Check your email (${cleanEmail}) for your username and temporary password.`
        : 'Your parent portal account has been created for mobile activation. Complete first-time password setup using your one-time activation code.',
      category: 'INVITATION', priority: 'NORMAL', actionUrl: hasValidEmail ? '/' : '/?activate-account=true',
      sendPush: false,
      dataPayload: { accountUserId: account.userId, role: 'Parent', username, studentId: cleanStudentId, activationChannel, invitationSent: invitation.sent }
    });
  } catch (notificationError: any) {
    console.error('[Identity] Parent invitation notification failed:', notificationError?.message || notificationError);
  }
  return {
    ...account,
    email: hasValidEmail ? cleanEmail : undefined,
    status: initialParentStatus,
    activationChannel,
    invitationSent: invitation.sent,
    emailSent: invitation.sent,
    invitationStatus: invitation.sent ? (hasValidEmail ? 'SENT' : 'MOBILE_ACTIVATION_READY') : invitation.reason,
    ...(hasValidEmail && parentTempPassword && !invitation.sent ? { initialPassword: parentTempPassword } : {}),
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

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const hasValidEmail = isValidEmailAddress(normalizedEmail);
    const normalizedPhone = String(phone || '').trim();
    const hasUsableSuppliedPassword = typeof password === 'string' && password.trim().length >= 6;
    const initialPassword = hasUsableSuppliedPassword ? password.trim() : generateSecureTempPassword();
    const { salt, hash } = hashPassword(initialPassword);
    const activationToken = `act-${crypto.randomBytes(16).toString('hex')}`;
    const activationRequired = (!hasUsableSuppliedPassword && !hasValidEmail) || requireActivation === true;
    const mustChangePassword = !hasUsableSuppliedPassword && hasValidEmail;
    const userStatus = activationRequired ? 'Pending Activation' : 'Active';
    const isActiveFlag = !activationRequired;
    const activationExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const newUserId = `usr-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    let resolvedRoleId: string | null = null;
    if (db.engine === 'PostgreSQL') {
      try {
        const matchedRoleRows = await db.query(
          `SELECT id FROM roles WHERE institution_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) AND COALESCE(is_active, TRUE) = TRUE LIMIT 1`,
          [actor.institutionId, role]
        );
        if (matchedRoleRows.length > 0) {
          resolvedRoleId = String(matchedRoleRows[0].id);
        }
      } catch {
        // Optional role_id linkage
      }
      try {
        await db.query(
          `INSERT INTO users (
            id, institution_id, username, email, password_hash, password_salt,
            full_name, role, role_id, permissions, phone, designation, status, is_active,
            linked_entity_type, linked_entity_id, activation_token, activation_expires_at, is_locked, failed_attempts, created_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15, $16, $17, $18, FALSE, 0, $19)`,
          [
            newUserId,
            actor.institutionId,
            username,
            normalizedEmail,
            hash,
            salt,
            String(fullName).trim(),
            String(role).trim(),
            resolvedRoleId,
            JSON.stringify(permissions || []),
            normalizedPhone,
            String(designation || role).trim(),
            userStatus,
            isActiveFlag,
            linkedEntityType || 'None',
            linkedEntityId || null,
            (activationRequired || hasValidEmail) ? activationToken : null,
            (activationRequired || hasValidEmail) ? activationExpiresAt : null,
            actor.id
          ]
        );

        if (mustChangePassword) {
          await db.query(`UPDATE users SET must_change_password = TRUE WHERE id = $1`, [newUserId]).catch(() => {});
        }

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
            JSON.stringify({
              message: `Provisioned ${role} account '${username}' for ${fullName}`,
              status: userStatus,
              activationRequired
            }),
            getClientIp(req)
          ]
        );
      } catch (err: any) {
        res.status(500).json({ error: 'Database error creating user', details: err.message });
        return;
      }
    } else {
      const localRoleMatch = (state.roles || []).find(
        (r: any) =>
          String(r.institution_id || r.institutionId || actor.institutionId) === String(actor.institutionId) &&
          String(r.name || '').trim().toLowerCase() === String(role).trim().toLowerCase()
      );
      if (localRoleMatch?.id) resolvedRoleId = String(localRoleMatch.id);
    }

    const newUser = {
      id: newUserId,
      institution_id: actor.institutionId,
      username,
      full_name: String(fullName).trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      role: String(role).trim(),
      role_id: resolvedRoleId,
      designation: String(designation || role).trim(),
      password_hash: hash,
      password_salt: salt,
      permissions: permissions || [],
      linked_entity_type: linkedEntityType || 'None',
      linked_entity_id: linkedEntityId,
      status: userStatus,
      is_active: isActiveFlag,
      must_change_password: mustChangePassword,
      activation_token: (activationRequired || hasValidEmail) ? activationToken : undefined,
      activation_expires_at: (activationRequired || hasValidEmail) ? activationExpiresAt : undefined,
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
      details: `Provisioned ${role} account '${username}' for ${fullName} (${userStatus})`,
      timestamp: nowIso
    });
    db.saveLocalState();

    const invitation = (activationRequired || hasValidEmail)
      ? await sendAccountCredentialsEmail({
          email: newUser.email,
          fullName: newUser.full_name,
          username,
          temporaryPassword: initialPassword,
          role: newUser.role,
          institutionId: actor.institutionId,
          activationToken,
          expiryHours: 48
        })
      : { sent: false, reason: 'ACTIVATION_NOT_REQUIRED' };

    const publicOrigin = String(process.env.PUBLIC_APP_URL || process.env.PUBLIC_APP_ORIGIN || '').replace(/\/+$/, '');
    const activationPath = `/?activate=${encodeURIComponent(activationToken)}`;
    const activationUrl = publicOrigin ? `${publicOrigin}${activationPath}` : activationPath;

    res.status(201).json({
      success: true,
      message: activationRequired
        ? `User account '${username}' created and awaiting activation.`
        : invitation.sent
          ? `User account '${username}' created and login credentials sent to ${normalizedEmail}.`
          : `User account '${username}' created and ready for immediate login.`,
      invitation: { sent: invitation.sent, status: invitation.sent ? 'SENT' : invitation.reason },
      emailSent: invitation.sent,
      ...((hasValidEmail && !invitation.sent && !hasUsableSuppliedPassword) ? { initialPassword } : {}),
      ...(activationRequired && !invitation.sent
        ? { activationToken, activationUrl, activationExpiresAt }
        : {}),
      user: {
        id: newUser.id,
        institutionId: actor.institutionId,
        username: newUser.username,
        fullName: newUser.full_name,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
        roleId: resolvedRoleId,
        designation: newUser.designation,
        status: newUser.status,
        isActive: isActiveFlag,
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

// 7b. POST /api/v1/identity/users/:userId/send-credentials
// Generates a fresh temporary password ONLY for this targeted userId, activates the account, and emails username + password.
router.post(
  '/users/:userId/send-credentials',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userId = String(req.params.userId || '').trim();
    const overrideEmail = String(req.body?.email || '').trim().toLowerCase();

    if (overrideEmail && !isValidEmailAddress(overrideEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.', code: 'INVALID_EMAIL_FORMAT' });
      return;
    }

    const tempPassword = generateSecureTempPassword();
    const { salt, hash } = hashPassword(tempPassword);
    const activationToken = `act-${crypto.randomBytes(16).toString('hex')}`;
    const activationExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

    let targetUser: any = null;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `SELECT id, institution_id, username, email, full_name, role, status
           FROM users
          WHERE id = $1 AND institution_id = $2
          LIMIT 1`,
        [userId, actor.institutionId]
      );
      if (!rows.length) {
        res.status(404).json({ error: 'User account not found in this school.', code: 'USER_NOT_FOUND' });
        return;
      }
      targetUser = rows[0];
    } else {
      const state = db.getLocalState();
      targetUser = (state.users || []).find(
        (u: any) => String(u.id) === userId && String(u.institution_id || u.institutionId) === String(actor.institutionId)
      );
      if (!targetUser) {
        res.status(404).json({ error: 'User account not found in this school.', code: 'USER_NOT_FOUND' });
        return;
      }
    }

    const targetRoleLower = String(targetUser.role || '').trim().toLowerCase();
    const actorRoleLower = String(actor.role || '').trim().toLowerCase();
    if (actorRoleLower === 'principal' && ['school admin', 'super admin', 'platform owner', 'developer'].includes(targetRoleLower)) {
      res.status(403).json({ error: 'Principals cannot reset or issue credentials for School Admin or Super Admin accounts.', code: 'FORBIDDEN_ROLE_ESCALATION' });
      return;
    }
    if (actorRoleLower !== 'super admin' && ['super admin', 'platform owner', 'developer'].includes(targetRoleLower)) {
      res.status(403).json({ error: 'Cannot issue credentials for a higher-privilege account.', code: 'FORBIDDEN_ROLE_ESCALATION' });
      return;
    }

    const recipientEmail = overrideEmail || String(targetUser.email || '').trim().toLowerCase();
    if (!isValidEmailAddress(recipientEmail)) {
      res.status(400).json({
        error: 'A valid email address is required on the account (or provided in request) to send login credentials.',
        code: 'VALID_EMAIL_REQUIRED'
      });
      return;
    }

    if (db.engine === 'PostgreSQL') {
      await db.query(
        `UPDATE users
            SET email = $1,
                password_hash = $2,
                password_salt = $3,
                status = 'Active',
                is_active = TRUE,
                is_locked = FALSE,
                failed_attempts = 0,
                must_change_password = TRUE,
                activation_token = $4,
                activation_expires_at = $5,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $6 AND institution_id = $7`,
        [recipientEmail, hash, salt, activationToken, activationExpiresAt, userId, actor.institutionId]
      );
      await db.query(
        `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1, $2, $3, 'CREDENTIALS_EMAILED', $4, $5, $6, $7::jsonb, $8)`,
        [
          `uae-${crypto.randomUUID()}`,
          actor.institutionId,
          userId,
          actor.id,
          actor.fullName,
          actor.role,
          JSON.stringify({ username: targetUser.username, email: recipientEmail }),
          getClientIp(req)
        ]
      ).catch(() => {});
    }

    const localState = db.getLocalState();
    const localTarget = (localState.users || []).find(
      (u: any) => String(u.id) === userId && String(u.institution_id || u.institutionId) === String(actor.institutionId)
    );
    if (localTarget) {
      localTarget.email = recipientEmail;
      localTarget.password_hash = hash;
      localTarget.password_salt = salt;
      localTarget.status = 'Active';
      localTarget.is_active = true;
      localTarget.is_locked = false;
      localTarget.failed_attempts = 0;
      localTarget.must_change_password = true;
      localTarget.activation_token = activationToken;
      localTarget.activation_expires_at = activationExpiresAt;
      localTarget.updated_at = new Date().toISOString();
      localState.user_audit_events = localState.user_audit_events || [];
      localState.user_audit_events.unshift({
        id: `uae-${crypto.randomUUID()}`,
        institution_id: actor.institutionId,
        user_id: userId,
        event_type: 'CREDENTIALS_EMAILED',
        actor_id: actor.id,
        actor_name: actor.fullName,
        actor_role: actor.role,
        details: { username: targetUser.username, email: recipientEmail },
        timestamp: new Date().toISOString()
      });
      db.saveLocalState();
    }

    const delivery = await sendAccountCredentialsEmail({
      email: recipientEmail,
      fullName: String(targetUser.full_name || targetUser.username),
      username: String(targetUser.username),
      temporaryPassword: tempPassword,
      role: String(targetUser.role || 'User'),
      institutionId: actor.institutionId,
      activationToken,
      expiryHours: 48,
      isPasswordReset: true
    });

    res.json({
      success: true,
      userId,
      username: targetUser.username,
      email: recipientEmail,
      emailSent: delivery.sent,
      emailStatus: delivery.sent ? 'SENT' : delivery.reason,
      ...(delivery.sent ? {} : { initialPassword: tempPassword })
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

// 11. POST /api/v1/identity/duplicate-check
// Lawful, privacy-preserving duplicate detection for admission & staff hiring.
// Cross-school checks return minimum disclosure only (zero PII from other institutions).
router.post(
  '/duplicate-check',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal', 'Receptionist'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const entityType = String(req.body?.entityType || 'student').toLowerCase() === 'staff' ? 'staff' : 'student';
    try {
      const result = await detectIdentityDuplicates({
        institutionId: actor.institutionId,
        entityType,
        excludeEntityId: req.body?.excludeEntityId,
        aadhaarNo: req.body?.aadhaarNo,
        altIdentityType: req.body?.altIdentityType,
        altIdentityRef: req.body?.altIdentityRef,
        fullName: req.body?.fullName,
        dob: req.body?.dob,
        actor: { id: actor.id, fullName: actor.fullName, role: actor.role },
        ipAddress: getClientIp(req)
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      if (err?.code === 'INVALID_AADHAAR_FORMAT' || err?.code === 'INVALID_AADHAAR_PLACEHOLDER') {
        res.status(400).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Duplicate identity check failed.' });
    }
  }
);

// 12. GET /api/v1/identity/duplicate-reviews
router.get(
  '/duplicate-reviews',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          `SELECT * FROM identity_duplicate_reviews WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 100`,
          [actor.institutionId]
        );
        res.json({ success: true, reviews: rows });
        return;
      } catch {
        // Fallback cleanly if table not migrated yet
      }
    }
    const state = db.getLocalState();
    const reviews = (state.identity_duplicate_reviews || []).filter(
      (r: any) => String(r.institution_id) === String(actor.institutionId)
    );
    res.json({ success: true, reviews });
  }
);

// 13. PUT /api/v1/identity/duplicate-reviews/:reviewId
router.put(
  '/duplicate-reviews/:reviewId',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const reviewId = String(req.params.reviewId || '').trim();
    const rawDecision = String(req.body?.decision || req.body?.status || '').trim().toUpperCase();
    const decision = rawDecision === 'RESOLVED' ? 'RESOLVED_EXISTING' : rawDecision;
    const notes = String(req.body?.notes || req.body?.resolutionNotes || '').trim();

    if (!['APPROVED_OVERRIDE', 'RESOLVED_EXISTING', 'REJECTED'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be APPROVED_OVERRIDE, RESOLVED_EXISTING, or REJECTED.', code: 'INVALID_DECISION' });
      return;
    }

    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          `UPDATE identity_duplicate_reviews
              SET status = $1, reviewed_by = $2, reviewed_by_name = $3, review_notes = $4, reviewed_at = NOW(), updated_at = NOW()
            WHERE id = $5 AND institution_id = $6
            RETURNING *`,
          [decision, actor.id, actor.fullName, notes, reviewId, actor.institutionId]
        );
        if (!rows.length) {
          res.status(404).json({ error: 'Duplicate review record not found in this school.', code: 'REVIEW_NOT_FOUND' });
          return;
        }
        await recordIdentityAccessAudit({
          institutionId: actor.institutionId,
          actorId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'DUPLICATE_REVIEW_DECISION',
          entityType: rows[0].entity_type,
          entityId: reviewId,
          outcome: decision,
          metadata: { notes },
          ipAddress: getClientIp(req)
        });
        res.json({ success: true, review: rows[0] });
        return;
      } catch (err: any) {
        res.status(500).json({ error: 'Could not update duplicate review.', details: err.message });
        return;
      }
    }

    const state = db.getLocalState();
    const review = (state.identity_duplicate_reviews || []).find(
      (r: any) => String(r.id) === reviewId && String(r.institution_id) === String(actor.institutionId)
    );
    if (!review) {
      res.status(404).json({ error: 'Duplicate review record not found in this school.', code: 'REVIEW_NOT_FOUND' });
      return;
    }
    review.status = decision;
    review.reviewed_by = actor.id;
    review.reviewed_by_name = actor.fullName;
    review.review_notes = notes;
    review.reviewed_at = new Date().toISOString();
    review.updated_at = new Date().toISOString();
    db.saveLocalState();

    await recordIdentityAccessAudit({
      institutionId: actor.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'DUPLICATE_REVIEW_DECISION',
      entityType: review.entity_type,
      entityId: reviewId,
      outcome: decision,
      metadata: { notes },
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, review });
  }
);

// 14. GET /api/v1/identity/onboarding-overview
// Admin User Management & Identity Dashboard summary (zero full Aadhaar, zero password hashes/salts).
router.get(
  '/onboarding-overview',
  authenticateToken,
  requireRole('Platform Owner', 'Developer', 'Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const instId = actor.institutionId;

    let studentsRaw: any[] = [];
    let staffRaw: any[] = [];
    let usersRaw: any[] = [];
    let guardiansRaw: any[] = [];
    let reviewsRaw: any[] = [];

    if (db.engine === 'PostgreSQL') {
      try {
        [studentsRaw, staffRaw, usersRaw] = await Promise.all([
          db.query('SELECT * FROM students WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY created_at DESC', [instId]),
          db.query('SELECT * FROM staff WHERE institution_id = $1 ORDER BY created_at DESC', [instId]),
          db.query('SELECT id, public_id, institution_id, username, email, phone, full_name, role, designation, status, is_active, is_locked, linked_entity_type, linked_entity_id, student_id, linked_student_ids, activation_channel, recovery_channel, reset_token, reset_expires_at, last_login_at, created_at FROM users WHERE institution_id = $1 ORDER BY created_at DESC', [instId])
        ]);
        guardiansRaw = await db.query('SELECT id, public_id, full_name, phone, email, aadhaar_last4, aadhaar_verification_status, linked_user_id FROM guardian_profiles WHERE institution_id = $1 ORDER BY created_at DESC', [instId]).catch(() => []);
        reviewsRaw = await db.query('SELECT * FROM identity_duplicate_reviews WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 100', [instId]).catch(() => []);
      } catch (err: any) {
        res.status(500).json({ error: 'Could not load onboarding overview.', details: err.message });
        return;
      }
    } else {
      const state = db.getLocalState();
      studentsRaw = (state.students || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(instId) && !(s.is_deleted || s.isDeleted));
      staffRaw = (state.staff || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(instId));
      usersRaw = (state.users || []).filter((u: any) => String(u.institution_id || u.institutionId) === String(instId) && !(u.is_deleted || u.deleted_at));
      guardiansRaw = (state.guardian_profiles || []).filter((g: any) => String(g.institution_id || g.institutionId) === String(instId));
      reviewsRaw = (state.identity_duplicate_reviews || []).filter((r: any) => String(r.institution_id) === String(instId));
    }

    const userByStudentId = new Map<string, any>();
    const userByStaffId = new Map<string, any>();
    const parentUsers: any[] = [];
    const pendingActivations: any[] = [];
    const recoveryRequests: any[] = [];

    for (const u of usersRaw) {
      const roleLower = String(u.role || '').toLowerCase();
      const linkedType = String(u.linked_entity_type || '').toLowerCase();
      const linkedId = String(u.linked_entity_id || u.student_id || '');
      const statusStr = String(u.status || 'Active');

      if (roleLower === 'student' || linkedType === 'student') {
        if (linkedId) userByStudentId.set(linkedId, u);
        if (u.student_id) userByStudentId.set(String(u.student_id), u);
      }
      if (['teacher', 'staff'].includes(linkedType)) {
        if (linkedId) userByStaffId.set(linkedId, u);
      }
      if (roleLower === 'parent') {
        const linkedArr: string[] = Array.isArray(u.linked_student_ids)
          ? u.linked_student_ids.map(String)
          : typeof u.linked_student_ids === 'string'
            ? (() => { try { const p = JSON.parse(u.linked_student_ids); return Array.isArray(p) ? p.map(String) : []; } catch { return []; } })()
            : [];
        if (u.student_id && !linkedArr.includes(String(u.student_id))) linkedArr.push(String(u.student_id));
        const linkedStudentsList = linkedArr.map(sid => {
          const st = studentsRaw.find((s: any) => String(s.id) === sid);
          return st ? { id: st.id, admissionNo: st.admission_no || st.admissionNo, name: `${st.first_name || st.firstName || ''} ${st.last_name || st.lastName || ''}`.trim(), classGrade: st.class_grade || st.classGrade } : { id: sid, admissionNo: '', name: sid, classGrade: '' };
        });
        parentUsers.push({
          userId: u.id,
          publicId: u.public_id || null,
          username: u.username,
          fullName: u.full_name,
          phone: u.phone || '',
          email: u.email || '',
          status: statusStr,
          activationChannel: u.activation_channel || (u.email ? 'EMAIL' : 'MOBILE_OTP'),
          linkedStudentIds: linkedArr,
          linkedStudents: linkedStudentsList,
          linkedChildren: linkedStudentsList
        });
      }

      if (statusStr.toLowerCase().includes('pending') || statusStr.toLowerCase() === 'provisioning required') {
        pendingActivations.push({
          userId: u.id,
          username: u.username,
          fullName: u.full_name,
          role: u.role,
          status: statusStr,
          activationChannel: u.activation_channel || (u.email ? 'EMAIL' : u.phone ? 'MOBILE_OTP' : 'ADMIN_GUARDIAN_HANDOVER'),
          createdAt: u.created_at
        });
      }
      if (u.reset_token) {
        recoveryRequests.push({
          userId: u.id,
          username: u.username,
          fullName: u.full_name,
          role: u.role,
          recoveryChannel: u.recovery_channel || (u.email ? 'EMAIL' : 'MOBILE_OTP'),
          expiresAt: u.reset_expires_at || null
        });
      }
    }

    const students = studentsRaw.map((s: any) => {
      const linkedLogin = userByStudentId.get(String(s.id));
      const last4 = s.aadhaar_last4 || (String(s.aadhaar_no || s.aadhaarNo || '').replace(/\D/g, '').slice(-4) || null);
      const displayName = `${s.first_name || s.firstName || ''} ${s.last_name || s.lastName || ''}`.trim();
      const loginStatus = linkedLogin?.status || 'Not Provisioned';
      return {
        id: s.id,
        publicId: s.public_id || s.publicId || null,
        admissionNo: s.admission_no || s.admissionNo || '',
        name: displayName,
        fullName: displayName,
        classGrade: s.class_grade || s.classGrade || '',
        section: s.section || 'A',
        aadhaarMasked: formatMaskedAadhaar(last4),
        aadhaarVerificationStatus: s.aadhaar_verification_status || 'NOT_VERIFIED',
        altIdentityType: s.alt_identity_type || null,
        altIdentityRef: s.alt_identity_ref || null,
        provisioningStatus: linkedLogin ? 'PROVISIONED' : (s.provisioning_status || 'MISSING_LOGIN'),
        loginUserId: linkedLogin?.id || null,
        accountUserId: linkedLogin?.id || null,
        username: linkedLogin?.username || null,
        loginStatus,
        accountStatus: loginStatus,
        activationChannel: linkedLogin?.activation_channel || null
      };
    });

    const staff = staffRaw.map((st: any) => {
      const linkedLogin = userByStaffId.get(String(st.id));
      const last4 = st.aadhaar_last4 || (String(st.aadhaar_no || st.aadhaarNo || '').replace(/\D/g, '').slice(-4) || null);
      const displayName = st.name || st.full_name || '';
      const loginStatus = linkedLogin?.status || 'Not Provisioned';
      return {
        id: st.id,
        publicId: st.public_id || st.publicId || null,
        empId: st.emp_id || st.empId || '',
        name: displayName,
        fullName: displayName,
        role: st.role || 'Staff',
        department: st.department || '',
        designation: st.designation || '',
        aadhaarMasked: formatMaskedAadhaar(last4),
        aadhaarVerificationStatus: st.aadhaar_verification_status || 'NOT_VERIFIED',
        altIdentityType: st.alt_identity_type || null,
        altIdentityRef: st.alt_identity_ref || null,
        provisioningStatus: linkedLogin ? 'PROVISIONED' : (st.provisioning_status || 'MISSING_LOGIN'),
        loginUserId: linkedLogin?.id || null,
        accountUserId: linkedLogin?.id || null,
        username: linkedLogin?.username || null,
        loginStatus,
        accountStatus: loginStatus,
        activationChannel: linkedLogin?.activation_channel || null
      };
    });

    const failedProvisioning = [
      ...students.filter(s => s.provisioningStatus !== 'PROVISIONED').map(s => ({ entityType: 'student' as const, entityId: s.id, publicId: s.publicId, label: `${s.fullName} (${s.admissionNo})`, status: s.provisioningStatus })),
      ...staff.filter(s => s.provisioningStatus !== 'PROVISIONED').map(s => ({ entityType: 'staff' as const, entityId: s.id, publicId: s.publicId, label: `${s.fullName} (${s.empId})`, status: s.provisioningStatus }))
    ];

    const state = db.getLocalState();
    const instList = (state.institutions || []).filter((i: any) => String(i.id) === String(instId));
    const audit = buildSchoolOnboardingAuditReport({
      scope: 'INSTITUTION',
      institutions: instList.length ? instList : [{ id: instId }],
      students: studentsRaw,
      staff: staffRaw,
      users: usersRaw,
      guardianProfiles: guardiansRaw
    });

    const studentsProvisioned = students.filter(s => Boolean(s.accountUserId)).length;
    const staffProvisioned = staff.filter(st => Boolean(st.accountUserId)).length;
    const pendingDuplicateReviewsCount = reviewsRaw.filter((r: any) => String(r.status || 'PENDING').toUpperCase() === 'PENDING').length;

    res.json({
      success: true,
      summary: {
        totalStudents: students.length,
        studentsProvisioned,
        studentsMissingLogin: students.length - studentsProvisioned,
        totalParents: parentUsers.length,
        totalStaff: staff.length,
        staffProvisioned,
        staffMissingLogin: staff.length - staffProvisioned,
        pendingActivationsCount: pendingActivations.length,
        pendingDuplicateReviewsCount,
        recoveryRequestsCount: recoveryRequests.length
      },
      students,
      parents: parentUsers,
      staff,
      duplicateReviews: reviewsRaw,
      duplicateWarnings: reviewsRaw,
      pendingActivations,
      recoveryRequests,
      failedProvisioning,
      auditSummary: audit.summary
    });
  }
);

// 15. POST /api/v1/identity/provisioning/retry
// Safe idempotent retry to provision missing login credentials for an existing student or staff record
// without ever creating duplicate student, staff, or user rows.
router.post(
  '/provisioning/retry',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const entityType = String(req.body?.entityType || '').toLowerCase();
    const entityId = String(req.body?.entityId || '').trim();
    if (!['student', 'staff'].includes(entityType) || !entityId) {
      res.status(400).json({ error: 'entityType (student|staff) and entityId are required.', code: 'VALIDATION_ERROR' });
      return;
    }

    const policy = getInstitutionPolicy(actor.institutionId);
    const expiryHours = Number(policy.activation_token_expiry_hours || 48);
    const state = db.getLocalState();

    if (entityType === 'student') {
      let student: any = null;
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query('SELECT * FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1', [entityId, actor.institutionId]);
        student = rows[0] || null;
      } else {
        student = (state.students || []).find((s: any) => String(s.id) === entityId && String(s.institution_id || s.institutionId) === String(actor.institutionId) && !(s.is_deleted || s.isDeleted));
      }
      if (!student) {
        res.status(404).json({ error: 'Student record not found in this school.', code: 'STUDENT_NOT_FOUND' });
        return;
      }

      // Idempotent check: reuse if login already exists
      let existingUser: any = null;
      if (db.engine === 'PostgreSQL') {
        const uRows = await db.query(
          `SELECT id, username, role, status, activation_channel FROM users WHERE institution_id = $1 AND linked_entity_type = 'Student' AND linked_entity_id = $2 LIMIT 1`,
          [actor.institutionId, entityId]
        );
        existingUser = uRows[0] || null;
      } else {
        existingUser = (state.users || []).find((u: any) =>
          String(u.institution_id || u.institutionId) === String(actor.institutionId) &&
          String(u.linked_entity_type || '') === 'Student' &&
          String(u.linked_entity_id || '') === entityId
        );
      }

      if (existingUser) {
        student.provisioning_status = 'PROVISIONED';
        db.saveLocalState();
        const acctPayload = {
          userId: existingUser.id,
          username: existingUser.username,
          role: 'Student',
          status: existingUser.status,
          activationChannel: existingUser.activation_channel || 'ADMIN_GUARDIAN_HANDOVER'
        };
        res.json({
          success: true,
          alreadyProvisioned: true,
          account: acctPayload,
          provisionedAccount: acctPayload
        });
        return;
      }

      const fullName = `${student.first_name || student.firstName || ''} ${student.last_name || student.lastName || ''}`.trim() || 'Student';
      const username = await generateGuaranteedUniqueUsername(actor.institutionId, 'Student', student.first_name || student.firstName || fullName);
      const userId = `usr-${crypto.randomUUID()}`;
      const { salt, hash, activationToken, activationExpiresAt } = buildInitialCredentialMaterial(expiryHours);
      const email = String(student.student_email || '').trim().toLowerCase();
      const phone = normalizeMobileNumber(student.parent_phone || student.parentPhone || '');
      const activationChannel = resolveActivationChannel({ email, phone, role: 'Student' });

      if (db.engine === 'PostgreSQL') {
        await db.query(
          `INSERT INTO users (
            id, institution_id, username, email, password_hash, password_salt, full_name, role, designation, phone,
            status, is_active, is_locked, failed_attempts, linked_entity_type, linked_entity_id, student_id,
            activation_token, activation_expires_at, activation_channel, recovery_channel, created_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Student', $8, $9, 'Pending Activation', TRUE, FALSE, 0, 'Student', $10, $10, $11, $12, $13, $13, $14)`,
          [userId, actor.institutionId, username, email, hash, salt, fullName, `Scholar (${student.class_grade || ''}-${student.section || 'A'})`, phone, entityId, activationToken, activationExpiresAt, activationChannel, actor.id]
        );
        await db.query(`UPDATE students SET provisioning_status = 'PROVISIONED', updated_at = NOW() WHERE id = $1 AND institution_id = $2`, [entityId, actor.institutionId]).catch(() => {});
      } else {
        state.users.push({
          id: userId, institution_id: actor.institutionId, username, email, password_hash: hash, password_salt: salt,
          full_name: fullName, role: 'Student', designation: `Scholar (${student.class_grade || ''}-${student.section || 'A'})`,
          phone, status: 'Pending Activation', is_active: true, is_locked: false, failed_attempts: 0,
          linked_entity_type: 'Student', linked_entity_id: entityId, student_id: entityId,
          activation_token: activationToken, activation_expires_at: activationExpiresAt,
          activation_channel: activationChannel, recovery_channel: activationChannel,
          created_by: actor.id, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
        });
        student.provisioning_status = 'PROVISIONED';
        db.saveLocalState();
      }

      const parentResult = await provisionOrLinkParentAccount({
        institutionId: actor.institutionId,
        studentId: entityId,
        studentName: fullName,
        parentName: student.father_name || student.parent_name || 'Parent Guardian',
        parentPhone: student.father_phone || student.parent_phone || '',
        parentEmail: student.father_email || student.parent_email || '',
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        ipAddress: getClientIp(req)
      });

      const acctPayload = { userId, username, role: 'Student', status: 'Pending Activation', activationChannel };
      res.status(200).json({
        success: true,
        retried: true,
        account: acctPayload,
        provisionedAccount: acctPayload,
        parentAccount: parentResult
      });
      return;
    }

    // Staff retry
    let staffRow: any = null;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query('SELECT * FROM staff WHERE id = $1 AND institution_id = $2 LIMIT 1', [entityId, actor.institutionId]);
      staffRow = rows[0] || null;
    } else {
      staffRow = (state.staff || []).find((s: any) => String(s.id) === entityId && String(s.institution_id || s.institutionId) === String(actor.institutionId));
    }
    if (!staffRow) {
      res.status(404).json({ error: 'Staff record not found in this school.', code: 'STAFF_NOT_FOUND' });
      return;
    }

    const role = String(staffRow.role || 'Staff');
    const prefixType = role === 'Teacher' || role === 'Class Teacher' ? 'Teacher' : 'Staff';
    let existingStaffUser: any = null;
    if (db.engine === 'PostgreSQL') {
      const uRows = await db.query(
        `SELECT id, username, role, status, activation_channel FROM users WHERE institution_id = $1 AND linked_entity_type IN ('Teacher','Staff') AND linked_entity_id = $2 LIMIT 1`,
        [actor.institutionId, entityId]
      );
      existingStaffUser = uRows[0] || null;
    } else {
      existingStaffUser = (state.users || []).find((u: any) =>
        String(u.institution_id || u.institutionId) === String(actor.institutionId) &&
        ['Teacher', 'Staff'].includes(String(u.linked_entity_type || '')) &&
        String(u.linked_entity_id || '') === entityId
      );
    }

    if (existingStaffUser) {
      staffRow.provisioning_status = 'PROVISIONED';
      db.saveLocalState();
      const acctPayload = {
        userId: existingStaffUser.id,
        username: existingStaffUser.username,
        role: existingStaffUser.role,
        status: existingStaffUser.status,
        activationChannel: existingStaffUser.activation_channel || 'EMAIL'
      };
      res.json({
        success: true,
        alreadyProvisioned: true,
        account: acctPayload,
        provisionedAccount: acctPayload
      });
      return;
    }

    const username = await generateGuaranteedUniqueUsername(actor.institutionId, prefixType, staffRow.name || 'staff');
    const userId = `usr-${crypto.randomUUID()}`;
    const { salt, hash, activationToken, activationExpiresAt } = buildInitialCredentialMaterial(expiryHours);
    const email = String(staffRow.email || '').trim().toLowerCase();
    const phone = normalizeMobileNumber(staffRow.phone || '');
    const activationChannel = resolveActivationChannel({ email, phone, role });

    if (db.engine === 'PostgreSQL') {
      await db.query(
        `INSERT INTO users (
          id, institution_id, username, email, password_hash, password_salt, full_name, role, designation, phone,
          status, is_active, is_locked, failed_attempts, linked_entity_type, linked_entity_id,
          activation_token, activation_expires_at, activation_channel, recovery_channel, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Pending Activation', TRUE, FALSE, 0, $11, $12, $13, $14, $15, $15, $16)`,
        [userId, actor.institutionId, username, email, hash, salt, staffRow.name, role, staffRow.designation || role, phone, prefixType, entityId, activationToken, activationExpiresAt, activationChannel, actor.id]
      );
      await db.query(`UPDATE staff SET provisioning_status = 'PROVISIONED', updated_at = NOW() WHERE id = $1 AND institution_id = $2`, [entityId, actor.institutionId]).catch(() => {});
    } else {
      state.users.push({
        id: userId, institution_id: actor.institutionId, username, email, password_hash: hash, password_salt: salt,
        full_name: staffRow.name, role, designation: staffRow.designation || role, phone,
        status: 'Pending Activation', is_active: true, is_locked: false, failed_attempts: 0,
        linked_entity_type: prefixType, linked_entity_id: entityId,
        activation_token: activationToken, activation_expires_at: activationExpiresAt,
        activation_channel: activationChannel, recovery_channel: activationChannel,
        created_by: actor.id, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
      });
      staffRow.provisioning_status = 'PROVISIONED';
      db.saveLocalState();
    }

    const staffAcctPayload = { userId, username, role, status: 'Pending Activation', activationChannel };
    res.status(200).json({
      success: true,
      retried: true,
      account: staffAcctPayload,
      provisionedAccount: staffAcctPayload
    });
  }
);

// 16. POST /api/v1/identity/users/:userId/handover-activation
// School-admin-controlled one-time activation handover for students/parents/staff without email.
// Never creates or returns plaintext passwords; issues a single-use expiring activation token only.
router.post(
  '/users/:userId/handover-activation',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userId = String(req.params.userId || '').trim();
    const guardianVerified = Boolean(req.body?.guardianVerified);
    const channel = String(req.body?.channel || 'ADMIN_GUARDIAN_HANDOVER').toUpperCase();
    const activationToken = `act-${crypto.randomBytes(20).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `UPDATE users
            SET activation_token = $1, activation_expires_at = $2, status = 'Pending Activation',
                activation_channel = $3, handover_verified_by = $4, handover_verified_at = NOW(), updated_at = NOW()
          WHERE id = $5 AND institution_id = $6
          RETURNING id, username, full_name, role`,
        [activationToken, expiresAt, channel, actor.id, userId, actor.institutionId]
      );
      if (!rows.length) {
        res.status(404).json({ error: 'User account not found in this school.', code: 'USER_NOT_FOUND' });
        return;
      }
      await recordIdentityAccessAudit({
        institutionId: actor.institutionId,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'ADMIN_ACTIVATION_HANDOVER_ISSUED',
        entityType: 'user',
        entityId: userId,
        outcome: 'ISSUED',
        metadata: { channel, guardianVerified },
        ipAddress: getClientIp(req)
      });
      res.json({
        success: true,
        userId: rows[0].id,
        username: rows[0].username,
        role: rows[0].role,
        activationToken,
        expiresAt,
        channel,
        activationChannel: channel,
        guardianVerified
      });
      return;
    }

    const state = db.getLocalState();
    const target = (state.users || []).find(
      (u: any) => String(u.id) === userId && String(u.institution_id || u.institutionId) === String(actor.institutionId)
    );
    if (!target) {
      res.status(404).json({ error: 'User account not found in this school.', code: 'USER_NOT_FOUND' });
      return;
    }
    target.activation_token = activationToken;
    target.activation_expires_at = expiresAt;
    target.status = 'Pending Activation';
    target.activation_channel = channel;
    target.handover_verified_by = actor.id;
    target.handover_verified_at = new Date().toISOString();
    target.updated_at = new Date().toISOString();
    db.saveLocalState();

    await recordIdentityAccessAudit({
      institutionId: actor.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'ADMIN_ACTIVATION_HANDOVER_ISSUED',
      entityType: 'user',
      entityId: userId,
      outcome: 'ISSUED',
      metadata: { channel, guardianVerified },
      ipAddress: getClientIp(req)
    });

    res.json({
      success: true,
      userId: target.id,
      username: target.username,
      role: target.role,
      activationToken,
      expiresAt,
      channel,
      activationChannel: channel,
      guardianVerified
    });
  }
);

// 17. GET /api/v1/identity/onboarding-audit
// Strictly read-only existing school & account audit (zero writes, zero credential exposure).
router.get(
  '/onboarding-audit',
  authenticateToken,
  requireRole('Platform Owner', 'Developer', 'Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const isPlatformScope = ['Platform Owner', 'Developer'].includes(actor.role) && req.query.scope === 'platform';

    let institutions: any[] = [];
    let students: any[] = [];
    let staff: any[] = [];
    let users: any[] = [];
    let guardians: any[] = [];

    if (db.engine === 'PostgreSQL') {
      if (isPlatformScope) {
        [institutions, students, staff, users] = await Promise.all([
          db.query('SELECT id, code, name FROM institutions'),
          db.query('SELECT id, public_id, institution_id, admission_no, first_name, last_name, parent_name, parent_phone, parent_email, father_name, father_phone, father_email, aadhaar_hmac, provisioning_status, is_deleted FROM students'),
          db.query('SELECT id, public_id, institution_id, emp_id, name, role, status, aadhaar_hmac, provisioning_status FROM staff'),
          db.query('SELECT id, institution_id, username, email, phone, full_name, role, status, is_active, linked_entity_type, linked_entity_id, student_id, linked_student_ids, (password_hash IS NOT NULL AND password_hash <> \'\') AS password_hash, (password_salt IS NOT NULL AND password_salt <> \'\') AS password_salt FROM users')
        ]);
        guardians = await db.query('SELECT id, institution_id FROM guardian_profiles').catch(() => []);
      } else {
        [institutions, students, staff, users] = await Promise.all([
          db.query('SELECT id, code, name FROM institutions WHERE id = $1', [actor.institutionId]),
          db.query('SELECT id, public_id, institution_id, admission_no, first_name, last_name, parent_name, parent_phone, parent_email, father_name, father_phone, father_email, aadhaar_hmac, provisioning_status, is_deleted FROM students WHERE institution_id = $1', [actor.institutionId]),
          db.query('SELECT id, public_id, institution_id, emp_id, name, role, status, aadhaar_hmac, provisioning_status FROM staff WHERE institution_id = $1', [actor.institutionId]),
          db.query('SELECT id, institution_id, username, email, phone, full_name, role, status, is_active, linked_entity_type, linked_entity_id, student_id, linked_student_ids, (password_hash IS NOT NULL AND password_hash <> \'\') AS password_hash, (password_salt IS NOT NULL AND password_salt <> \'\') AS password_salt FROM users WHERE institution_id = $1', [actor.institutionId])
        ]);
        guardians = await db.query('SELECT id, institution_id FROM guardian_profiles WHERE institution_id = $1', [actor.institutionId]).catch(() => []);
      }
    } else {
      const state = db.getLocalState();
      institutions = isPlatformScope ? (state.institutions || []) : (state.institutions || []).filter((i: any) => String(i.id) === String(actor.institutionId));
      students = isPlatformScope ? (state.students || []) : (state.students || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(actor.institutionId));
      staff = isPlatformScope ? (state.staff || []) : (state.staff || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(actor.institutionId));
      users = isPlatformScope ? (state.users || []) : (state.users || []).filter((u: any) => String(u.institution_id || u.institutionId) === String(actor.institutionId));
      guardians = isPlatformScope ? (state.guardian_profiles || []) : (state.guardian_profiles || []).filter((g: any) => String(g.institution_id || g.institutionId) === String(actor.institutionId));
    }

    const report = buildSchoolOnboardingAuditReport({
      scope: isPlatformScope ? 'PLATFORM' : 'INSTITUTION',
      institutions,
      students,
      staff,
      users,
      guardianProfiles: guardians
    });

    res.json({ success: true, readOnly: true, report });
  }
);

// 18. GET /api/v1/identity/parent/children
// Returns ONLY the authenticated Parent's authorized linked children across the same school
// or multiple TEQVERSE schools (supports parent child-switcher without ever exposing unlinked students).
router.get(
  '/parent/children',
  authenticateToken,
  requireRole('Parent'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    let linkedIds: string[] = [];
    let children: Array<{
      studentId: string;
      publicId: string | null;
      admissionNo: string;
      studentName: string;
      classGrade: string;
      section: string;
      institutionId: string;
      institutionName: string;
    }> = [];

    if (db.engine === 'PostgreSQL') {
      const userRows = await db.query(
        'SELECT student_id, linked_student_ids FROM users WHERE id = $1 LIMIT 1',
        [actor.id]
      );
      const u = userRows[0];
      if (u) {
        const arr = Array.isArray(u.linked_student_ids)
          ? u.linked_student_ids.map(String)
          : typeof u.linked_student_ids === 'string'
            ? (() => { try { const parsed = JSON.parse(u.linked_student_ids); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; } })()
            : [];
        if (u.student_id) arr.push(String(u.student_id));
        linkedIds = Array.from(new Set(arr.filter(Boolean)));
      }
      if (linkedIds.length > 0) {
        const rows = await db.query(
          `SELECT s.id, s.public_id, s.admission_no, s.first_name, s.last_name, s.class_grade, s.section, s.institution_id, i.name AS institution_name
             FROM students s
             LEFT JOIN institutions i ON i.id = s.institution_id
            WHERE s.id = ANY($1::text[]) AND COALESCE(s.is_deleted, FALSE) = FALSE
            ORDER BY s.first_name ASC`,
          [linkedIds]
        );
        children = rows.map((s: any) => ({
          studentId: String(s.id),
          publicId: s.public_id || null,
          admissionNo: String(s.admission_no || ''),
          studentName: `${s.first_name || ''} ${s.last_name || ''}`.trim(),
          classGrade: String(s.class_grade || ''),
          section: String(s.section || ''),
          institutionId: String(s.institution_id || ''),
          institutionName: String(s.institution_name || '')
        }));
      }
    } else {
      const state = db.getLocalState();
      const u = (state.users || []).find((row: any) => String(row.id) === String(actor.id));
      if (u) {
        const arr = Array.isArray(u.linked_student_ids) ? u.linked_student_ids.map(String) : [];
        if (u.student_id) arr.push(String(u.student_id));
        linkedIds = Array.from(new Set(arr.filter(Boolean)));
      }
      const instMap = new Map<string, string>(
        (state.institutions || []).map((inst: any) => [String(inst.id), String(inst.name || inst.id)])
      );
      children = (state.students || [])
        .filter((s: any) => linkedIds.includes(String(s.id)) && !(s.is_deleted || s.isDeleted))
        .map((s: any) => {
          const instId = String(s.institution_id || s.institutionId || '');
          return {
            studentId: String(s.id),
            publicId: s.public_id || s.publicId || null,
            admissionNo: String(s.admission_no || s.admissionNo || ''),
            studentName: `${s.first_name || s.firstName || ''} ${s.last_name || s.lastName || ''}`.trim(),
            classGrade: String(s.class_grade || s.classGrade || ''),
            section: String(s.section || ''),
            institutionId: instId,
            institutionName: instMap.get(instId) || instId
          };
        });
    }

    res.json({
      success: true,
      parentUserId: actor.id,
      total: children.length,
      children
    });
  }
);

// ============================================================================
// 19. GRANULAR ROLE & PERMISSION CONTROL APIs (Section 7)
// Institution-scoped, backend-enforced, conflict-checked, anti-escalation, audited
// ============================================================================
const PROTECTED_SYSTEM_ROLES = new Set(['super admin', 'platform owner', 'developer']);

function detectPermissionConflicts(permissions: any[]): Array<{ module: string; severity: 'warning' | 'error'; message: string }> {
  const conflicts: Array<{ module: string; severity: 'warning' | 'error'; message: string }> = [];
  if (!Array.isArray(permissions)) return conflicts;
  for (const entry of permissions) {
    if (!entry || typeof entry !== 'object') continue;
    const mod = String(entry.module || 'unknown');
    const mutating = ['create', 'edit', 'delete', 'approve', 'reject', 'import', 'manage_settings'].filter(
      act => entry[act] === true
    );
    if (mutating.length > 0 && entry.view !== true) {
      conflicts.push({
        module: mod,
        severity: 'warning',
        message: `Module '${mod}' grants [${mutating.join(', ')}] without 'view' access.`
      });
    }
    if (entry.delete === true && entry.edit !== true) {
      conflicts.push({
        module: mod,
        severity: 'warning',
        message: `Module '${mod}' grants 'delete' without 'edit' permission.`
      });
    }
  }
  return conflicts;
}

// GET /api/v1/identity/roles
router.get(
  '/roles',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    try {
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query(
          `SELECT r.*,
                  (SELECT COUNT(*)::int FROM users u
                    WHERE u.institution_id = r.institution_id
                      AND (u.role_id = r.id OR LOWER(TRIM(u.role)) = LOWER(TRIM(r.name)))
                      AND COALESCE(u.is_deleted, FALSE) = FALSE) AS assigned_users
             FROM roles r
            WHERE r.institution_id = $1
            ORDER BY r.is_system DESC, r.name ASC`,
          [actor.institutionId]
        );
        res.json({ success: true, roles: rows });
        return;
      }
      const state = db.getLocalState();
      const instRoles = (state.roles || []).filter(
        (r: any) => String(r.institution_id || r.institutionId || actor.institutionId) === String(actor.institutionId)
      );
      const instUsers = (state.users || []).filter(
        (u: any) => String(u.institution_id || u.institutionId || '') === String(actor.institutionId) && !u.is_deleted
      );
      const roles = instRoles.map((r: any) => ({
        ...r,
        assigned_users: instUsers.filter(
          (u: any) => u.role_id === r.id || String(u.role || '').trim().toLowerCase() === String(r.name || '').trim().toLowerCase()
        ).length
      }));
      res.json({ success: true, roles });
    } catch (err: any) {
      res.status(500).json({ error: 'Unable to load roles.', details: err?.message });
    }
  }
);

// POST /api/v1/identity/roles
router.post(
  '/roles',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim().slice(0, 500);
    const dataScope = ['institution', 'department', 'class', 'self'].includes(String(req.body?.dataScope || '').toLowerCase())
      ? String(req.body.dataScope).toLowerCase()
      : 'institution';
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : [];

    if (!name || name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Role name must be 2–80 characters.', code: 'INVALID_ROLE_NAME' });
      return;
    }
    if (PROTECTED_SYSTEM_ROLES.has(name.toLowerCase())) {
      res.status(403).json({ error: `Cannot create or override protected platform role '${name}'.`, code: 'FORBIDDEN_ROLE_ESCALATION' });
      return;
    }
    if (name.toLowerCase() === 'school admin' && actor.role !== 'Super Admin') {
      res.status(403).json({ error: 'Only Super Admin can define a custom School Admin role.', code: 'FORBIDDEN_ROLE_ESCALATION' });
      return;
    }

    const conflicts = detectPermissionConflicts(permissions);
    const roleId = `role-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    if (db.engine === 'PostgreSQL') {
      try {
        const dup = await db.query(
          'SELECT id FROM roles WHERE institution_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) LIMIT 1',
          [actor.institutionId, name]
        );
        if (dup.length > 0) {
          res.status(409).json({ error: `Role '${name}' already exists in this institution.`, code: 'ROLE_ALREADY_EXISTS' });
          return;
        }
        const rows = await db.query(
          `INSERT INTO roles (id, institution_id, name, description, permissions, is_system, is_active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, FALSE, TRUE, NOW(), NOW())
           RETURNING *`,
          [roleId, actor.institutionId, name, description, JSON.stringify(permissions)]
        );
        await db.query(
          `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
           VALUES ($1, $2, $3, 'ROLE_CREATED', $4, $5, $6, $7::jsonb, $8)`,
          [
            `uae-${crypto.randomUUID()}`,
            actor.institutionId,
            actor.id,
            actor.id,
            actor.fullName,
            actor.role,
            JSON.stringify({ roleId, roleName: name, dataScope, moduleCount: permissions.length, conflictsCount: conflicts.length }),
            getClientIp(req)
          ]
        );
        res.status(201).json({ success: true, role: { ...rows[0], dataScope }, conflicts });
        return;
      } catch (err: any) {
        res.status(500).json({ error: 'Failed to save custom role.', details: err?.message });
        return;
      }
    }

    const state = db.getLocalState();
    state.roles = state.roles || [];
    if (state.roles.some((r: any) => String(r.institution_id || r.institutionId || actor.institutionId) === String(actor.institutionId) && String(r.name || '').trim().toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: `Role '${name}' already exists in this institution.`, code: 'ROLE_ALREADY_EXISTS' });
      return;
    }
    const createdRole = {
      id: roleId,
      institution_id: actor.institutionId,
      name,
      description,
      data_scope: dataScope,
      permissions,
      is_system: false,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso
    };
    state.roles.push(createdRole);
    state.user_audit_events = state.user_audit_events || [];
    state.user_audit_events.unshift({
      id: `uae-${crypto.randomUUID()}`,
      institution_id: actor.institutionId,
      user_id: actor.id,
      event_type: 'ROLE_CREATED',
      actor_id: actor.id,
      actor_name: actor.fullName,
      actor_role: actor.role,
      details: { roleId, roleName: name, dataScope, moduleCount: permissions.length },
      timestamp: nowIso
    });
    db.saveLocalState();
    res.status(201).json({ success: true, role: createdRole, conflicts });
  }
);

// PUT /api/v1/identity/roles/:roleId
router.put(
  '/roles/:roleId',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const roleId = String(req.params.roleId || '').trim();
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : null;
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : undefined;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;

    if (!permissions) {
      res.status(400).json({ error: 'permissions array is required.', code: 'INVALID_PERMISSIONS' });
      return;
    }
    const conflicts = detectPermissionConflicts(permissions);

    if (db.engine === 'PostgreSQL') {
      try {
        const existing = await db.query(
          'SELECT * FROM roles WHERE id = $1 AND institution_id = $2 LIMIT 1',
          [roleId, actor.institutionId]
        );
        if (!existing.length) {
          res.status(404).json({ error: 'Role not found in this institution.', code: 'ROLE_NOT_FOUND' });
          return;
        }
        const currentRole = existing[0];
        if (PROTECTED_SYSTEM_ROLES.has(String(currentRole.name || '').toLowerCase())) {
          res.status(403).json({ error: 'Protected system roles cannot be modified.', code: 'FORBIDDEN_SYSTEM_ROLE' });
          return;
        }
        const updated = await db.query(
          `UPDATE roles
              SET name = COALESCE($1, name),
                  description = COALESCE($2, description),
                  permissions = $3::jsonb,
                  updated_at = NOW()
            WHERE id = $4 AND institution_id = $5
            RETURNING *`,
          [name || null, description ?? null, JSON.stringify(permissions), roleId, actor.institutionId]
        );
        await db.query(
          `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
           VALUES ($1, $2, $3, 'ROLE_PERMISSIONS_UPDATED', $4, $5, $6, $7::jsonb, $8)`,
          [
            `uae-${crypto.randomUUID()}`,
            actor.institutionId,
            actor.id,
            actor.id,
            actor.fullName,
            actor.role,
            JSON.stringify({
              roleId,
              roleName: updated[0].name,
              previousPermissionCount: Array.isArray(currentRole.permissions) ? currentRole.permissions.length : 0,
              newPermissionCount: permissions.length,
              conflictsCount: conflicts.length
            }),
            getClientIp(req)
          ]
        );
        res.json({ success: true, role: updated[0], conflicts });
        return;
      } catch (err: any) {
        res.status(500).json({ error: 'Failed to update role permissions.', details: err?.message });
        return;
      }
    }

    const state = db.getLocalState();
    const target = (state.roles || []).find(
      (r: any) => String(r.id) === roleId && String(r.institution_id || r.institutionId || actor.institutionId) === String(actor.institutionId)
    );
    if (!target) {
      res.status(404).json({ error: 'Role not found in this institution.', code: 'ROLE_NOT_FOUND' });
      return;
    }
    if (PROTECTED_SYSTEM_ROLES.has(String(target.name || '').toLowerCase())) {
      res.status(403).json({ error: 'Protected system roles cannot be modified.', code: 'FORBIDDEN_SYSTEM_ROLE' });
      return;
    }
    const oldCount = Array.isArray(target.permissions) ? target.permissions.length : 0;
    if (name) target.name = name;
    if (description !== undefined) target.description = description;
    target.permissions = permissions;
    target.updated_at = new Date().toISOString();
    state.user_audit_events = state.user_audit_events || [];
    state.user_audit_events.unshift({
      id: `uae-${crypto.randomUUID()}`,
      institution_id: actor.institutionId,
      user_id: actor.id,
      event_type: 'ROLE_PERMISSIONS_UPDATED',
      actor_id: actor.id,
      actor_name: actor.fullName,
      actor_role: actor.role,
      details: { roleId, roleName: target.name, previousPermissionCount: oldCount, newPermissionCount: permissions.length },
      timestamp: new Date().toISOString()
    });
    db.saveLocalState();
    res.json({ success: true, role: target, conflicts });
  }
);

// DELETE /api/v1/identity/roles/:roleId
router.delete(
  '/roles/:roleId',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const roleId = String(req.params.roleId || '').trim();
    if (db.engine === 'PostgreSQL') {
      try {
        const existing = await db.query('SELECT * FROM roles WHERE id = $1 AND institution_id = $2 LIMIT 1', [roleId, actor.institutionId]);
        if (!existing.length) {
          res.status(404).json({ error: 'Role not found.', code: 'ROLE_NOT_FOUND' });
          return;
        }
        if (existing[0].is_system || PROTECTED_SYSTEM_ROLES.has(String(existing[0].name || '').toLowerCase())) {
          res.status(403).json({ error: 'System roles cannot be deleted.', code: 'FORBIDDEN_SYSTEM_ROLE' });
          return;
        }
        const assigned = await db.query(
          'SELECT COUNT(*)::int AS cnt FROM users WHERE institution_id = $1 AND (role_id = $2 OR LOWER(TRIM(role)) = LOWER(TRIM($3))) AND COALESCE(is_deleted, FALSE) = FALSE',
          [actor.institutionId, roleId, existing[0].name]
        );
        if (Number(assigned[0]?.cnt || 0) > 0) {
          res.status(409).json({ error: 'Reassign active users before deleting this role.', code: 'ROLE_IN_USE' });
          return;
        }
        await db.query('DELETE FROM roles WHERE id = $1 AND institution_id = $2', [roleId, actor.institutionId]);
        res.json({ success: true, deletedRoleId: roleId });
        return;
      } catch (err: any) {
        res.status(500).json({ error: 'Failed to delete role.', details: err?.message });
        return;
      }
    }
    const state = db.getLocalState();
    const idx = (state.roles || []).findIndex(
      (r: any) => String(r.id) === roleId && String(r.institution_id || r.institutionId || actor.institutionId) === String(actor.institutionId)
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Role not found.', code: 'ROLE_NOT_FOUND' });
      return;
    }
    if (state.roles[idx].is_system || PROTECTED_SYSTEM_ROLES.has(String(state.roles[idx].name || '').toLowerCase())) {
      res.status(403).json({ error: 'System roles cannot be deleted.', code: 'FORBIDDEN_SYSTEM_ROLE' });
      return;
    }
    const roleName = String(state.roles[idx].name || '').toLowerCase();
    const inUse = (state.users || []).some(
      (u: any) => String(u.institution_id || u.institutionId) === String(actor.institutionId) && !u.is_deleted &&
        (u.role_id === roleId || String(u.role || '').toLowerCase() === roleName)
    );
    if (inUse) {
      res.status(409).json({ error: 'Reassign active users before deleting this role.', code: 'ROLE_IN_USE' });
      return;
    }
    state.roles.splice(idx, 1);
    db.saveLocalState();
    res.json({ success: true, deletedRoleId: roleId });
  }
);

// GET /api/v1/identity/users/:userId/effective-permissions
router.get(
  '/users/:userId/effective-permissions',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userId = String(req.params.userId || '').trim();
    let userRow: any = null;
    let roleRow: any = null;

    if (db.engine === 'PostgreSQL') {
      const uRows = await db.query(
        'SELECT id, username, full_name, role, role_id, permissions, status FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
        [userId, actor.institutionId]
      );
      userRow = uRows[0] || null;
      if (userRow) {
        const rRows = await db.query(
          `SELECT id, name, permissions FROM roles
            WHERE institution_id = $1 AND (id = $2 OR LOWER(TRIM(name)) = LOWER(TRIM($3))) AND COALESCE(is_active, TRUE) = TRUE
            LIMIT 1`,
          [actor.institutionId, userRow.role_id || '', userRow.role || '']
        );
        roleRow = rRows[0] || null;
      }
    } else {
      const state = db.getLocalState();
      userRow = (state.users || []).find(
        (u: any) => String(u.id) === userId && String(u.institution_id || u.institutionId) === String(actor.institutionId)
      ) || null;
      if (userRow) {
        roleRow = (state.roles || []).find(
          (r: any) => String(r.institution_id || r.institutionId || actor.institutionId) === String(actor.institutionId) &&
            (r.id === userRow.role_id || String(r.name || '').toLowerCase() === String(userRow.role || '').toLowerCase())
        ) || null;
      }
    }

    if (!userRow) {
      res.status(404).json({ error: 'User not found in this institution.', code: 'USER_NOT_FOUND' });
      return;
    }

    const userOverrides = Array.isArray(userRow.permissions) ? userRow.permissions : [];
    const rolePermissions = Array.isArray(roleRow?.permissions) ? roleRow.permissions : [];
    const effective = userOverrides.length > 0 ? userOverrides : rolePermissions;
    const conflicts = detectPermissionConflicts(effective);

    res.json({
      success: true,
      user: { id: userRow.id, username: userRow.username, fullName: userRow.full_name, role: userRow.role, status: userRow.status },
      source: userOverrides.length > 0 ? 'USER_OVERRIDE' : roleRow ? 'INSTITUTION_ROLE' : 'BUILT_IN_ROLE_DEFAULT',
      hasOverrides: userOverrides.length > 0,
      effectivePermissions: effective,
      conflicts
    });
  }
);

// POST /api/v1/identity/permissions/bulk-assign
router.post(
  '/permissions/bulk-assign',
  authenticateToken,
  requireRole('Super Admin', 'School Admin'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const userIds = Array.isArray(req.body?.userIds) ? req.body.userIds.map((v: any) => String(v).trim()).filter(Boolean) : [];
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
    const role = typeof req.body?.role === 'string' && req.body.role.trim() ? req.body.role.trim() : undefined;

    if (!userIds.length || userIds.length > 200) {
      res.status(400).json({ error: 'Provide between 1 and 200 userIds.', code: 'INVALID_USER_IDS' });
      return;
    }
    if (role && (PROTECTED_SYSTEM_ROLES.has(role.toLowerCase()) || (role.toLowerCase() === 'school admin' && actor.role !== 'Super Admin'))) {
      res.status(403).json({ error: 'Privilege Escalation Forbidden for bulk role assignment.', code: 'FORBIDDEN_ROLE_ESCALATION' });
      return;
    }

    const updatedIds: string[] = [];
    const skipped: Array<{ userId: string; reason: string }> = [];

    for (const uid of userIds) {
      if (uid === actor.id && role && role !== actor.role) {
        skipped.push({ userId: uid, reason: 'Cannot self-escalate own role' });
        continue;
      }
      if (db.engine === 'PostgreSQL') {
        const rows = await db.query('SELECT id, role FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1', [uid, actor.institutionId]);
        if (!rows.length) {
          skipped.push({ userId: uid, reason: 'Not found in institution' });
          continue;
        }
        if (actor.role !== 'Super Admin' && String(rows[0].role || '').toLowerCase() === 'super admin') {
          skipped.push({ userId: uid, reason: 'Cannot modify Super Admin' });
          continue;
        }
        await db.query(
          `UPDATE users SET role = COALESCE($1, role), permissions = $2::jsonb, updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND institution_id = $4`,
          [role || null, JSON.stringify(permissions), uid, actor.institutionId]
        );
        await db.query('UPDATE user_sessions SET is_revoked = TRUE WHERE user_id = $1 AND institution_id = $2', [uid, actor.institutionId]);
        updatedIds.push(uid);
      } else {
        const state = db.getLocalState();
        const u = (state.users || []).find(
          (row: any) => String(row.id) === uid && String(row.institution_id || row.institutionId) === String(actor.institutionId)
        );
        if (!u) {
          skipped.push({ userId: uid, reason: 'Not found in institution' });
          continue;
        }
        if (actor.role !== 'Super Admin' && String(u.role || '').toLowerCase() === 'super admin') {
          skipped.push({ userId: uid, reason: 'Cannot modify Super Admin' });
          continue;
        }
        if (role) u.role = role;
        u.permissions = permissions;
        u.updated_at = new Date().toISOString();
        (state.user_sessions || []).forEach((s: any) => {
          if (s.user_id === uid) s.is_revoked = true;
        });
        updatedIds.push(uid);
      }
    }

    if (db.engine !== 'PostgreSQL') {
      const state = db.getLocalState();
      state.user_audit_events = state.user_audit_events || [];
      state.user_audit_events.unshift({
        id: `uae-${crypto.randomUUID()}`,
        institution_id: actor.institutionId,
        user_id: actor.id,
        event_type: 'BULK_PERMISSIONS_ASSIGNED',
        actor_id: actor.id,
        actor_name: actor.fullName,
        actor_role: actor.role,
        details: { updatedCount: updatedIds.length, skippedCount: skipped.length, role: role || null },
        timestamp: new Date().toISOString()
      });
      db.saveLocalState();
    } else if (updatedIds.length > 0) {
      await db.query(
        `INSERT INTO user_audit_events (id, institution_id, user_id, event_type, actor_id, actor_name, actor_role, details, ip_address)
         VALUES ($1, $2, $3, 'BULK_PERMISSIONS_ASSIGNED', $4, $5, $6, $7::jsonb, $8)`,
        [
          `uae-${crypto.randomUUID()}`,
          actor.institutionId,
          actor.id,
          actor.id,
          actor.fullName,
          actor.role,
          JSON.stringify({ updatedCount: updatedIds.length, skippedCount: skipped.length, role: role || null }),
          getClientIp(req)
        ]
      );
    }

    res.json({
      success: true,
      updatedCount: updatedIds.length,
      updatedIds,
      skipped,
      conflicts: detectPermissionConflicts(permissions)
    });
  }
);

export default router;
