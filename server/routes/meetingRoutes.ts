import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { broadcastSyncEvent } from './syncRoutes';

const router = Router();

const MEETING_TOKEN_SECRET =
  process.env.MEETING_TOKEN_SECRET || process.env.JWT_SECRET || 'teqverse-live-classroom-secret-2026';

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

function generateMeetingJoinToken(payload: {
  meetingId: string;
  roomName: string;
  institutionId: string;
  userId: string;
  userName: string;
  role: string;
  participantRole: 'HOST' | 'PARTICIPANT';
  expiresAtMs: number;
}): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', MEETING_TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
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
        'SELECT * FROM students WHERE institution_id = $1 AND id = ANY($2::text[])',
        [user.institutionId, ids]
      );
      if (sRows.length > 0) return sRows;
    } catch {
      // Fallback to local
    }
  }

  return (state.students || []).filter(
    (s: any) => s.institution_id === user.institutionId && ids.includes(String(s.id))
  );
}

async function checkJoinEligibility(
  meeting: any,
  user: { id: string; role: string; institutionId: string }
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
  if (statusUpper === 'CANCELLED' || statusUpper === 'ENDED') {
    return {
      allowed: false,
      status: 403,
      code: 'MEETING_ENDED_OR_CANCELLED',
      error: `Cannot join meeting because its status is '${statusUpper}'.`
    };
  }

  // Staff / Teachers / Admins in the same institution can join
  if (user.role !== 'Student' && user.role !== 'Parent') {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  // General meetings are open to all students/parents of the institution
  const scope = String(meeting.meeting_scope || 'Class');
  if (scope === 'General') {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  const callerStudents = await getCallerStudents(user);
  if (callerStudents.length === 0) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN_CLASS_MISMATCH',
      error: 'No linked student profile found to authorize entry into this class session.'
    };
  }

  if (scope === 'Individual' && meeting.student_id) {
    const matchesStudent = callerStudents.some(s => String(s.id) === String(meeting.student_id));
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

  // Class-scoped meeting: check class_grade & optional section
  if (meeting.class_grade) {
    const targetClass = String(meeting.class_grade).trim().toLowerCase();
    const targetSection = meeting.section ? String(meeting.section).trim().toLowerCase() : 'all';

    const matchesClass = callerStudents.some(s => {
      const sClass = String(s.class_grade || s.classGrade || '').trim().toLowerCase();
      const sSection = String(s.section || 'A').trim().toLowerCase();
      const classOk = sClass === targetClass;
      const sectionOk = !targetSection || targetSection === 'all' || sSection === targetSection;
      return classOk && sectionOk;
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
      console.warn('[MeetingRoutes] List query fallback:', err.message);
    }
  }

  if (meetings.length === 0) {
    const state = db.getLocalState();
    meetings = (state.virtual_meetings || []).filter(
      (m: any) => m.institution_id === user.institutionId
    );
  }

  res.json({
    meetings,
    provider: process.env.CLOUDFLARE_REALTIMEKIT_APP_ID ? 'CLOUDFLARE_REALTIMEKIT' : 'TEQVERSE_WEBRTC_JITSI'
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
// 4. JOIN LIVE CLASS / VIRTUAL MEETING (TOKEN GENERATION & ATTENDANCE LOG)
// ============================================================================
router.post('/:id/join', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const meetingId = req.params.id;
  const meeting = await fetchMeetingById(meetingId);

  const eligibility = await checkJoinEligibility(meeting, user);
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

  const nowIso = new Date().toISOString();

  if (db.engine === 'PostgreSQL') {
    await db.query(
      "UPDATE virtual_meetings SET status = 'ENDED', ended_at = NOW(), updated_at = NOW() WHERE id = $1 AND institution_id = $2",
      [meetingId, user.institutionId]
    );
  }

  const state = db.getLocalState();
  const idx = (state.virtual_meetings || []).findIndex(
    (m: any) => m.id === meetingId && m.institution_id === user.institutionId
  );
  if (idx !== -1) {
    state.virtual_meetings[idx].status = 'ENDED';
    state.virtual_meetings[idx].ended_at = nowIso;
    state.virtual_meetings[idx].updated_at = nowIso;
    db.saveLocalState();
  }

  res.json({
    success: true,
    meetingId,
    status: 'ENDED',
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

export default router;
