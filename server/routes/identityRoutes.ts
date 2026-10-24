import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest, hashPassword, requireRole } from '../middleware/auth';
import { getClientIp } from '../utils/clientIp';

const router = Router();

export function generateUniqueUsername(institutionId: string, role: string, baseName?: string): string {
  const prefix = role ? role.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 3) : 'usr';
  const namePart = baseName
    ? baseName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)
    : (institutionId || 'inst').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}.${namePart}.${rand}`;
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
      username_format: '{PREFIX}-{YEAR}-{SEQUENCE}',
      sequence_padding: 4,
      auto_provision_students: true,
      auto_provision_teachers: true,
      auto_provision_staff: true,
      auto_provision_parents: false,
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

// 1. GET /api/v1/identity/users
router.get('/users', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
      requireActivation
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

    const username = customUsername?.trim() || generateUniqueUsername(actor.institutionId, role, fullName);
    const state = db.getLocalState();

    // Check duplicate in PostgreSQL or LocalState
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query(
        'SELECT id FROM users WHERE institution_id = $1 AND LOWER(username) = LOWER($2) LIMIT 1',
        [actor.institutionId, username]
      );
      if (existing.length > 0) {
        res.status(409).json({ error: `Username '${username}' already exists`, code: 'DUPLICATE_USERNAME' });
        return;
      }
    } else {
      const duplicate = (state.users || []).find(
        (u: any) =>
          (u.institution_id || u.institutionId) === actor.institutionId &&
          u.username?.toLowerCase() === username.toLowerCase()
      );
      if (duplicate) {
        res.status(409).json({ error: `Username '${username}' already exists`, code: 'DUPLICATE_USERNAME' });
        return;
      }
    }

    const tempPassword = `Teq@${Math.floor(100000 + Math.random() * 900000)}`;
    const { salt, hash } = hashPassword(tempPassword);
    const activationToken = `act-${crypto.randomBytes(16).toString('hex')}`;
    const userStatus = requireActivation ? 'Pending Activation' : 'Active';
    const newUserId = `usr-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(
          `INSERT INTO users (
            id, institution_id, username, email, password_hash, password_salt,
            full_name, role, permissions, phone, designation, status,
            linked_entity_type, linked_entity_id, activation_token, is_locked, failed_attempts, created_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, FALSE, 0, $16)`,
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
            requireActivation ? activationToken : null,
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
      activation_token: requireActivation ? activationToken : undefined,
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

    res.status(201).json({
      success: true,
      message: `User account '${username}' created successfully`,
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
        activationToken: newUser.activation_token,
        tempPassword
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
      const username = (row.username || generateUniqueUsername(actor.institutionId, role, fullName)).trim();
      const exists = existingUsernames.has(username.toLowerCase());

      if (!fullName) {
        invalidCount++;
        return { ...row, rowIndex: idx + 1, username, status: 'Invalid', reason: 'Missing full name' };
      }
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
    const state = db.getLocalState();
    const createdUsers: any[] = [];

    for (const row of rows) {
      const fullName = (row.fullName || row.name || '').trim();
      if (!fullName) continue;
      const role = (row.role || 'Student').trim();
      // Privilege escalation filter
      if (role === 'Super Admin' && actor.role !== 'Super Admin') continue;
      if (actor.role === 'Principal' && (role === 'Super Admin' || role === 'School Admin')) continue;
      const username = (row.username || generateUniqueUsername(actor.institutionId, role, fullName)).trim();
      const tempPassword = `Teq@${Math.floor(100000 + Math.random() * 900000)}`;
      const { salt, hash } = hashPassword(tempPassword);
      const userId = `usr-${crypto.randomUUID()}`;

      if (db.engine === 'PostgreSQL') {
        try {
          await db.query(
            `INSERT INTO users (
              id, institution_id, username, email, password_hash, password_salt,
              full_name, role, phone, designation, status, is_locked, failed_attempts, created_by
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Active', FALSE, 0, $11)
            ON CONFLICT (institution_id, username) DO NOTHING`,
            [userId, actor.institutionId, username, row.email || '', hash, salt, fullName, role, row.phone || '', row.designation || role, actor.id]
          );
        } catch {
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
        status: 'Active',
        created_by: actor.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      state.users.push(newUser);
      createdUsers.push({ id: newUser.id, username, fullName, role, tempPassword });
    }

    db.saveLocalState();
    res.status(201).json({
      success: true,
      createdCount: createdUsers.length,
      createdUsers
    });
  }
);

// 5. PUT /api/v1/identity/users/:userId/status
router.put(
  '/users/:userId/status',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const actor = req.user!;
    const { userId } = req.params;
    const { status } = req.body || {};

    if (db.engine === 'PostgreSQL') {
      const updated = await db.query(
        'UPDATE users SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND institution_id = $3 RETURNING id',
        [status, userId, actor.institutionId]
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
      target.status = status;
      target.is_active = status === 'Active';
      target.updated_at = new Date().toISOString();
      db.saveLocalState();
    }

    res.json({ success: true, message: `User status updated to ${status}` });
  }
);

// 6. PUT /api/v1/identity/users/:userId/role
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

    // 2. Only existing Super Admin can grant Super Admin role
    if (role === 'Super Admin' && actor.role !== 'Super Admin') {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Only Super Admins can grant the Super Admin role.',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }

    // 3. Principal cannot assign administrative roles (School Admin or Super Admin)
    if (actor.role === 'Principal' && (role === 'Super Admin' || role === 'School Admin')) {
      res.status(403).json({
        error: 'Privilege Escalation Forbidden: Principals cannot assign administrative roles.',
        code: 'FORBIDDEN_ROLE_ESCALATION'
      });
      return;
    }

    // 4. Verify target user is not Super Admin unless actor is Super Admin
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
      db.saveLocalState();
    }

    res.json({ success: true, message: 'User role and permissions updated' });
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
  requireRole('Super Admin', 'School Admin', 'Principal'),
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
router.get('/audit-logs', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
