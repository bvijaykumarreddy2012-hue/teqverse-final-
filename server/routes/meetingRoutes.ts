import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { broadcastSyncEvent } from './syncRoutes';
import { createInAppNotification } from './serviceRequestRoutes';
import { APP_VERSION } from '../../src/version';

const router = Router();

const configuredMeetingSecret = String(
  process.env.MEETING_TOKEN_SECRET || process.env.JWT_SECRET || ''
).trim();
if (process.env.NODE_ENV === 'production' && configuredMeetingSecret.length < 32) {
  throw new Error(
    'MEETING_TOKEN_SECRET or JWT_SECRET must be configured with at least 32 characters before starting in production.'
  );
}
const MEETING_TOKEN_SECRET = configuredMeetingSecret || 'teqverse-live-classroom-dev-only-secret-2026';

export interface MeetingJoinTokenPayload {
  meetingId: string;
  roomName: string;
  institutionId: string;
  userId: string;
  userName: string;
  role: string;
  participantRole: 'HOST' | 'PARTICIPANT';
  expiresAtMs: number;
}

const HOST_ELIGIBLE_ROLES = [
  'Super Admin',
  'School Admin',
  'Admin',
  'Principal',
  'Vice Principal',
  'Administrative Officer',
  'Academic Coordinator',
  'Teacher',
  'Class Teacher'
];

function isHostRole(role: string): boolean {
  return HOST_ELIGIBLE_ROLES.includes(role);
}

export function generateMeetingJoinToken(payload: MeetingJoinTokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', MEETING_TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyMeetingJoinToken(
  token: string,
  expected?: {
    meetingId?: string;
    roomName?: string;
    institutionId?: string;
    userId?: string;
    nowMs?: number;
  }
): { valid: boolean; payload?: MeetingJoinTokenPayload; code: string; error?: string } {
  if (!token || typeof token !== 'string') {
    return { valid: false, code: 'TOKEN_MISSING', error: 'Meeting join token is required.' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, code: 'TOKEN_MALFORMED', error: 'Meeting join token format is invalid.' };
  }

  const [encodedPayload, providedSignature] = parts;
  const expectedSignature = crypto
    .createHmac('sha256', MEETING_TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, code: 'TOKEN_INVALID_SIGNATURE', error: 'Meeting join token signature verification failed.' };
  }

  let payload: MeetingJoinTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, code: 'TOKEN_CORRUPT_PAYLOAD', error: 'Meeting join token payload could not be parsed.' };
  }

  const nowMs = expected?.nowMs ?? Date.now();
  if (!payload || typeof payload.expiresAtMs !== 'number' || payload.expiresAtMs <= nowMs) {
    return { valid: false, code: 'TOKEN_EXPIRED', error: 'Meeting join token has expired.' };
  }

  if (expected?.institutionId && payload.institutionId !== expected.institutionId) {
    return { valid: false, code: 'TENANT_ISOLATION_VIOLATION', error: 'Token does not belong to this institution.' };
  }
  if (expected?.meetingId && payload.meetingId !== expected.meetingId) {
    return { valid: false, code: 'TOKEN_MEETING_MISMATCH', error: 'Token does not match the requested meeting.' };
  }
  if (expected?.roomName && payload.roomName !== expected.roomName) {
    return { valid: false, code: 'TOKEN_ROOM_MISMATCH', error: 'Token does not match the meeting room.' };
  }
  if (expected?.userId && payload.userId !== expected.userId) {
    return { valid: false, code: 'TOKEN_USER_MISMATCH', error: 'Token belongs to a different user account.' };
  }

  return { valid: true, payload, code: 'OK' };
}

async function fetchMeetingById(meetingId: string): Promise<any | null> {
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT * FROM virtual_meetings WHERE id = $1 LIMIT 1', [meetingId]);
      if (rows.length > 0) return rows[0];
    } catch (err: any) {
      console.warn('[MeetingRoutes] PostgreSQL fetch error:', err.message);
    }
  }
  const state = db.getLocalState();
  return (state.virtual_meetings || []).find((m: any) => m.id === meetingId) || null;
}

async function getCallerStudents(user: {
  id: string;
  role: string;
  institutionId: string;
}): Promise<any[]> {
  const state = db.getLocalState();
  const linkedIds = new Set<string>();

  const localUser = (state.users || []).find(
    (u: any) => u.id === user.id && u.institution_id === user.institutionId
  );
  if (localUser) {
    if (localUser.student_id) linkedIds.add(String(localUser.student_id));
    if (localUser.linked_entity_id) linkedIds.add(String(localUser.linked_entity_id));
    if (localUser.linkedEntityId) linkedIds.add(String(localUser.linkedEntityId));
    if (Array.isArray(localUser.linked_student_ids)) {
      localUser.linked_student_ids.forEach((id: string) => linkedIds.add(String(id)));
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const uRows = await db.query(
        'SELECT student_id, linked_entity_id, linked_student_ids FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
        [user.id, user.institutionId]
      );
      if (uRows.length > 0) {
        if (uRows[0].student_id) linkedIds.add(String(uRows[0].student_id));
        if (uRows[0].linked_entity_id) linkedIds.add(String(uRows[0].linked_entity_id));
        const parsed =
          typeof uRows[0].linked_student_ids === 'string'
            ? JSON.parse(uRows[0].linked_student_ids || '[]')
            : uRows[0].linked_student_ids || [];
        if (Array.isArray(parsed)) {
          parsed.forEach((id: string) => linkedIds.add(String(id)));
        }
      }
    } catch {
      // Fallback to local
    }
  }

  const ids = Array.from(linkedIds);
  if (ids.length === 0) return [];

  if (db.engine === 'PostgreSQL') {
    try {
      const sRows = await db.query(
        'SELECT * FROM students WHERE institution_id = $1 AND (id = ANY($2::text[]) OR student_id = ANY($2::text[]) OR admission_no = ANY($2::text[]))',
        [user.institutionId, ids]
      );
      if (sRows.length > 0) return sRows;
    } catch {
      // Fallback to local
    }
  }

  return (state.students || []).filter((s: any) => {
    const linkedKeys = [s.id, s.student_id, s.studentId, s.admission_no, s.admissionNo]
      .filter(Boolean).map((value: any) => String(value));
    return String(s.institution_id || s.institutionId || '') === user.institutionId &&
      linkedKeys.some((key: string) => ids.includes(key));
  });
}

async function checkJoinEligibility(
  meeting: any,
  user: { id: string; role: string; institutionId: string },
  hasValidInvite = false
): Promise<{ allowed: boolean; status: number; code: string; error: string }> {
  if (!meeting) {
    return { allowed: false, status: 404, code: 'MEETING_NOT_FOUND', error: 'Meeting not found.' };
  }

  if (meeting.institution_id !== user.institutionId) {
    return {
      allowed: false,
      status: 403,
      code: 'TENANT_ISOLATION_VIOLATION',
      error: 'Cross-tenant access denied: Meeting belongs to another institution.'
    };
  }

  const statusUpper = String(meeting.status || 'SCHEDULED').toUpperCase();
  if (statusUpper === 'CANCELLED' || statusUpper === 'ENDED' || statusUpper === 'COMPLETED' || statusUpper === 'FAILED') {
    return {
      allowed: false,
      status: 403,
      code: 'MEETING_ENDED_OR_CANCELLED',
      error: `Cannot join meeting because its status is '${statusUpper}'.`
    };
  }

  // A valid, participant-specific invitation grants access to restricted meetings.
  if (hasValidInvite) {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  const scope = String(meeting.meeting_scope || 'Class').trim().toLowerCase();
  const role = String(user.role || '').trim().toLowerCase();

  // Institution-wide meetings remain available to authenticated tenant members.
  if (scope === 'general') {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  // Students and parents must match the target student, class and section.
  if (role === 'student' || role === 'parent') {
    const callerStudents = await getCallerStudents(user);
    if (callerStudents.length === 0) {
      return {
        allowed: false,
        status: 403,
        code: 'FORBIDDEN_CLASS_MISMATCH',
        error: 'No linked student profile found to authorize entry into this class session.'
      };
    }

    if (scope === 'individual' && meeting.student_id) {
      const matchesStudent = callerStudents.some(s =>
        [s.id, s.student_id, s.studentId].filter(Boolean).map(String).includes(String(meeting.student_id))
      );
      if (!matchesStudent) {
        return {
          allowed: false,
          status: 403,
          code: 'FORBIDDEN_NOT_INVITED',
          error: 'This individual consultation session is restricted to the designated student/guardian.'
        };
      }
      return { allowed: true, status: 200, code: 'OK', error: '' };
    }

    if (meeting.class_grade) {
      const targetClass = String(meeting.class_grade).trim().toLowerCase();
      const targetSection = meeting.section ? String(meeting.section).trim().toLowerCase() : 'all';
      const matchesClass = callerStudents.some(s => {
        const sClass = String(s.class_grade || s.classGrade || '').trim().toLowerCase();
        const sSection = String(s.section || 'A').trim().toLowerCase();
        return sClass === targetClass &&
          (!targetSection || targetSection === 'all' || sSection === targetSection);
      });

      if (!matchesClass) {
        return {
          allowed: false,
          status: 403,
          code: 'FORBIDDEN_CLASS_MISMATCH',
          error: `Access denied: This live class is restricted to ${meeting.class_grade}${meeting.section ? ` (${meeting.section})` : ''}.`
        };
      }
    }

    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  // Staff and administrators are not admitted merely by sharing the institution.
  // The creator is recognized as host; other employees need a participant invitation.
  const hostUserId = String(meeting.host_user_id || meeting.hostUserId || '');
  if (hostUserId && hostUserId === String(user.id)) {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  return {
    allowed: false,
    status: 403,
    code: 'FORBIDDEN_NOT_INVITED',
    error: 'This meeting is restricted. Ask the host to invite your account.'
  };
}
const STALE_LIVE_MAX_HOURS = 6;

function isMeetingStaleLive(m: any, nowMs: number): boolean {
  if (String(m?.status || '').toUpperCase() !== 'LIVE') return false;
  if (m.started_at) {
    const startedMs = new Date(m.started_at).getTime();
    if (!Number.isNaN(startedMs) && nowMs - startedMs > STALE_LIVE_MAX_HOURS * 60 * 60 * 1000) {
      return true;
    }
  }
  if (m.scheduled_date) {
    const todayIso = new Date(nowMs).toISOString().slice(0, 10);
    const schedIso = String(m.scheduled_date).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(schedIso) && schedIso < todayIso) {
      return true;
    }
  }
  return false;
}

async function reconcileStaleMeetings(institutionId: string, meetings: any[]): Promise<{ reconciledCount: number; meetings: any[] }> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const staleIds: string[] = [];

  for (const m of meetings) {
    if (isMeetingStaleLive(m, nowMs)) {
      m.status = 'COMPLETED';
      m.ended_at = m.ended_at || nowIso;
      m.updated_at = nowIso;
      staleIds.push(String(m.id));
    }
  }

  if (staleIds.length > 0) {
    if (db.engine === 'PostgreSQL') {
      await db.query(
        `UPDATE virtual_meetings
         SET status = 'COMPLETED', ended_at = COALESCE(ended_at, NOW()), updated_at = NOW()
         WHERE institution_id = $1 AND id = ANY($2::text[]) AND status = 'LIVE'`,
        [institutionId, staleIds]
      ).catch(() => {});
    } else {
      const state = db.getLocalState();
      let changed = false;
      for (const m of (state.virtual_meetings || [])) {
        if (m.institution_id === institutionId && staleIds.includes(String(m.id)) && m.status === 'LIVE') {
          m.status = 'COMPLETED';
          m.ended_at = m.ended_at || nowIso;
          m.updated_at = nowIso;
          changed = true;
        }
      }
      if (changed) db.saveLocalState();
    }
  }

  return { reconciledCount: staleIds.length, meetings };
}

// ============================================================================
// 1. LIST VIRTUAL MEETINGS / LIVE CLASSES
// ============================================================================
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  let meetings: any[] = [];

  if (db.engine === 'PostgreSQL') {
    try {
      meetings = await db.query(
        'SELECT * FROM virtual_meetings WHERE institution_id = $1 ORDER BY created_at DESC',
        [user.institutionId]
      );
    } catch (err: any) {
      console.error('[MeetingRoutes] PostgreSQL list query failed:', err.message);
      res.status(503).json({ error: 'Unable to load live class sessions from database.', code: 'MEETINGS_DB_ERROR' });
      return;
    }
  } else {
    const state = db.getLocalState();
    meetings = (state.virtual_meetings || []).filter(
      (m: any) => m.institution_id === user.institutionId
    );
  }

  const { reconciledCount } = await reconcileStaleMeetings(user.institutionId, meetings);
  const providerConfigured = Boolean(
    process.env.CLOUDFLARE_REALTIMEKIT_APP_ID || process.env.LIVEKIT_URL || process.env.JITSI_DOMAIN
  );

  res.json({
    meetings,
    reconciledStaleCount: reconciledCount,
    provider: process.env.CLOUDFLARE_REALTIMEKIT_APP_ID ? 'CLOUDFLARE_REALTIMEKIT' : 'TEQVERSE_WEBRTC_JITSI',
    providerConfigured,
    serverTimeUtc: new Date().toISOString()
  });
});

// ============================================================================
// 2. CREATE / SCHEDULE VIRTUAL MEETING OR LIVE CLASS (HOST/ADMIN ONLY)
// ============================================================================
router.post('/', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (!isHostRole(user.role)) {
    res.status(403).json({
      error: `Role '${user.role}' is not authorized to schedule or host live classes.`,
      code: 'FORBIDDEN_HOST_ONLY'
    });
    return;
  }

  const {
    id,
    title,
    meetingType = 'LIVE_CLASS',
    meetingScope = 'Class',
    subject = 'General Academics',
    classGrade = null,
    section = null,
    studentId = null,
    scheduledDate,
    scheduledTime = '10:00 AM - 11:00 AM',
    durationMinutes = 45,
    agenda = ''
  } = req.body || {};

  if (!title || !String(title).trim()) {
    res.status(400).json({ error: 'Meeting title is required.', code: 'VALIDATION_ERROR' });
    return;
  }

  const normalizedTitle = String(title).trim();
  const normalizedDate = String(scheduledDate || new Date().toISOString().split('T')[0]).slice(0, 10);
  const normalizedTime = String(scheduledTime || '10:00 AM - 11:00 AM').trim();
  const normalizedGrade = classGrade ? String(classGrade).trim() : null;
  const normalizedSection = section ? String(section).trim() : null;

  // Duplicate session prevention for active/scheduled meetings
  if (db.engine === 'PostgreSQL') {
    const dupRows = await db.query(
      `SELECT id FROM virtual_meetings
       WHERE institution_id = $1
         AND LOWER(TRIM(title)) = LOWER($2)
         AND scheduled_date = $3
         AND COALESCE(scheduled_time, '') = $4
         AND COALESCE(class_grade, '') = $5
         AND COALESCE(section, '') = $6
         AND status IN ('SCHEDULED', 'LIVE')
       LIMIT 1`,
      [user.institutionId, normalizedTitle, normalizedDate, normalizedTime, normalizedGrade || '', normalizedSection || '']
    ).catch(() => []);
    if (dupRows.length > 0) {
      res.status(409).json({
        error: 'An identical active or scheduled live session already exists for this class, date, and time slot.',
        code: 'DUPLICATE_MEETING_SESSION',
        existingMeetingId: dupRows[0].id
      });
      return;
    }
  } else {
    const state = db.getLocalState();
    const duplicate = (state.virtual_meetings || []).find((m: any) =>
      m.institution_id === user.institutionId &&
      ['SCHEDULED', 'LIVE'].includes(String(m.status || '').toUpperCase()) &&
      String(m.title || '').trim().toLowerCase() === normalizedTitle.toLowerCase() &&
      String(m.scheduled_date || '').slice(0, 10) === normalizedDate &&
      String(m.scheduled_time || '').trim() === normalizedTime &&
      String(m.class_grade || '') === String(normalizedGrade || '') &&
      String(m.section || '') === String(normalizedSection || '')
    );
    if (duplicate) {
      res.status(409).json({
        error: 'An identical active or scheduled live session already exists for this class, date, and time slot.',
        code: 'DUPLICATE_MEETING_SESSION',
        existingMeetingId: duplicate.id
      });
      return;
    }
  }

  const meetingId = id || `vmeet-${crypto.randomUUID()}`;
  const cleanInst = user.institutionId.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  const roomName = `teqverse-${cleanInst}-${meetingId.slice(-10)}`;
  const provider = process.env.CLOUDFLARE_REALTIMEKIT_APP_ID
    ? 'CLOUDFLARE_REALTIMEKIT'
    : 'TEQVERSE_WEBRTC_JITSI';
  const nowIso = new Date().toISOString();

  const record = {
    id: meetingId,
    institution_id: user.institutionId,
    title: String(title).trim(),
    meeting_type: meetingType,
    meeting_scope: meetingScope,
    subject: String(subject || '').trim(),
    class_grade: classGrade ? String(classGrade).trim() : null,
    section: section ? String(section).trim() : null,
    student_id: studentId ? String(studentId).trim() : null,
    host_user_id: user.id,
    host_name: user.fullName || user.username,
    host_role: user.role,
    provider,
    room_name: roomName,
    scheduled_date: scheduledDate || nowIso.split('T')[0],
    scheduled_time: scheduledTime,
    duration_minutes: Number(durationMinutes) || 45,
    status: 'SCHEDULED',
    agenda: String(agenda || '').trim(),
    recording_url: null,
    attachment_doc_ids: [],
    started_at: null,
    ended_at: null,
    version: 1,
    created_at: nowIso,
    updated_at: nowIso
  };

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO virtual_meetings (
          id, institution_id, title, meeting_type, meeting_scope, subject,
          class_grade, section, student_id, host_user_id, host_name, host_role,
          provider, room_name, scheduled_date, scheduled_time, duration_minutes,
          status, agenda, attachment_doc_ids, version, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, $14, $15, $16, $17,
          'SCHEDULED', $18, '[]'::jsonb, 1, NOW(), NOW()
        )`,
        [
          record.id,
          record.institution_id,
          record.title,
          record.meeting_type,
          record.meeting_scope,
          record.subject,
          record.class_grade,
          record.section,
          record.student_id,
          record.host_user_id,
          record.host_name,
          record.host_role,
          record.provider,
          record.room_name,
          record.scheduled_date,
          record.scheduled_time,
          record.duration_minutes,
          record.agenda
        ]
      );
    } catch (dbErr: any) {
      res.status(500).json({ error: `Failed to save meeting: ${dbErr.message}`, code: 'DB_ERROR' });
      return;
    }
  }

  const state = db.getLocalState();
  if (!Array.isArray(state.virtual_meetings)) state.virtual_meetings = [];
  state.virtual_meetings.unshift(record);
  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'ENTITY_MUTATED',
    entityType: 'virtual_meeting',
    recordId: record.id,
    action: 'CREATE',
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({ success: true, meeting: record });
});

// ============================================================================
// 3. RESCHEDULE / UPDATE MEETING (HOST/ADMIN ONLY)
// ============================================================================
router.put('/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!isHostRole(user.role)) {
    res.status(403).json({
      error: `Role '${user.role}' cannot modify meeting settings.`,
      code: 'FORBIDDEN_HOST_ONLY'
    });
    return;
  }

  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);
  if (!meeting) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }
  if (meeting.institution_id !== user.institutionId) {
    res.status(403).json({ error: 'Cross-tenant access denied.', code: 'TENANT_ISOLATION_VIOLATION' });
    return;
  }

  const {
    title = meeting.title,
    scheduledDate = meeting.scheduled_date,
    scheduledTime = meeting.scheduled_time,
    agenda = meeting.agenda,
    recordingUrl = meeting.recording_url,
    attachmentDocIds = meeting.attachment_doc_ids
  } = req.body || {};

  const nextVersion = (meeting.version || 1) + 1;
  const nowIso = new Date().toISOString();

  if (db.engine === 'PostgreSQL') {
    await db.query(
      `UPDATE virtual_meetings
       SET title = $1, scheduled_date = $2, scheduled_time = $3, agenda = $4,
           recording_url = $5, attachment_doc_ids = $6, version = $7, updated_at = NOW()
       WHERE id = $8 AND institution_id = $9`,
      [
        title,
        scheduledDate,
        scheduledTime,
        agenda,
        recordingUrl,
        JSON.stringify(attachmentDocIds || []),
        nextVersion,
        meetingId,
        user.institutionId
      ]
    );
  }

  const state = db.getLocalState();
  const idx = (state.virtual_meetings || []).findIndex(
    (m: any) => m.id === meetingId && m.institution_id === user.institutionId
  );
  const updated = {
    ...meeting,
    title,
    scheduled_date: scheduledDate,
    scheduled_time: scheduledTime,
    agenda,
    recording_url: recordingUrl,
    attachment_doc_ids: attachmentDocIds || [],
    version: nextVersion,
    updated_at: nowIso
  };
  if (idx !== -1) {
    state.virtual_meetings[idx] = updated;
    db.saveLocalState();
  }

  res.json({ success: true, meeting: updated });
});

// ============================================================================
// 4. MEETING INVITATIONS — HOST-ONLY INVITE LINKS
// ============================================================================
router.get('/:id/invites', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!isHostRole(user.role)) {
    res.status(403).json({ error: 'Only meeting hosts or school staff can manage invitations.', code: 'FORBIDDEN_HOST_ONLY' });
    return;
  }
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);
  if (!meeting || meeting.institution_id !== user.institutionId) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }

  let invites: any[] = [];
  if (db.engine === 'PostgreSQL') {
    try {
      invites = await db.query(
        `SELECT id, invitee_type, invitee_id, source_entity_id, invitee_name, invitee_email, invitee_phone,
                class_grade, section, invite_status, accepted_at, created_at
         FROM meeting_invites
         WHERE institution_id = $1 AND meeting_id = $2
         ORDER BY created_at DESC`,
        [user.institutionId, meetingId]
      );
    } catch (err: any) {
      res.status(500).json({ error: `Unable to load meeting invitations: ${err.message}`, code: 'INVITE_LIST_FAILED' });
      return;
    }
  } else {
    const state = db.getLocalState();
    invites = (state.meeting_invites || []).filter(
      (invite: any) => invite.institution_id === user.institutionId && invite.meeting_id === meetingId
    ).map((invite: any) => ({
      id: invite.id, invitee_type: invite.invitee_type, invitee_id: invite.invitee_id, source_entity_id: invite.source_entity_id,
      invitee_name: invite.invitee_name, invitee_email: invite.invitee_email,
      invitee_phone: invite.invitee_phone, class_grade: invite.class_grade,
      section: invite.section, invite_status: invite.invite_status,
      accepted_at: invite.accepted_at, created_at: invite.created_at
    }));
  }
  res.json({ success: true, meetingId, invites });
});

router.post('/:id/invites', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!isHostRole(user.role)) {
    res.status(403).json({ error: 'Only meeting hosts or school staff can invite participants.', code: 'FORBIDDEN_HOST_ONLY' });
    return;
  }
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);
  if (!meeting || meeting.institution_id !== user.institutionId) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }
  if (['ENDED', 'CANCELLED'].includes(String(meeting.status || '').toUpperCase())) {
    res.status(409).json({ error: 'This meeting has ended or was cancelled. Create a new meeting to send invitations.', code: 'MEETING_NOT_INVITABLE' });
    return;
  }

  const requested = Array.isArray(req.body?.invitees) ? req.body.invitees : [];
  if (!requested.length || requested.length > 100) {
    res.status(400).json({ error: 'Select between 1 and 100 participants.', code: 'INVITEE_COUNT_INVALID' });
    return;
  }

  const origin = String(process.env.PUBLIC_APP_ORIGIN || APP_VERSION.productionOrigin || 'https://teqverse-school-management-software.vercel.app').replace(/\/+$/, '');
  const state = db.getLocalState();
  if (!Array.isArray(state.meeting_invites)) state.meeting_invites = [];
  const seen = new Set<string>();
  const createdInvites: any[] = [];

  for (const requestedInvitee of requested) {
    const inviteeType = String(requestedInvitee?.entityType || '').toLowerCase();
    const inviteeId = String(requestedInvitee?.entityId || '').trim();
    const requestedAdmissionNo = String(requestedInvitee?.admissionNo || '').trim();
    const requestedEmployeeId = String(requestedInvitee?.employeeId || '').trim();
    if (!['student', 'staff'].includes(inviteeType) || !inviteeId || inviteeId.length > 64) {
      res.status(400).json({ error: 'Each invitee requires a valid entityType and entityId.', code: 'INVITEE_INVALID' });
      return;
    }
    const dedupeKey = `${inviteeType}:${inviteeId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    let person: any = null;
    if (db.engine === 'PostgreSQL') {
      try {
        const rows = inviteeType === 'student'
          ? await db.query(
              `SELECT id, student_id, first_name, last_name, admission_no, class_grade, section, parent_name, parent_phone, parent_email, COALESCE(is_deleted, FALSE) AS is_deleted
               FROM students
               WHERE institution_id = $1
                 AND (($2 <> '' AND (id = $2 OR student_id = $2)) OR ($3 <> '' AND admission_no = $3))
               ORDER BY CASE WHEN id = $2 THEN 0 WHEN student_id = $2 THEN 1 ELSE 2 END
               LIMIT 1`,
              [user.institutionId, inviteeId, requestedAdmissionNo]
            )
          : await db.query(
              `SELECT id, name, emp_id, role, designation, department, phone, email
               FROM staff
               WHERE institution_id = $1
                 AND (($2 <> '' AND id = $2) OR ($3 <> '' AND emp_id = $3))
               ORDER BY CASE WHEN id = $2 THEN 0 ELSE 1 END
               LIMIT 1`,
              [user.institutionId, inviteeId, requestedEmployeeId]
            );
        person = rows[0] || null;
      } catch (err: any) {
        res.status(500).json({ error: `Unable to resolve invitee from the institution directory: ${err.message}`, code: 'INVITEE_LOOKUP_FAILED' });
        return;
      }
    } else {
      const records = inviteeType === 'student' ? (state.students || []) : (state.staff || []);
      person = records.find((entry: any) => {
        const ids = [entry.id, entry.studentId, entry.student_id, entry.staffId, entry.staff_id]
          .filter(Boolean).map((value: any) => String(value));
        const naturalKeys = inviteeType === 'student'
          ? [entry.admissionNo, entry.admission_no]
          : [entry.empId, entry.emp_id, entry.employeeId, entry.employee_id];
        const requestedNaturalKey = inviteeType === 'student' ? requestedAdmissionNo : requestedEmployeeId;
        return (ids.includes(inviteeId) || Boolean(requestedNaturalKey && naturalKeys.some((value: any) => String(value || '').trim() === requestedNaturalKey))) &&
          String(entry.institution_id || entry.institutionId || user.institutionId) === user.institutionId;
      }) || null;
    }
    if (!person) {
      res.status(404).json({ error: `Selected ${inviteeType} '${inviteeId}' was not found in this institution. Refresh the directory and try again.`, code: 'INVITEE_NOT_FOUND' });
      return;
    }
    if (inviteeType === 'student' && Boolean(person.is_deleted || person.isDeleted)) {
      res.status(409).json({
        error: `Student '${person.admission_no || inviteeId}' is archived or deleted and cannot receive meeting invitations. Refresh the directory and select an active student.`,
        code: 'STUDENT_NOT_INVITABLE'
      });
      return;
    }

    const resolvedInviteeId = String(person.id || person.studentId || person.student_id || person.staffId || person.staff_id || inviteeId).trim();
    const first = String(person.first_name || person.firstName || '').trim();
    const last = String(person.last_name || person.lastName || '').trim();
    const inviteeName = inviteeType === 'student'
      ? `${first} ${last}`.trim() || String(person.name || person.fullName || 'Student')
      : String(person.name || person.full_name || person.fullName || 'Staff member');
    const inviteeEmail = String(inviteeType === 'student'
      ? (person.parent_email || person.parentEmail || '')
      : (person.email || '')).trim() || null;
    const inviteePhone = String(inviteeType === 'student'
      ? (person.parent_phone || person.parentPhone || person.father_phone || person.fatherPhone || '')
      : (person.phone || '')).trim() || null;
    const classGrade = inviteeType === 'student' ? String(person.class_grade || person.classGrade || '').trim() || null : null;
    const section = inviteeType === 'student' ? String(person.section || '').trim() || null : null;
    const inviteToken = crypto.randomBytes(32).toString('hex');
    const inviteTokenHash = crypto.createHash('sha256').update(inviteToken).digest('hex');
    const nowIso = new Date().toISOString();
    const inviteRecord: any = {
      id: `minv-${crypto.randomUUID()}`, institution_id: user.institutionId, meeting_id: meetingId,
      invitee_type: inviteeType, invitee_id: resolvedInviteeId, source_entity_id: inviteeId, invitee_name: inviteeName,
      invitee_email: inviteeEmail, invitee_phone: inviteePhone, class_grade: classGrade,
      section, invite_token_hash: inviteTokenHash, invite_status: 'PENDING',
      created_by_user_id: user.id, accepted_at: null, created_at: nowIso, updated_at: nowIso
    };

    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          `INSERT INTO meeting_invites (
             id, institution_id, meeting_id, invitee_type, invitee_id, source_entity_id, invitee_name,
             invitee_email, invitee_phone, class_grade, section, invite_token_hash,
             invite_status, created_by_user_id, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PENDING',$13,NOW(),NOW())
           ON CONFLICT (institution_id, meeting_id, invitee_type, invitee_id) DO UPDATE SET
             source_entity_id = CASE WHEN EXCLUDED.source_entity_id = EXCLUDED.invitee_id THEN meeting_invites.source_entity_id ELSE EXCLUDED.source_entity_id END,
             invitee_name = EXCLUDED.invitee_name, invitee_email = EXCLUDED.invitee_email,
             invitee_phone = EXCLUDED.invitee_phone, class_grade = EXCLUDED.class_grade,
             section = EXCLUDED.section, invite_token_hash = EXCLUDED.invite_token_hash,
             invite_status = 'PENDING', accepted_at = NULL, updated_at = NOW()
           RETURNING id, invitee_type, invitee_id, source_entity_id, invitee_name, invitee_email, invitee_phone,
                     class_grade, section, invite_status, created_at`,
          [inviteRecord.id, inviteRecord.institution_id, inviteRecord.meeting_id, inviteRecord.invitee_type,
           inviteRecord.invitee_id, inviteRecord.source_entity_id, inviteRecord.invitee_name, inviteRecord.invitee_email, inviteRecord.invitee_phone,
           inviteRecord.class_grade, inviteRecord.section, inviteRecord.invite_token_hash, inviteRecord.created_by_user_id]
        );
        Object.assign(inviteRecord, rows[0] || {});
      } catch (err: any) {
        res.status(500).json({ error: `Unable to save participant invitation: ${err.message}`, code: 'INVITE_SAVE_FAILED' });
        return;
      }
    }

    const localIndex = state.meeting_invites.findIndex((entry: any) =>
      entry.institution_id === user.institutionId && entry.meeting_id === meetingId &&
      entry.invitee_type === inviteeType && String(entry.invitee_id) === resolvedInviteeId
    );
    if (localIndex >= 0) {
      const previousInvite = state.meeting_invites[localIndex];
      if (String(inviteRecord.source_entity_id) === resolvedInviteeId && previousInvite.source_entity_id) {
        inviteRecord.source_entity_id = previousInvite.source_entity_id;
      }
      state.meeting_invites[localIndex] = { ...previousInvite, ...inviteRecord };
    } else {
      state.meeting_invites.unshift(inviteRecord);
    }
    db.saveLocalState();

    const query = new URLSearchParams({ tab: 'meetings', meetingId, inviteToken });
    const inviteUrl = `${origin}/?${query.toString()}`;

    // Resolve login accounts that represent the invited directory record.
    // Students notify both their student login and linked guardian accounts;
    // teacher/staff invitations notify only the matching staff login.
    let notificationRecipients: Array<{ id: string; role: string }> = [];
    let recipientLookupFailed = false;
    if (db.engine === 'PostgreSQL') {
      try {
        if (inviteeType === 'student') {
          const studentIds = Array.from(new Set([
            resolvedInviteeId,
            String(person.student_id || '').trim()
          ].filter(Boolean)));
          notificationRecipients = await db.query(
            `SELECT id, role
             FROM users
             WHERE institution_id = $1
               AND is_active = TRUE
               AND COALESCE(is_locked, FALSE) = FALSE
               AND (
                 (
                   LOWER(role) = 'student'
                   AND (
                     student_id = ANY($2::text[])
                     OR linked_entity_id = ANY($2::text[])
                   )
                 )
                 OR (
                   LOWER(role) = 'parent'
                   AND (
                     linked_entity_id = ANY($2::text[])
                     OR COALESCE(linked_student_ids, '[]'::jsonb) ?| $2::text[]
                   )
                 )
               )`,
            [user.institutionId, studentIds]
          );
        } else {
          // Resolve staff accounts using the directory link first, then exact
          // institution-scoped email/phone matches for older accounts created
          // before directory linking was enforced.
          const staffLinkKeys = Array.from(new Set([
            resolvedInviteeId,
            String(person.id || '').trim(),
            String(person.emp_id || person.employee_id || '').trim(),
            requestedEmployeeId
          ].filter(Boolean)));
          const staffEmail = String(person.email || '').trim().toLowerCase();
          const staffPhoneDigits = String(person.phone || '').replace(/[^0-9]/g, '');
          notificationRecipients = await db.query(
            `SELECT id, role
             FROM users
             WHERE institution_id = $1
               AND COALESCE(is_active, TRUE) = TRUE
               AND COALESCE(is_locked, FALSE) = FALSE
               AND LOWER(COALESCE(status, 'Active')) NOT IN ('deactivated', 'suspended', 'inactive')
               AND LOWER(role) IN ('teacher', 'staff')
               AND (
                 linked_entity_id = ANY($2::text[])
                 OR ($3 <> '' AND LOWER(TRIM(COALESCE(email, ''))) = $3)
                 OR ($4 <> '' AND regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') = $4)
               )
             ORDER BY CASE
               WHEN linked_entity_id = ANY($2::text[]) THEN 0
               WHEN $3 <> '' AND LOWER(TRIM(COALESCE(email, ''))) = $3 THEN 1
               ELSE 2
             END
             LIMIT 1`,
            [user.institutionId, staffLinkKeys, staffEmail, staffPhoneDigits]
          );
        }
      } catch (recipientErr: any) {
        recipientLookupFailed = true;
        console.warn('[MeetingInvites] Unable to resolve recipient login accounts:', recipientErr.message);
      }
    } else {
      const localUsers = (state.users || []).filter((account: any) =>
        String(account.institution_id || account.institutionId) === String(user.institutionId) &&
        account.status !== 'Deactivated' &&
        !Boolean(account.isLocked || account.is_locked)
      );
      if (inviteeType === 'student') {
        const studentIds = new Set([
          resolvedInviteeId,
          String(person.student_id || '').trim()
        ].filter(Boolean));
        notificationRecipients = localUsers.filter((account: any) => {
          const role = String(account.role || '').toLowerCase();
          const linkedType = String(account.linkedEntityType || account.linked_entity_type || '').toLowerCase();
          const linkedId = String(account.linkedEntityId || account.linked_entity_id || account.student_id || account.studentId || '');
          const linkedChildrenRaw = account.linkedStudentIds || account.linked_student_ids || [];
          let linkedChildren: string[] = [];
          if (Array.isArray(linkedChildrenRaw)) linkedChildren = linkedChildrenRaw.map(String);
          else if (typeof linkedChildrenRaw === 'string') {
            try {
              const parsed = JSON.parse(linkedChildrenRaw);
              if (Array.isArray(parsed)) linkedChildren = parsed.map(String);
            } catch {}
          }
          return (role === 'student' && studentIds.has(linkedId)) ||
            (role === 'parent' && (studentIds.has(linkedId) || linkedChildren.some(id => studentIds.has(id))));
        }).map((account: any) => ({ id: String(account.id), role: String(account.role) }));
      } else {
        const staffLinkKeys = new Set([
          resolvedInviteeId,
          String(person.id || '').trim(),
          String(person.emp_id || person.employee_id || '').trim(),
          requestedEmployeeId
        ].filter(Boolean));
        const staffEmail = String(person.email || '').trim().toLowerCase();
        const staffPhoneDigits = String(person.phone || '').replace(/[^0-9]/g, '');
        notificationRecipients = localUsers.filter((account: any) => {
          const role = String(account.role || '').toLowerCase();
          if (!['teacher', 'staff'].includes(role)) return false;
          const linkedId = String(account.linkedEntityId || account.linked_entity_id || '');
          const email = String(account.email || '').trim().toLowerCase();
          const phoneDigits = String(account.phone || '').replace(/[^0-9]/g, '');
          return staffLinkKeys.has(linkedId) ||
            Boolean(staffEmail && email === staffEmail) ||
            Boolean(staffPhoneDigits && phoneDigits === staffPhoneDigits);
        }).map((account: any) => ({ id: String(account.id), role: String(account.role) }));
      }
    }

    const notificationRecipientsById = new Map(
      notificationRecipients.map(recipient => [String(recipient.id), recipient])
    );
    let notificationQueuedCount = 0;
    for (const recipient of notificationRecipientsById.values()) {
      try {
        await createInAppNotification({
          institutionId: user.institutionId,
          recipientUserId: recipient.id,
          recipientRole: recipient.role,
          title: `Live meeting invitation: ${meeting.title}`,
          body: `You have been invited to ${meeting.title} on ${meeting.scheduled_date || meeting.scheduledDate || 'the scheduled date'} at ${meeting.scheduled_time || meeting.scheduledTime || 'the scheduled time'}.`,
          category: 'MEETING_INVITE',
          priority: 'HIGH',
          actionUrl: inviteUrl,
          dataPayload: {
            type: 'MEETING_INVITE',
            meetingId,
            meetingTitle: meeting.title,
            inviteId: inviteRecord.id,
            inviteeType,
            inviteeId: resolvedInviteeId,
            inviteToken,
            inviteUrl,
            classGrade,
            section
          }
        });
        notificationQueuedCount += 1;
      } catch (notificationErr: any) {
        console.warn('[MeetingInvites] Invitation was saved but a recipient notification could not be persisted:', notificationErr.message);
      }
    }

    const notificationStatus = recipientLookupFailed
      ? 'LOOKUP_FAILED'
      : notificationRecipientsById.size === 0
        ? 'NO_LOGIN_ACCOUNT'
        : notificationQueuedCount === notificationRecipientsById.size
          ? 'QUEUED'
          : notificationQueuedCount > 0
            ? 'PARTIAL_FAILURE'
            : 'SAVE_FAILED';

    createdInvites.push({
      id: inviteRecord.id, inviteeType, inviteeId: resolvedInviteeId, inviteeName, inviteeEmail, inviteePhone,
      classGrade, section, inviteStatus: 'PENDING',
      sourceEntityId: inviteRecord.source_entity_id || inviteeId,
      inviteUrl,
      notifiedAccountCount: notificationRecipientsById.size,
      notificationRecipientCount: notificationRecipientsById.size,
      notificationQueuedCount,
      notificationStatus
    });
  }

  broadcastSyncEvent(user.institutionId, {
    type: 'ENTITY_MUTATED', entityType: 'meeting_invite', recordId: meetingId,
    action: 'CREATE', actorId: user.id, actorName: user.fullName || user.username
  });
  res.status(201).json({ success: true, meetingId, invites: createdInvites, count: createdInvites.length });
});

// ============================================================================
// 4. JOIN LIVE CLASS / VIRTUAL MEETING (TOKEN GENERATION & ATTENDANCE LOG)
// ============================================================================
router.post('/:id/join', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);
  const rawInviteToken = String(req.body?.inviteToken || '').trim();
  let validatedInvite: any = null;

  if (rawInviteToken) {
    const inviteTokenHash = crypto.createHash('sha256').update(rawInviteToken).digest('hex');
    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          `SELECT id, institution_id, meeting_id, invitee_type, invitee_id, source_entity_id, invitee_email, invitee_phone, invite_status
           FROM meeting_invites
           WHERE institution_id = $1 AND meeting_id = $2 AND invite_token_hash = $3
           LIMIT 1`,
          [user.institutionId, meetingId, inviteTokenHash]
        );
        validatedInvite = rows[0] || null;
      } catch (err: any) {
        res.status(500).json({ error: `Invitation verification failed: ${err.message}`, code: 'INVITE_VALIDATION_FAILED' });
        return;
      }
    } else {
      const state = db.getLocalState();
      validatedInvite = (state.meeting_invites || []).find((invite: any) =>
        invite.institution_id === user.institutionId && invite.meeting_id === meetingId &&
        invite.invite_token_hash === inviteTokenHash
      ) || null;
    }

    if (!validatedInvite || ['REVOKED', 'CANCELLED'].includes(String(validatedInvite.invite_status || '').toUpperCase())) {
      res.status(403).json({ error: 'This meeting invitation link is invalid or no longer active.', code: 'INVALID_INVITE_TOKEN' });
      return;
    }

    // Invitation tokens are participant-specific for both students and staff.
    const inviteeType = String(validatedInvite.invitee_type || '').toLowerCase();
    const userRole = String(user.role || '').toLowerCase();
    if (inviteeType === 'student') {
      if (userRole !== 'student' && userRole !== 'parent') {
        res.status(403).json({ error: 'This invitation is intended for the selected student or linked guardian.', code: 'INVITE_TARGET_MISMATCH' });
        return;
      }
      const linkedStudents = await getCallerStudents(user);
      if (!linkedStudents.some((student: any) => {
        const linkedIds = [student.id, student.student_id, student.studentId].filter(Boolean).map((value: any) => String(value));
        return linkedIds.includes(String(validatedInvite.invitee_id)) || linkedIds.includes(String(validatedInvite.source_entity_id || ''));
      })) {
        res.status(403).json({ error: 'This invitation belongs to a different student or guardian account.', code: 'INVITE_TARGET_MISMATCH' });
        return;
      }
    } else if (inviteeType === 'staff') {
      const state = db.getLocalState();
      const linkedStaffIds = new Set<string>([String(user.id)]);
      const localUser = (state.users || []).find((entry: any) =>
        String(entry.id) === String(user.id) && String(entry.institution_id || entry.institutionId || user.institutionId) === user.institutionId
      );
      if (localUser) {
        const entityType = String(localUser.linked_entity_type || localUser.linkedEntityType || '').toLowerCase();
        const entityId = localUser.linked_entity_id || localUser.linkedEntityId;
        if (entityId && ['staff', 'teacher', 'employee', 'class teacher'].includes(entityType)) linkedStaffIds.add(String(entityId));
        for (const key of ['staff_id', 'staffId', 'employee_id', 'employeeId']) {
          if (localUser[key]) linkedStaffIds.add(String(localUser[key]));
        }
      }
      const linkedStaffRecord = (state.staff || []).find((entry: any) =>
        String(entry.user_id || entry.userId || entry.app_user_id || entry.appUserId || '') === String(user.id) &&
        String(entry.institution_id || entry.institutionId || user.institutionId) === user.institutionId
      );
      if (linkedStaffRecord) {
        for (const key of ['id', 'staffId', 'staff_id']) {
          if (linkedStaffRecord[key]) linkedStaffIds.add(String(linkedStaffRecord[key]));
        }
      }
      if (db.engine === 'PostgreSQL') {
        try {
          const linkedRows = await db.query(
            'SELECT linked_entity_type, linked_entity_id FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
            [user.id, user.institutionId]
          );
          const linked = linkedRows[0];
          const entityType = String(linked?.linked_entity_type || '').toLowerCase();
          if (linked?.linked_entity_id && ['staff', 'teacher', 'employee', 'class teacher'].includes(entityType)) {
            linkedStaffIds.add(String(linked.linked_entity_id));
          }
        } catch {
          // Fall back to the institution-scoped local user mapping above.
        }
      }

      // Older staff accounts may have been matched to directory records by
      // email/phone when the invitation was created, without a linked_entity_id.
      // Re-apply that same identity mapping at join time, always within this tenant.
      let identityMatched = false;
      const inviteEmail = String(validatedInvite.invitee_email || '').trim().toLowerCase();
      const invitePhone = String(validatedInvite.invitee_phone || '').replace(/[^0-9]/g, '');
      if (db.engine === 'PostgreSQL') {
        if (inviteEmail) {
          const emailRows = await db.query(
            `SELECT id FROM users
             WHERE institution_id = $1
               AND LOWER(TRIM(COALESCE(email, ''))) = $2
               AND LOWER(role) IN ('teacher', 'staff')
               AND COALESCE(is_active, TRUE) = TRUE
               AND COALESCE(is_locked, FALSE) = FALSE
               AND LOWER(COALESCE(status, 'Active')) NOT IN ('deactivated', 'suspended', 'inactive')
             ORDER BY id
             LIMIT 2`,
            [user.institutionId, inviteEmail]
          );
          identityMatched = emailRows.length === 1 && String(emailRows[0].id) === String(user.id);
        }
        if (!identityMatched && invitePhone) {
          const phoneRows = await db.query(
            `SELECT id FROM users
             WHERE institution_id = $1
               AND regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') = $2
               AND LOWER(role) IN ('teacher', 'staff')
               AND COALESCE(is_active, TRUE) = TRUE
               AND COALESCE(is_locked, FALSE) = FALSE
               AND LOWER(COALESCE(status, 'Active')) NOT IN ('deactivated', 'suspended', 'inactive')
             ORDER BY id
             LIMIT 2`,
            [user.institutionId, invitePhone]
          );
          identityMatched = phoneRows.length === 1 && String(phoneRows[0].id) === String(user.id);
        }
      } else {
        const eligibleUsers = (state.users || []).filter((account: any) =>
          String(account.institution_id || account.institutionId || '') === user.institutionId &&
          ['teacher', 'staff'].includes(String(account.role || '').toLowerCase()) &&
          account.status !== 'Deactivated' &&
          !['suspended', 'inactive'].includes(String(account.status || '').toLowerCase()) &&
          account.is_active !== false && account.isActive !== false &&
          !Boolean(account.isLocked || account.is_locked)
        );
        if (inviteEmail) {
          const emailMatches = eligibleUsers.filter((account: any) =>
            String(account.email || '').trim().toLowerCase() === inviteEmail
          );
          identityMatched = emailMatches.length === 1 && String(emailMatches[0].id) === String(user.id);
        }
        if (!identityMatched && invitePhone) {
          const phoneMatches = eligibleUsers.filter((account: any) =>
            String(account.phone || '').replace(/[^0-9]/g, '') === invitePhone
          );
          identityMatched = phoneMatches.length === 1 && String(phoneMatches[0].id) === String(user.id);
        }
      }

      if (!linkedStaffIds.has(String(validatedInvite.invitee_id)) &&
          !linkedStaffIds.has(String(validatedInvite.source_entity_id || '')) &&
          !identityMatched) {
        res.status(403).json({ error: 'This invitation belongs to a different staff account.', code: 'INVITE_TARGET_MISMATCH' });
        return;
      }
    } else {
      res.status(403).json({ error: 'Unsupported invitation recipient type.', code: 'INVITE_TARGET_MISMATCH' });
      return;
    }
  }

  const eligibility = await checkJoinEligibility(meeting, user, Boolean(validatedInvite));
  if (!eligibility.allowed) {
    res.status(eligibility.status).json({ error: eligibility.error, code: eligibility.code });
    return;
  }

  const participantRole: 'HOST' | 'PARTICIPANT' = isHostRole(user.role) ? 'HOST' : 'PARTICIPANT';
  const expiresAtMs = Date.now() + 2 * 60 * 60 * 1000; // 2 hours
  const joinToken = generateMeetingJoinToken({
    meetingId: meeting.id,
    roomName: meeting.room_name,
    institutionId: user.institutionId,
    userId: user.id,
    userName: user.fullName || user.username,
    role: user.role,
    participantRole,
    expiresAtMs
  });

  const nowIso = new Date().toISOString();

  if (validatedInvite && (String(user.role).toLowerCase() === 'student' || String(user.role).toLowerCase() === 'parent')) {
    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(
          `UPDATE meeting_invites SET invite_status = 'ACCEPTED', accepted_at = COALESCE(accepted_at, NOW()), updated_at = NOW()
           WHERE id = $1 AND institution_id = $2 AND meeting_id = $3`,
          [validatedInvite.id, user.institutionId, meeting.id]
        );
      } catch (err: any) {
        console.warn('[MeetingRoutes] Could not mark invite accepted:', err.message);
      }
    }
    const localState = db.getLocalState();
    const localInvite = (localState.meeting_invites || []).find((invite: any) => invite.id === validatedInvite.id);
    if (localInvite) {
      localInvite.invite_status = 'ACCEPTED';
      localInvite.accepted_at = localInvite.accepted_at || nowIso;
      localInvite.updated_at = nowIso;
      db.saveLocalState();
    }
  }

  // If Host joins a SCHEDULED meeting, transition status to LIVE
  if (participantRole === 'HOST' && meeting.status === 'SCHEDULED') {
    meeting.status = 'LIVE';
    meeting.started_at = nowIso;
    if (db.engine === 'PostgreSQL') {
      await db.query(
        "UPDATE virtual_meetings SET status = 'LIVE', started_at = COALESCE(started_at, NOW()), updated_at = NOW() WHERE id = $1 AND institution_id = $2",
        [meeting.id, user.institutionId]
      );
    }
    const state = db.getLocalState();
    const mIdx = (state.virtual_meetings || []).findIndex((m: any) => m.id === meeting.id);
    if (mIdx !== -1) {
      state.virtual_meetings[mIdx].status = 'LIVE';
      state.virtual_meetings[mIdx].started_at = nowIso;
    }
  }

  // Idempotent attendance tracking in meeting_participants
  const participantRecordId = `mp-${crypto.createHash('sha256').update(`${meeting.id}-${user.id}`).digest('hex').slice(0, 32)}`;
  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO meeting_participants (
          id, institution_id, meeting_id, user_id, user_name, user_role,
          participant_role, joined_at, attendance_status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), 'PRESENT', NOW(), NOW())
        ON CONFLICT (meeting_id, user_id) DO UPDATE SET
          updated_at = NOW(),
          attendance_status = 'PRESENT'`,
        [
          participantRecordId,
          user.institutionId,
          meeting.id,
          user.id,
          user.fullName || user.username,
          user.role,
          participantRole
        ]
      );
    } catch (err: any) {
      console.warn('[MeetingRoutes] Participant attendance upsert warning:', err.message);
    }
  }

  const state = db.getLocalState();
  if (!Array.isArray(state.meeting_participants)) state.meeting_participants = [];
  const existingIdx = state.meeting_participants.findIndex(
    (p: any) => p.meeting_id === meeting.id && p.user_id === user.id
  );
  const participantEntry = {
    id: participantRecordId,
    institution_id: user.institutionId,
    meeting_id: meeting.id,
    user_id: user.id,
    user_name: user.fullName || user.username,
    user_role: user.role,
    participant_role: participantRole,
    joined_at: existingIdx !== -1 ? state.meeting_participants[existingIdx].joined_at : nowIso,
    left_at: null,
    duration_seconds: existingIdx !== -1 ? state.meeting_participants[existingIdx].duration_seconds || 0 : 0,
    attendance_status: 'PRESENT',
    created_at: existingIdx !== -1 ? state.meeting_participants[existingIdx].created_at : nowIso,
    updated_at: nowIso
  };
  if (existingIdx !== -1) {
    state.meeting_participants[existingIdx] = participantEntry;
  } else {
    state.meeting_participants.push(participantEntry);
  }
  db.saveLocalState();

  res.json({
    success: true,
    meetingId: meeting.id,
    roomName: meeting.room_name,
    provider: meeting.provider,
    participantRole,
    joinToken,
    expiresAt: new Date(expiresAtMs).toISOString(),
    permissions: {
      canEndMeeting: participantRole === 'HOST',
      canMuteAll: participantRole === 'HOST',
      canRemoveParticipant: participantRole === 'HOST',
      canShareScreen: true,
      canPublishAudio: true,
      canPublishVideo: true
    },
    attendance: participantEntry
  });
});

// ============================================================================
// 5. LEAVE MEETING & RECORD DURATION
// ============================================================================
router.post('/:id/leave', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);

  if (!meeting || meeting.institution_id !== user.institutionId) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const state = db.getLocalState();
  if (!Array.isArray(state.meeting_participants)) state.meeting_participants = [];
  const pIdx = state.meeting_participants.findIndex(
    (p: any) => p.meeting_id === meetingId && p.user_id === user.id
  );

  let durationSeconds = 60;
  if (pIdx !== -1 && state.meeting_participants[pIdx].joined_at) {
    const joinedMs = new Date(state.meeting_participants[pIdx].joined_at).getTime();
    durationSeconds = Math.max(1, Math.round((nowMs - joinedMs) / 1000));
    state.meeting_participants[pIdx].left_at = nowIso;
    state.meeting_participants[pIdx].duration_seconds = durationSeconds;
    state.meeting_participants[pIdx].updated_at = nowIso;
    db.saveLocalState();
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `UPDATE meeting_participants
         SET left_at = NOW(),
             duration_seconds = GREATEST(1, EXTRACT(EPOCH FROM (NOW() - joined_at))::int),
             updated_at = NOW()
         WHERE meeting_id = $1 AND user_id = $2 AND institution_id = $3`,
        [meetingId, user.id, user.institutionId]
      );
    } catch (err: any) {
      console.warn('[MeetingRoutes] Leave update warning:', err.message);
    }
  }

  res.json({
    success: true,
    meetingId,
    userId: user.id,
    leftAt: nowIso,
    durationSeconds
  });
});

// ============================================================================
// 6. END LIVE MEETING FOR ALL PARTICIPANTS (HOST/ADMIN ONLY)
// ============================================================================
router.post('/:id/end', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!isHostRole(user.role)) {
    res.status(403).json({
      error: `Role '${user.role}' is not permitted to end a live class session. Only the Host or School Admin can end the session.`,
      code: 'FORBIDDEN_HOST_ONLY'
    });
    return;
  }

  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);
  if (!meeting) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }
  if (meeting.institution_id !== user.institutionId) {
    res.status(403).json({ error: 'Cross-tenant access denied.', code: 'TENANT_ISOLATION_VIOLATION' });
    return;
  }

  // Strictly enforce that only the meeting host OR a school/platform administrator can end the session
  const isAdminOverride = ['super admin', 'platform owner', 'school admin', 'principal', 'admin'].includes(String(user.role || '').trim().toLowerCase());
  const isMeetingHost = String(meeting.host_user_id || '') === String(user.id);
  if (!isAdminOverride && !isMeetingHost) {
    res.status(403).json({
      error: 'Only the session host or an authorized school administrator can end this live class.',
      code: 'FORBIDDEN_HOST_ONLY'
    });
    return;
  }

  const nowIso = new Date().toISOString();

  if (db.engine === 'PostgreSQL') {
    await db.query(
      "UPDATE virtual_meetings SET status = 'COMPLETED', ended_at = NOW(), updated_at = NOW() WHERE id = $1 AND institution_id = $2",
      [meetingId, user.institutionId]
    );
  }

  const state = db.getLocalState();
  const idx = (state.virtual_meetings || []).findIndex(
    (m: any) => m.id === meetingId && m.institution_id === user.institutionId
  );
  if (idx !== -1) {
    state.virtual_meetings[idx].status = 'COMPLETED';
    state.virtual_meetings[idx].ended_at = nowIso;
    state.virtual_meetings[idx].updated_at = nowIso;
    db.saveLocalState();
  }

  res.json({
    success: true,
    meetingId,
    status: 'COMPLETED',
    endedAt: nowIso,
    endedBy: user.fullName || user.username
  });
});

// ============================================================================
// 7. CANCEL SCHEDULED MEETING (HOST/ADMIN ONLY)
// ============================================================================
router.post('/:id/cancel', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (!isHostRole(user.role)) {
    res.status(403).json({
      error: `Role '${user.role}' cannot cancel a scheduled class or meeting.`,
      code: 'FORBIDDEN_HOST_ONLY'
    });
    return;
  }

  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);
  if (!meeting) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }
  if (meeting.institution_id !== user.institutionId) {
    res.status(403).json({ error: 'Cross-tenant access denied.', code: 'TENANT_ISOLATION_VIOLATION' });
    return;
  }

  const nowIso = new Date().toISOString();
  if (db.engine === 'PostgreSQL') {
    await db.query(
      "UPDATE virtual_meetings SET status = 'CANCELLED', ended_at = NOW(), updated_at = NOW() WHERE id = $1 AND institution_id = $2",
      [meetingId, user.institutionId]
    );
  }

  const state = db.getLocalState();
  const idx = (state.virtual_meetings || []).findIndex(
    (m: any) => m.id === meetingId && m.institution_id === user.institutionId
  );
  if (idx !== -1) {
    state.virtual_meetings[idx].status = 'CANCELLED';
    state.virtual_meetings[idx].ended_at = nowIso;
    state.virtual_meetings[idx].updated_at = nowIso;
    db.saveLocalState();
  }

  res.json({
    success: true,
    meetingId,
    status: 'CANCELLED',
    cancelledAt: nowIso
  });
});

// ============================================================================
// 8. GET MEETING ATTENDANCE ROSTER
// ============================================================================
router.get('/:id/attendance', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);

  if (!meeting) {
    res.status(404).json({ error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }
  if (meeting.institution_id !== user.institutionId) {
    res.status(403).json({ error: 'Cross-tenant access denied.', code: 'TENANT_ISOLATION_VIOLATION' });
    return;
  }

  let participants: any[] = [];
  if (db.engine === 'PostgreSQL') {
    try {
      participants = await db.query(
        'SELECT * FROM meeting_participants WHERE meeting_id = $1 AND institution_id = $2 ORDER BY joined_at ASC',
        [meetingId, user.institutionId]
      );
    } catch (err: any) {
      console.warn('[MeetingRoutes] Attendance query fallback:', err.message);
    }
  }

  if (participants.length === 0) {
    const state = db.getLocalState();
    participants = (state.meeting_participants || []).filter(
      (p: any) => p.meeting_id === meetingId && p.institution_id === user.institutionId
    );
  }

  res.json({
    meetingId,
    title: meeting.title,
    status: meeting.status,
    participants,
    totalPresent: participants.length
  });
});

// ============================================================================
// 9. VERIFY ISSUED MEETING JOIN TOKEN (SIGNATURE, EXPIRY, ROOM & TENANT)
// ============================================================================
router.post('/:id/verify-token', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);

  if (!meeting) {
    res.status(404).json({ valid: false, error: 'Meeting not found.', code: 'MEETING_NOT_FOUND' });
    return;
  }
  if (meeting.institution_id !== user.institutionId) {
    res.status(403).json({ valid: false, error: 'Cross-tenant access denied.', code: 'TENANT_ISOLATION_VIOLATION' });
    return;
  }

  const statusUpper = String(meeting.status || 'SCHEDULED').toUpperCase();
  if (statusUpper === 'ENDED' || statusUpper === 'CANCELLED') {
    res.status(403).json({
      valid: false,
      error: `Meeting is ${statusUpper}; join token is no longer active.`,
      code: 'MEETING_ENDED_OR_CANCELLED'
    });
    return;
  }

  const joinToken = String(req.body?.joinToken || '').trim();
  const verification = verifyMeetingJoinToken(joinToken, {
    meetingId: meeting.id,
    roomName: meeting.room_name,
    institutionId: user.institutionId,
    userId: user.id
  });

  if (!verification.valid) {
    const status = verification.code === 'TOKEN_EXPIRED' ? 401 : 403;
    res.status(status).json({
      valid: false,
      code: verification.code,
      error: verification.error
    });
    return;
  }

  res.json({
    valid: true,
    code: 'OK',
    meetingId: meeting.id,
    roomName: meeting.room_name,
    provider: meeting.provider,
    claims: verification.payload
  });
});

export default router;
