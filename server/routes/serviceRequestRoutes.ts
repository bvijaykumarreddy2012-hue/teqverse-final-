import { Router, Response } from 'express';
import { sendPushNotificationToUser } from '../services/pushNotificationService';
import crypto from 'crypto';
import { db } from '../db/connection';
import {
  authenticateToken,
  AuthenticatedRequest,
  requireRole,
  requirePermission
} from '../middleware/auth';

const router = Router();

// Helper: resolve caller's linked student IDs
async function getCallerLinkedStudentIds(user: any): Promise<Set<string>> {
  const allowed = new Set<string>();
  if (user.role === 'Student') {
    if (user.studentId) allowed.add(String(user.studentId));
    if (user.linkedEntityId) allowed.add(String(user.linkedEntityId));
  }
  if (user.role === 'Parent' || user.role === 'Student') {
    if (db.engine === 'PostgreSQL') {
      try {
        const rows = await db.query(
          'SELECT linked_entity_id, student_id, linked_student_ids FROM users WHERE id = $1 AND institution_id = $2',
          [user.id, user.institutionId]
        );
        if (rows.length > 0) {
          const r = rows[0];
          if (r.student_id) allowed.add(String(r.student_id));
          if (r.linked_entity_id) allowed.add(String(r.linked_entity_id));
          const arr = Array.isArray(r.linked_student_ids) ? r.linked_student_ids : [];
          arr.forEach((sid: any) => sid && allowed.add(String(sid)));
        }
      } catch {}
    } else {
      const state = db.getLocalState();
      const u = (state.users || []).find((x: any) => x.id === user.id);
      if (u) {
        if (u.studentId || u.student_id) allowed.add(String(u.studentId || u.student_id));
        if (u.linkedEntityId || u.linked_entity_id) allowed.add(String(u.linkedEntityId || u.linked_entity_id));
        const arr = u.linkedStudentIds || u.linked_student_ids || [];
        arr.forEach((sid: any) => sid && allowed.add(String(sid)));
      }
    }
  }
  return allowed;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  attendanceAlerts: boolean;
  feeAlerts: boolean;
  examAlerts: boolean;
  eventAnnouncements: boolean;
  meetingInvites: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppEnabled: true,
  pushEnabled: true,
  attendanceAlerts: true,
  feeAlerts: true,
  examAlerts: true,
  eventAnnouncements: true,
  meetingInvites: true
};

async function ensureNotificationPreferencesSchema(): Promise<void> {
  if (db.engine !== 'PostgreSQL') return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_notification_preferences (
      user_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (institution_id, user_id)
    )
  `);
}

async function getUserNotificationPreferences(institutionId: string, userId: string): Promise<NotificationPreferences> {
  try {
    if (db.engine === 'PostgreSQL') {
      await ensureNotificationPreferencesSchema();
      const rows = await db.query(
        'SELECT preferences FROM user_notification_preferences WHERE institution_id = $1 AND user_id = $2 LIMIT 1',
        [institutionId, userId]
      );
      if (rows.length > 0 && rows[0].preferences && typeof rows[0].preferences === 'object') {
        return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...rows[0].preferences };
      }
      return { ...DEFAULT_NOTIFICATION_PREFERENCES };
    }
    const state = db.getLocalState() as any;
    const saved = state.notification_preferences?.[`${institutionId}:${userId}`];
    return saved ? { ...DEFAULT_NOTIFICATION_PREFERENCES, ...saved } : { ...DEFAULT_NOTIFICATION_PREFERENCES };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
}

function isCategoryEnabledForPrefs(category: string, prefs: NotificationPreferences): boolean {
  const cat = String(category || 'GENERAL').toUpperCase();
  if (cat === 'FEES') return prefs.feeAlerts !== false;
  if (cat === 'ATTENDANCE' || cat === 'ATTENDANCE_DEFICIT') return prefs.attendanceAlerts !== false;
  if (cat === 'EXAMS' || cat === 'EXAM' || cat === 'RESULTS') return prefs.examAlerts !== false;
  if (cat === 'EVENT' || cat === 'EVENTS' || cat === 'CIRCULAR') return prefs.eventAnnouncements !== false;
  if (cat === 'MEETING_INVITE') return prefs.meetingInvites !== false;
  return true;
}

// Helper: send in-app notification with deduplication & user preference awareness
export async function createInAppNotification(params: {
  institutionId: string;
  recipientUserId: string;
  recipientRole: string;
  title: string;
  body: string;
  category: string;
  priority?: string;
  dataPayload?: any;
  actionUrl?: string;
  sendPush?: boolean;
  dedupeKey?: string;
  dedupeWindowMinutes?: number;
}): Promise<string> {
  const id = `notif-${crypto.randomUUID()}`;
  const now = new Date();
  const dedupeKey = String(params.dedupeKey || '').trim();
  const windowMinutes = Math.max(1, Number(params.dedupeWindowMinutes ?? 15));
  const mergedPayload = {
    ...(params.dataPayload && typeof params.dataPayload === 'object' ? params.dataPayload : {}),
    ...(dedupeKey ? { dedupeKey } : {})
  };

  const prefs = await getUserNotificationPreferences(params.institutionId, params.recipientUserId);
  const categoryAllowed = isCategoryEnabledForPrefs(params.category, prefs);

  if (db.engine === 'PostgreSQL') {
    if (dedupeKey) {
      try {
        const existing = await db.query(
          `SELECT id FROM in_app_notifications
            WHERE institution_id = $1
              AND recipient_user_id = $2
              AND data_payload->>'dedupeKey' = $3
              AND created_at >= NOW() - ($4::int * INTERVAL '1 minute')
            ORDER BY created_at DESC LIMIT 1`,
          [params.institutionId, params.recipientUserId, dedupeKey, windowMinutes]
        );
        if (existing.length > 0) {
          return String(existing[0].id);
        }
      } catch {
        // Proceed if JSONB lookup is unavailable
      }
    }

    await db.query(
      `INSERT INTO in_app_notifications (
        id, institution_id, recipient_user_id, recipient_role, title, body, category, priority, data_payload, action_url, is_read, push_status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, FALSE, 'PENDING', $11)`,
      [
        id,
        params.institutionId,
        params.recipientUserId,
        params.recipientRole,
        params.title,
        params.body,
        params.category,
        params.priority || 'NORMAL',
        JSON.stringify(mergedPayload),
        params.actionUrl || '',
        now
      ]
    );

    const shouldSendPush = params.sendPush !== false && prefs.pushEnabled !== false && categoryAllowed;
    // Persist in-app first; push delivery is optional and cannot block the inbox.
    if (shouldSendPush) {
      try {
        const pushResult = await sendPushNotificationToUser({
          institutionId: params.institutionId,
          recipientUserId: params.recipientUserId,
          notificationId: id,
          title: params.title,
          body: params.body,
          category: params.category,
          priority: params.priority,
          dataPayload: mergedPayload,
          actionUrl: params.actionUrl || ''
        });
        const deliveryChannel = pushResult.sentCount > 0 ? 'IN_APP,PUSH' : 'IN_APP';
        await db.query(
          'UPDATE in_app_notifications SET push_status = $1, delivery_channel = $2 WHERE id = $3 AND institution_id = $4',
          [pushResult.status, deliveryChannel, id, params.institutionId]
        );
      } catch (pushError: any) {
        console.warn('[Notifications] In-app notification saved; push delivery unavailable:', pushError?.message || pushError);
        try {
          await db.query(
            "UPDATE in_app_notifications SET push_status = 'FAILED', delivery_channel = 'IN_APP' WHERE id = $1 AND institution_id = $2",
            [id, params.institutionId]
          );
        } catch {}
      }
    } else {
      await db.query(
        "UPDATE in_app_notifications SET push_status = 'SKIPPED', delivery_channel = 'IN_APP' WHERE id = $1 AND institution_id = $2",
        [id, params.institutionId]
      );
    }
  } else {
    const state = db.getLocalState();
    if (!state.notifications) state.notifications = [];
    if (dedupeKey) {
      const cutoffMs = Date.now() - windowMinutes * 60 * 1000;
      const dup = state.notifications.find((n: any) =>
        String(n.institution_id || n.institutionId) === String(params.institutionId) &&
        String(n.recipient_user_id || n.recipientUserId) === String(params.recipientUserId) &&
        (n.data_payload?.dedupeKey === dedupeKey) &&
        new Date(n.created_at || 0).getTime() >= cutoffMs
      );
      if (dup) {
        return String(dup.id);
      }
    }
    state.notifications.push({
      id,
      institution_id: params.institutionId,
      recipient_user_id: params.recipientUserId,
      recipient_role: params.recipientRole,
      title: params.title,
      body: params.body,
      category: params.category,
      priority: params.priority || 'NORMAL',
      data_payload: mergedPayload,
      action_url: params.actionUrl || '',
      is_read: false,
      push_status: params.sendPush === false ? 'SKIPPED' : 'PENDING',
      created_at: now.toISOString()
    });
    db.saveLocalState();
  }
  return id;
}

// ==========================================
// 1. SERVICE REQUESTS, FEEDBACK & COMPLAINTS
// ==========================================

// Create request / complaint / feedback
router.post('/requests', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const {
    type = 'COMPLAINT',
    category = 'ACADEMIC',
    subject,
    description,
    priority = 'MEDIUM',
    studentId,
    assignedDepartment = 'Administration',
    attachmentDocId
  } = req.body;

  if (!subject || typeof subject !== 'string' || !subject.trim()) {
    res.status(400).json({ error: 'Subject is required', code: 'INVALID_SUBJECT' });
    return;
  }
  if (!description || typeof description !== 'string' || !description.trim()) {
    res.status(400).json({ error: 'Description is required', code: 'INVALID_DESCRIPTION' });
    return;
  }

  // Server-side validation of student relationship
  let finalStudentId: string | null = null;
  let finalStudentName: string | null = null;
  let finalClassGrade: string | null = null;
  let finalSection: string | null = null;

  if (user.role === 'Student') {
    const allowed = await getCallerLinkedStudentIds(user);
    finalStudentId = Array.from(allowed)[0] || user.id;
  } else if (user.role === 'Parent') {
    const allowed = await getCallerLinkedStudentIds(user);
    if (studentId) {
      if (!allowed.has(String(studentId))) {
        res.status(403).json({ error: 'Forbidden: You can only submit requests for your linked children', code: 'NOT_GUARDIAN_OF_STUDENT' });
        return;
      }
      finalStudentId = String(studentId);
    } else if (allowed.size > 0) {
      finalStudentId = Array.from(allowed)[0];
    }
  } else {
    // Staff/Admin submitting
    finalStudentId = studentId ? String(studentId) : null;
  }

  // Resolve student details if studentId present
  if (finalStudentId) {
    if (db.engine === 'PostgreSQL') {
      try {
        const sRows = await db.query(
          'SELECT first_name, last_name, class_grade, section FROM students WHERE id = $1 AND institution_id = $2',
          [finalStudentId, user.institutionId]
        );
        if (sRows.length > 0) {
          finalStudentName = `${sRows[0].first_name} ${sRows[0].last_name}`.trim();
          finalClassGrade = sRows[0].class_grade;
          finalSection = sRows[0].section;
        }
      } catch {}
    }
  }

  const id = `req-${crypto.randomUUID()}`;
  const year = new Date().getFullYear();
  const randNum = Math.floor(1000 + Math.random() * 9000);
  const requestNo = `REQ-${year}-${randNum}`;
  const now = new Date();

  if (db.engine === 'PostgreSQL') {
    await db.query(
      `INSERT INTO service_requests (
        id, institution_id, request_no, requester_user_id, requester_role, requester_name,
        student_id, student_name, class_grade, section, type, category, subject, description,
        priority, status, assigned_department, attachment_doc_id, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'Submitted', $16, $17, $18, $18)`,
      [
        id,
        user.institutionId,
        requestNo,
        user.id,
        user.role,
        user.fullName || user.username,
        finalStudentId,
        finalStudentName,
        finalClassGrade,
        finalSection,
        String(type).toUpperCase(),
        String(category).toUpperCase(),
        subject.trim(),
        description.trim(),
        String(priority).toUpperCase(),
        assignedDepartment,
        attachmentDocId || null,
        now
      ]
    );

    // Initial timeline record
    await db.query(
      `INSERT INTO request_replies (
        id, institution_id, request_id, author_user_id, author_name, author_role, is_internal_remark, message, status_transition, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, 'Submitted', $8)`,
      [
        `reply-${crypto.randomUUID()}`,
        user.institutionId,
        id,
        user.id,
        user.fullName || user.username,
        user.role,
        `Request created: ${subject.trim()}`,
        now
      ]
    );
  } else {
    const state = db.getLocalState();
    if (!state.service_requests) state.service_requests = [];
    state.service_requests.push({
      id,
      institution_id: user.institutionId,
      request_no: requestNo,
      requester_user_id: user.id,
      requester_role: user.role,
      requester_name: user.fullName || user.username,
      student_id: finalStudentId,
      student_name: finalStudentName,
      class_grade: finalClassGrade,
      section: finalSection,
      type: String(type).toUpperCase(),
      category: String(category).toUpperCase(),
      subject: subject.trim(),
      description: description.trim(),
      priority: String(priority).toUpperCase(),
      status: 'Submitted',
      assigned_department: assignedDepartment,
      attachment_doc_id: attachmentDocId || null,
      created_at: now.toISOString(),
      updated_at: now.toISOString()
    });
    db.saveLocalState();
  }

  res.status(201).json({
    success: true,
    message: 'Request submitted successfully',
    request: {
      id,
      requestNo,
      type: String(type).toUpperCase(),
      category: String(category).toUpperCase(),
      subject: subject.trim(),
      status: 'Submitted',
      createdAt: now.toISOString()
    }
  });
});

// List requests (Role-governed)
router.get('/requests', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { status, type, category, startDate, endDate, search, limit = '100', offset = '0' } = req.query;

  let query = 'SELECT * FROM service_requests WHERE institution_id = $1';
  const params: any[] = [user.institutionId];
  let pIdx = 2;

  // Role Scope Enforcements
  if (user.role === 'Parent' || user.role === 'Student') {
    // Requester can only view their own requests
    query += ` AND requester_user_id = $${pIdx}`;
    params.push(user.id);
    pIdx++;
  } else if (user.role === 'Teacher' || user.role === 'Class Teacher') {
    // Teachers cannot view confidential financial complaints!
    query += ` AND category != 'FINANCIAL'`;
    // If teacher has assigned class/grade, scope to their class or unassigned
    if (user.classGrade) {
      query += ` AND (class_grade = $${pIdx} OR class_grade IS NULL)`;
      params.push(user.classGrade);
      pIdx++;
    }
  } else if (user.role === 'Accountant' || user.role === 'Cashier') {
    // Accounts can view Financial, Document, Certificate, or general requests
    query += ` AND category IN ('FINANCIAL', 'DOCUMENT_REQUEST', 'CERTIFICATE_REQUEST', 'ADMINISTRATIVE')`;
  }

  // Filter conditions
  if (status && typeof status === 'string' && status !== 'ALL') {
    query += ` AND status = $${pIdx}`;
    params.push(status);
    pIdx++;
  }
  if (type && typeof type === 'string' && type !== 'ALL') {
    query += ` AND type = $${pIdx}`;
    params.push(type.toUpperCase());
    pIdx++;
  }
  if (category && typeof category === 'string' && category !== 'ALL') {
    query += ` AND category = $${pIdx}`;
    params.push(category.toUpperCase());
    pIdx++;
  }
  if (startDate && typeof startDate === 'string') {
    query += ` AND created_at >= $${pIdx}`;
    params.push(new Date(startDate));
    pIdx++;
  }
  if (endDate && typeof endDate === 'string') {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    query += ` AND created_at <= $${pIdx}`;
    params.push(end);
    pIdx++;
  }
  if (search && typeof search === 'string' && search.trim()) {
    query += ` AND (subject ILIKE $${pIdx} OR description ILIKE $${pIdx} OR request_no ILIKE $${pIdx} OR requester_name ILIKE $${pIdx})`;
    params.push(`%${search.trim()}%`);
    pIdx++;
  }

  query += ` ORDER BY created_at DESC LIMIT $${pIdx} OFFSET $${pIdx + 1}`;
  params.push(parseInt(String(limit), 10) || 100);
  params.push(parseInt(String(offset), 10) || 0);

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(query, params);
      res.json({ success: true, count: rows.length, requests: rows });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch requests', details: err.message });
    }
  } else {
    const state = db.getLocalState();
    let list = (state.service_requests || []).filter((r: any) => r.institution_id === user.institutionId);
    if (user.role === 'Parent' || user.role === 'Student') {
      list = list.filter((r: any) => r.requester_user_id === user.id);
    } else if (user.role === 'Teacher' || user.role === 'Class Teacher') {
      list = list.filter((r: any) => r.category !== 'FINANCIAL');
    }
    res.json({ success: true, count: list.length, requests: list });
  }
});

// Get single request with replies/timeline
router.get('/requests/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM service_requests WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'Request not found', code: 'REQUEST_NOT_FOUND' });
        return;
      }
      const request = rows[0];

      // Ownership & access checks
      if (user.role === 'Parent' || user.role === 'Student') {
        if (request.requester_user_id !== user.id) {
          res.status(403).json({ error: 'Forbidden: You cannot view another user requests', code: 'FORBIDDEN_REQUEST_ACCESS' });
          return;
        }
      } else if (user.role === 'Teacher' || user.role === 'Class Teacher') {
        if (request.category === 'FINANCIAL') {
          res.status(403).json({ error: 'Forbidden: Teachers cannot access confidential financial requests', code: 'FORBIDDEN_FINANCIAL_REQUEST' });
          return;
        }
      }

      // Fetch replies (hide internal remarks for Parent and Student)
      let replyQuery = 'SELECT * FROM request_replies WHERE request_id = $1 AND institution_id = $2';
      const rParams: any[] = [id, user.institutionId];
      if (user.role === 'Parent' || user.role === 'Student') {
        replyQuery += ' AND is_internal_remark = FALSE';
      }
      replyQuery += ' ORDER BY created_at ASC';
      const replies = await db.query(replyQuery, rParams);

      res.json({ success: true, request, timeline: replies });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch request details', details: err.message });
    }
  } else {
    const state = db.getLocalState();
    const reqItem = (state.service_requests || []).find((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (!reqItem) {
      res.status(404).json({ error: 'Request not found' });
      return;
    }
    res.json({ success: true, request: reqItem, timeline: [] });
  }
});

// Add reply or internal remark
router.post('/requests/:id/replies', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { message, isInternalRemark = false, attachmentDocId, nextStatus } = req.body;

  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'Message is required', code: 'INVALID_MESSAGE' });
    return;
  }

  // Parents and students cannot post internal remarks
  const finalInternalRemark = (user.role === 'Parent' || user.role === 'Student') ? false : Boolean(isInternalRemark);

  if (db.engine === 'PostgreSQL') {
    try {
      const reqRows = await db.query(
        'SELECT * FROM service_requests WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (reqRows.length === 0) {
        res.status(404).json({ error: 'Request not found', code: 'REQUEST_NOT_FOUND' });
        return;
      }
      const existingReq = reqRows[0];

      // Parents and students can only reply to their own requests
      if (user.role === 'Parent' || user.role === 'Student') {
        if (existingReq.requester_user_id !== user.id) {
          res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN_REQUEST_REPLY' });
          return;
        }
      }

      const now = new Date();
      const replyId = `reply-${crypto.randomUUID()}`;
      let transitionStr: string | null = null;

      // Update parent status if nextStatus provided and valid
      if (nextStatus && nextStatus !== existingReq.status) {
        transitionStr = `${existingReq.status} -> ${nextStatus}`;
        await db.query(
          'UPDATE service_requests SET status = $1::varchar, updated_at = $2 WHERE id = $3 AND institution_id = $4',
          [nextStatus, now, id, user.institutionId]
        );
      }

      await db.query(
        `INSERT INTO request_replies (
          id, institution_id, request_id, author_user_id, author_name, author_role,
          is_internal_remark, message, attachment_doc_id, status_transition, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          replyId,
          user.institutionId,
          id,
          user.id,
          user.fullName || user.username,
          user.role,
          finalInternalRemark,
          message.trim(),
          attachmentDocId || null,
          transitionStr,
          now
        ]
      );

      // Notify the requester if staff replied externally
      if (!finalInternalRemark && existingReq.requester_user_id !== user.id) {
        await createInAppNotification({
          institutionId: user.institutionId,
          recipientUserId: existingReq.requester_user_id,
          recipientRole: existingReq.requester_role,
          title: `Update on Request #${existingReq.request_no}`,
          body: `${user.fullName || user.username} replied: "${message.trim().slice(0, 80)}"`,
          category: 'REQUEST',
          actionUrl: `/requests/${id}`,
          dataPayload: { requestId: id, requestNo: existingReq.request_no }
        });
      }

      res.status(201).json({
        success: true,
        message: 'Reply recorded successfully',
        replyId,
        status: nextStatus || existingReq.status
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to record reply', details: err.message });
    }
  } else {
    res.json({ success: true, message: 'Reply saved in mock state' });
  }
});

// Update Request Status (Lifecycle State Machine)
router.put('/requests/:id/status', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { status, remarks, rejectionReason, assignedToUserId, assignedToName, assignedDepartment } = req.body;

  const VALID_STATUSES = [
    'Submitted',
    'Acknowledged',
    'Assigned',
    'In Progress',
    'Waiting for Parent/Student',
    'Resolved',
    'Rejected',
    'Closed'
  ];

  if (!status || !VALID_STATUSES.includes(status)) {
    res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`, code: 'INVALID_STATUS' });
    return;
  }

  // Parents and students cannot arbitrarily resolve or acknowledge requests
  if (user.role === 'Parent' || user.role === 'Student') {
    if (status !== 'Closed') {
      res.status(403).json({ error: 'Requesters can only close their own requests', code: 'FORBIDDEN_STATUS_CHANGE' });
      return;
    }
  }

  if (status === 'Rejected' && (!rejectionReason || !rejectionReason.trim())) {
    res.status(400).json({ error: 'Rejection reason is required when rejecting a request', code: 'REJECTION_REASON_REQUIRED' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM service_requests WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'Request not found', code: 'REQUEST_NOT_FOUND' });
        return;
      }
      const existing = rows[0];
      const now = new Date();

      await db.query(
        `UPDATE service_requests SET
          status = $1::varchar,
          resolution_remarks = COALESCE($2, resolution_remarks),
          rejection_reason = COALESCE($3, rejection_reason),
          resolved_by = CASE WHEN $10::text = 'Resolved' THEN $4 ELSE resolved_by END,
          resolved_at = CASE WHEN $10::text = 'Resolved' THEN $5 ELSE resolved_at END,
          assigned_to_user_id = COALESCE($6, assigned_to_user_id),
          assigned_to_name = COALESCE($7, assigned_to_name),
          assigned_department = COALESCE($8, assigned_department),
          updated_at = $5
         WHERE id = $9 AND institution_id = $11`,
        [
          status,
          remarks || null,
          rejectionReason || null,
          user.fullName || user.username,
          now,
          assignedToUserId || null,
          assignedToName || null,
          assignedDepartment || null,
          id,
          status,
          user.institutionId
        ]
      );

      // Record in timeline
      await db.query(
        `INSERT INTO request_replies (
          id, institution_id, request_id, author_user_id, author_name, author_role,
          is_internal_remark, message, status_transition, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8, $9)`,
        [
          `reply-${crypto.randomUUID()}`,
          user.institutionId,
          id,
          user.id,
          user.fullName || user.username,
          user.role,
          remarks || rejectionReason || `Status updated to ${status}`,
          `${existing.status} -> ${status}`,
          now
        ]
      );

      // Send notification to requester
      await createInAppNotification({
        institutionId: user.institutionId,
        recipientUserId: existing.requester_user_id,
        recipientRole: existing.requester_role,
        title: `Request #${existing.request_no} Status: ${status}`,
        body: rejectionReason
          ? `Your request was rejected: ${rejectionReason}`
          : remarks
          ? `Status changed to ${status}: ${remarks}`
          : `Your request #${existing.request_no} is now ${status}.`,
        category: 'REQUEST',
        actionUrl: `/requests/${id}`,
        dataPayload: { requestId: id, status, requestNo: existing.request_no }
      });

      res.json({
        success: true,
        message: `Request status updated to ${status}`,
        status,
        updatedAt: now.toISOString()
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to update request status', details: err.message });
    }
  } else {
    res.json({ success: true, message: `Status updated to ${status}` });
  }
});

// ==========================================
// 2. MANAGEMENT-TO-PARENT/STUDENT DOCUMENT REQUESTS
// ==========================================

// Staff creates document request for parent/student
router.post('/document-requests', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher', 'Class Teacher', 'Administrative Officer', 'Receptionist', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const {
    targetStudentId,
    targetUserId,
    targetRole = 'Parent',
    department = 'Admissions',
    documentCategory = 'Identity',
    title,
    instructions,
    deadline,
    allowedFileTypes = ['application/pdf', 'image/png', 'image/jpeg'],
    maxFileSizeBytes = 10485760
  } = req.body;

  if (!targetStudentId) {
    res.status(400).json({ error: 'Target student ID is required', code: 'TARGET_STUDENT_REQUIRED' });
    return;
  }
  if (!title || !title.trim()) {
    res.status(400).json({ error: 'Document title is required', code: 'TITLE_REQUIRED' });
    return;
  }
  if (!instructions || !instructions.trim()) {
    res.status(400).json({ error: 'Instructions are required', code: 'INSTRUCTIONS_REQUIRED' });
    return;
  }

  let studentName = '';
  let finalTargetUserId = targetUserId;

  if (db.engine === 'PostgreSQL') {
    try {
      const sRows = await db.query(
        'SELECT first_name, last_name FROM students WHERE id = $1 AND institution_id = $2',
        [targetStudentId, user.institutionId]
      );
      if (sRows.length === 0) {
        res.status(404).json({ error: 'Target student not found in this institution', code: 'STUDENT_NOT_FOUND' });
        return;
      }
      studentName = `${sRows[0].first_name} ${sRows[0].last_name}`.trim();

      // If targetUserId not provided, resolve parent or student user from users table
      if (!finalTargetUserId) {
        if (targetRole === 'Parent') {
          const pRows = await db.query(
            "SELECT id FROM users WHERE institution_id = $1 AND role = 'Parent' AND (linked_entity_id = $2 OR linked_student_ids ? $2) LIMIT 1",
            [user.institutionId, targetStudentId]
          );
          if (pRows.length > 0) finalTargetUserId = pRows[0].id;
        } else {
          const uRows = await db.query(
            "SELECT id FROM users WHERE institution_id = $1 AND (student_id = $2 OR linked_entity_id = $2) LIMIT 1",
            [user.institutionId, targetStudentId]
          );
          if (uRows.length > 0) finalTargetUserId = uRows[0].id;
        }
      }

      if (!finalTargetUserId) {
        finalTargetUserId = `target-usr-${targetStudentId}`;
      }

      const id = `docreq-${crypto.randomUUID()}`;
      const year = new Date().getFullYear();
      const randNum = Math.floor(1000 + Math.random() * 9000);
      const requestNo = `DOCREQ-${year}-${randNum}`;
      const now = new Date();

      await db.query(
        `INSERT INTO document_requests (
          id, institution_id, request_no, target_user_id, target_student_id, target_student_name,
          target_role, requested_by_user_id, requested_by_name, requested_by_role, department,
          document_category, title, instructions, deadline, allowed_file_types, max_file_size_bytes,
          status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'PENDING', $18, $18)`,
        [
          id,
          user.institutionId,
          requestNo,
          finalTargetUserId,
          targetStudentId,
          studentName,
          targetRole,
          user.id,
          user.fullName || user.username,
          user.role,
          department,
          documentCategory,
          title.trim(),
          instructions.trim(),
          deadline ? new Date(deadline) : null,
          JSON.stringify(allowedFileTypes),
          maxFileSizeBytes,
          now
        ]
      );

      // Notify parent/student
      await createInAppNotification({
        institutionId: user.institutionId,
        recipientUserId: finalTargetUserId,
        recipientRole: targetRole,
        title: `Document Requested: ${title.trim()}`,
        body: `Please upload requested document "${title.trim()}" for ${studentName}. Deadline: ${deadline || 'Immediate'}.`,
        category: 'REQUEST',
        actionUrl: `/document-requests/${id}`,
        dataPayload: { docRequestId: id, requestNo, studentId: targetStudentId }
      });

      res.status(201).json({
        success: true,
        message: 'Document request created successfully',
        docRequest: {
          id,
          requestNo,
          targetStudentId,
          studentName,
          title: title.trim(),
          status: 'PENDING',
          deadline
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to create document request', details: err.message });
    }
  } else {
    res.json({ success: true, message: 'Document request created' });
  }
});

// List document requests
router.get('/document-requests', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { status, studentId } = req.query;

  let query = 'SELECT * FROM document_requests WHERE institution_id = $1';
  const params: any[] = [user.institutionId];
  let pIdx = 2;

  if (user.role === 'Parent' || user.role === 'Student') {
    const allowed = await getCallerLinkedStudentIds(user);
    const arr = Array.from(allowed);
    if (arr.length > 0) {
      query += ` AND (target_student_id = ANY($${pIdx}::varchar[]) OR target_user_id = $${pIdx + 1})`;
      params.push(arr);
      params.push(user.id);
      pIdx += 2;
    } else {
      query += ` AND target_user_id = $${pIdx}`;
      params.push(user.id);
      pIdx++;
    }
  } else if (studentId && typeof studentId === 'string') {
    query += ` AND target_student_id = $${pIdx}`;
    params.push(studentId);
    pIdx++;
  }

  if (status && typeof status === 'string' && status !== 'ALL') {
    query += ` AND status = $${pIdx}`;
    params.push(status);
    pIdx++;
  }

  query += ' ORDER BY created_at DESC';

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(query, params);
      res.json({ success: true, count: rows.length, documentRequests: rows });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch document requests', details: err.message });
    }
  } else {
    res.json({ success: true, count: 0, documentRequests: [] });
  }
});

// Parent/Student uploads response document to request
router.post('/document-requests/:id/upload', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { documentId } = req.body;

  if (!documentId) {
    res.status(400).json({ error: 'Document ID from vault upload is required', code: 'DOCUMENT_ID_REQUIRED' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const dRows = await db.query(
        'SELECT * FROM document_requests WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (dRows.length === 0) {
        res.status(404).json({ error: 'Document request not found', code: 'REQUEST_NOT_FOUND' });
        return;
      }
      const docReq = dRows[0];

      // Verify ownership if Parent or Student
      if (user.role === 'Parent' || user.role === 'Student') {
        const allowed = await getCallerLinkedStudentIds(user);
        if (!allowed.has(String(docReq.target_student_id)) && docReq.target_user_id !== user.id) {
          res.status(403).json({ error: 'Forbidden: You cannot upload document for this request', code: 'FORBIDDEN_UPLOAD' });
          return;
        }
      }

      // Verify uploaded document exists in vault
      const vRows = await db.query(
        'SELECT id, mime_type, size_bytes FROM documents WHERE id = $1 AND institution_id = $2',
        [documentId, user.institutionId]
      );
      if (vRows.length === 0) {
        res.status(404).json({ error: 'Uploaded vault document not found', code: 'VAULT_DOCUMENT_NOT_FOUND' });
        return;
      }
      const vDoc = vRows[0];

      // Check file size against request limit
      if (vDoc.size_bytes > docReq.max_file_size_bytes) {
        res.status(400).json({
          error: `File size exceeds maximum allowed of ${Math.round(docReq.max_file_size_bytes / 1024 / 1024)}MB`,
          code: 'FILE_TOO_LARGE'
        });
        return;
      }

      const now = new Date();
      await db.query(
        `UPDATE document_requests SET
          submitted_doc_id = $1,
          submitted_at = $2,
          status = 'SUBMITTED',
          updated_at = $2
         WHERE id = $3`,
        [documentId, now, id]
      );

      // Notify the requesting staff member
      await createInAppNotification({
        institutionId: user.institutionId,
        recipientUserId: docReq.requested_by_user_id,
        recipientRole: docReq.requested_by_role,
        title: `Document Submitted: ${docReq.title}`,
        body: `${user.fullName || user.username} uploaded document for ${docReq.target_student_name} (#${docReq.request_no}).`,
        category: 'REQUEST',
        actionUrl: `/document-requests/${id}`,
        dataPayload: { docRequestId: id, documentId, status: 'SUBMITTED' }
      });

      res.json({
        success: true,
        message: 'Document submitted successfully for review',
        status: 'SUBMITTED',
        submittedAt: now.toISOString()
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to record document submission', details: err.message });
    }
  } else {
    res.json({ success: true, message: 'Document submitted' });
  }
});

// Staff reviews (accepts or rejects) document submission
router.put('/document-requests/:id/review', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher', 'Class Teacher', 'Administrative Officer', 'Receptionist', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { status, feedback } = req.body;

  if (status !== 'ACCEPTED' && status !== 'REJECTED_RESUBMIT_REQUIRED') {
    res.status(400).json({ error: 'Status must be ACCEPTED or REJECTED_RESUBMIT_REQUIRED', code: 'INVALID_REVIEW_STATUS' });
    return;
  }
  if (status === 'REJECTED_RESUBMIT_REQUIRED' && (!feedback || !feedback.trim())) {
    res.status(400).json({ error: 'Feedback reason is required when rejecting a document', code: 'FEEDBACK_REQUIRED' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const dRows = await db.query(
        'SELECT * FROM document_requests WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (dRows.length === 0) {
        res.status(404).json({ error: 'Document request not found', code: 'REQUEST_NOT_FOUND' });
        return;
      }
      const docReq = dRows[0];
      const now = new Date();

      await db.query(
        `UPDATE document_requests SET
          status = $1,
          reviewed_by_user_id = $2,
          reviewed_by_name = $3,
          reviewed_at = $4,
          review_feedback = $5,
          updated_at = $4
         WHERE id = $6`,
        [status, user.id, user.fullName || user.username, now, feedback || null, id]
      );

      // Notify parent/student
      await createInAppNotification({
        institutionId: user.institutionId,
        recipientUserId: docReq.target_user_id,
        recipientRole: docReq.target_role,
        title: status === 'ACCEPTED'
          ? `Document Accepted: ${docReq.title}`
          : `Document Correction Required: ${docReq.title}`,
        body: status === 'ACCEPTED'
          ? `Your document "${docReq.title}" for ${docReq.target_student_name} was reviewed and approved.`
          : `Document needs correction: ${feedback}`,
        category: 'REQUEST',
        actionUrl: `/document-requests/${id}`,
        dataPayload: { docRequestId: id, status, feedback }
      });

      res.json({
        success: true,
        message: `Document submission marked ${status}`,
        status,
        reviewedAt: now.toISOString()
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to review document submission', details: err.message });
    }
  } else {
    res.json({ success: true, message: `Document marked ${status}` });
  }
});

// ==========================================
// 3. TARGETED PUSH NOTIFICATIONS
// ==========================================

// Register FCM Device Token
router.post('/notifications/device-token', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { token, platform = 'android', appId = 'in.teqverse.erp' } = req.body;

  if (!token || typeof token !== 'string' || !token.trim()) {
    res.status(400).json({ error: 'Valid device token is required', code: 'TOKEN_REQUIRED' });
    return;
  }

  const id = `dev-${crypto.randomUUID()}`;
  const now = new Date();

  if (db.engine === 'PostgreSQL') {
    try {
      // A physical device token may only belong to the account currently signed in.
      // Deactivate previous owners before the upsert to prevent cross-account push leakage.
      await db.query(
        'UPDATE device_tokens SET is_active = FALSE WHERE device_token = $1 AND (user_id <> $2 OR institution_id <> $3)',
        [token.trim(), user.id, user.institutionId]
      );
      await db.query(
        `INSERT INTO device_tokens (
          id, institution_id, user_id, device_token, platform, app_id, is_active, last_seen_at, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $7)
        ON CONFLICT (user_id, device_token) DO UPDATE SET
          institution_id = EXCLUDED.institution_id,
          platform = EXCLUDED.platform,
          app_id = EXCLUDED.app_id,
          last_seen_at = EXCLUDED.last_seen_at,
          is_active = TRUE`,
        [id, user.institutionId, user.id, token.trim(), platform, appId, now]
      );
      res.json({ success: true, message: 'Device token registered for the current signed-in account', institutionId: user.institutionId });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to register device token', details: err.message });
    }
  } else {
    const state = db.getLocalState();
    if (!Array.isArray(state.device_tokens)) state.device_tokens = [];
    state.device_tokens.forEach((entry: any) => {
      if (String(entry.device_token || entry.token) === token.trim()) {
        entry.is_active = String(entry.user_id || entry.userId) === String(user.id) &&
          String(entry.institution_id || entry.institutionId) === String(user.institutionId);
      }
    });
    const existing = state.device_tokens.find((entry: any) =>
      String(entry.user_id || entry.userId) === String(user.id) &&
      String(entry.device_token || entry.token) === token.trim()
    );
    if (existing) {
      Object.assign(existing, { institution_id: user.institutionId, platform, app_id: appId, is_active: true, last_seen_at: now.toISOString() });
    } else {
      state.device_tokens.push({
        id, institution_id: user.institutionId, user_id: user.id, device_token: token.trim(),
        platform, app_id: appId, is_active: true, last_seen_at: now.toISOString()
      });
    }
    db.saveLocalState();
    res.json({ success: true, message: 'Device token registered for the current signed-in account', institutionId: user.institutionId });
  }
});

// Deactivate only the current user's device token on logout.
router.post('/notifications/device-token/deactivate', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const token = String(req.body?.token || '').trim();
  if (!token || token.length > 512) {
    res.status(400).json({ error: 'Valid device token is required', code: 'TOKEN_REQUIRED' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        'UPDATE device_tokens SET is_active = FALSE, last_seen_at = NOW() WHERE institution_id = $1 AND user_id = $2 AND device_token = $3',
        [user.institutionId, user.id, token]
      );
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to deactivate device token', details: err.message });
      return;
    }
  } else {
    const state = db.getLocalState();
    (state.device_tokens || []).forEach((entry: any) => {
      if (
        String(entry.institution_id || entry.institutionId) === String(user.institutionId) &&
        String(entry.user_id || entry.userId) === String(user.id) &&
        String(entry.device_token || entry.token) === token
      ) entry.is_active = false;
    });
    db.saveLocalState();
  }
  res.json({ success: true, message: 'Push notifications paused for this account on this device.' });
});

// Send targeted notifications (Role-governed)
router.post('/notifications/send-targeted', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const {
    title,
    body,
    category = 'ANNOUNCEMENT',
    priority = 'NORMAL',
    targetScope,
    classGrade,
    section,
    recipientUserIds,
    actionUrl,
    dataPayload
  } = req.body;

  if (!title || !title.trim()) {
    res.status(400).json({ error: 'Notification title is required', code: 'TITLE_REQUIRED' });
    return;
  }
  if (!body || !body.trim()) {
    res.status(400).json({ error: 'Notification message body is required', code: 'BODY_REQUIRED' });
    return;
  }

  // Role permissions on notification dispatch
  if (user.role === 'Student' || user.role === 'Parent') {
    res.status(403).json({ error: 'Forbidden: Students and parents cannot broadcast notifications', code: 'FORBIDDEN_BROADCAST' });
    return;
  }
  if (user.role === 'Accountant' || user.role === 'Cashier') {
    if (category !== 'FEES' && category !== 'FINANCIAL') {
      res.status(403).json({ error: 'Forbidden: Accounts staff can only send fee notifications', code: 'FORBIDDEN_CATEGORY_FOR_ACCOUNTS' });
      return;
    }
  }

  // Resolve target user accounts
  let targetUsers: Array<{ id: string; role: string }> = [];

  if (db.engine === 'PostgreSQL') {
    try {
      if (targetScope === 'ALL_STUDENTS') {
        const rows = await db.query("SELECT id, role FROM users WHERE institution_id = $1 AND role = 'Student' AND is_active = TRUE", [user.institutionId]);
        targetUsers = rows;
      } else if (targetScope === 'ALL_PARENTS') {
        const rows = await db.query("SELECT id, role FROM users WHERE institution_id = $1 AND role = 'Parent' AND is_active = TRUE", [user.institutionId]);
        targetUsers = rows;
      } else if (targetScope === 'ALL_TEACHERS') {
        const rows = await db.query("SELECT id, role FROM users WHERE institution_id = $1 AND role IN ('Teacher', 'Class Teacher') AND is_active = TRUE", [user.institutionId]);
        targetUsers = rows;
      } else if (targetScope === 'ALL_STAFF') {
        const rows = await db.query("SELECT id, role FROM users WHERE institution_id = $1 AND role NOT IN ('Student', 'Parent') AND is_active = TRUE", [user.institutionId]);
        targetUsers = rows;
      } else if (targetScope === 'CLASS_SECTION') {
        if (!classGrade) {
          res.status(400).json({ error: 'Class grade is required for class-scoped notifications', code: 'CLASS_GRADE_REQUIRED' });
          return;
        }
        // If teacher, enforce teacher teaches this grade/class
        if ((user.role === 'Teacher' || user.role === 'Class Teacher') && user.classGrade && user.classGrade !== classGrade) {
          res.status(403).json({ error: 'Forbidden: You can only broadcast to your assigned class', code: 'FORBIDDEN_CLASS_MISMATCH' });
          return;
        }

        // Find students in this class/section
        let sQuery = 'SELECT id FROM students WHERE institution_id = $1 AND class_grade = $2';
        const sParams: any[] = [user.institutionId, classGrade];
        if (section && section !== 'ALL') {
          sQuery += ' AND section = $3';
          sParams.push(section);
        }
        const sRows = await db.query(sQuery, sParams);
        const studentIds = sRows.map((r: any) => r.id);

        if (studentIds.length > 0) {
          // Resolve both students and parents of these students
          const uRows = await db.query(
            `SELECT id, role FROM users 
             WHERE institution_id = $1 AND is_active = TRUE 
               AND (
                 (role = 'Student' AND (student_id = ANY($2::varchar[]) OR linked_entity_id = ANY($2::varchar[])))
                 OR (role = 'Parent' AND (linked_entity_id = ANY($2::varchar[]) OR linked_student_ids ?| $2::text[]))
               )`,
            [user.institutionId, studentIds]
          );
          targetUsers = uRows;
        }
      } else if (Array.isArray(recipientUserIds) && recipientUserIds.length > 0) {
        // Direct recipient user IDs (enforce tenant isolation)
        const uRows = await db.query(
          'SELECT id, role FROM users WHERE institution_id = $1 AND id = ANY($2::varchar[]) AND is_active = TRUE',
          [user.institutionId, recipientUserIds]
        );
        targetUsers = uRows;
      }

      // If no users matched, return 0 sent
      if (targetUsers.length === 0) {
        res.json({ success: true, message: 'No active recipients found for specified target criteria', dispatchedCount: 0 });
        return;
      }

      // Persist durable in-app notifications
      const now = new Date();
      for (const rec of targetUsers) {
        const notifId = `notif-${crypto.randomUUID()}`;
        await db.query(
          `INSERT INTO in_app_notifications (
            id, institution_id, recipient_user_id, recipient_role, title, body, category,
            priority, data_payload, action_url, is_read, push_status, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, FALSE, 'PENDING', $11)`,
          [
            notifId,
            user.institutionId,
            rec.id,
            rec.role,
            title.trim(),
            body.trim(),
            category.toUpperCase(),
            priority.toUpperCase(),
            JSON.stringify(dataPayload || {}),
            actionUrl || '',
            now
          ]
        );
      }

      res.status(200).json({
        success: true,
        message: `Notification dispatched to ${targetUsers.length} recipients`,
        dispatchedCount: targetUsers.length,
        institutionId: user.institutionId
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to send targeted notifications', details: err.message });
    }
  } else {
    res.json({ success: true, dispatchedCount: 1, message: 'Dispatched in mock mode' });
  }
});

// Bulk fee reminders: resolve recipients from the authenticated school's student links.
router.post('/notifications/bulk-send', authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Accountant', 'Cashier'),
  requirePermission('fees', 'create'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const user = req.user!;
    const notifications = Array.isArray(req.body?.notifications) ? req.body.notifications : [];
    if (notifications.length === 0 || notifications.length > 500) {
      res.status(400).json({ error: 'Provide between 1 and 500 fee reminders.', code: 'INVALID_BULK_REMINDERS' });
      return;
    }

    let dispatchedCount = 0;
    let skippedCount = 0;
    let processedStudentCount = 0;
    try {
      for (const item of notifications) {
        const studentId = String(item?.studentId || '').trim();
        const title = String(item?.title || 'Fee Payment Reminder').trim();
        const body = String(item?.message || '').trim();
        if (!studentId || !body) {
          skippedCount += 1;
          continue;
        }

        let student: any = null;
        let recipients: Array<{ id: string; role: string }> = [];
        if (db.engine === 'PostgreSQL') {
          const rows = await db.query(
            'SELECT id, first_name, last_name, class_grade, section, fee_balance FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
            [studentId, user.institutionId]
          );
          student = rows[0];
          if (!student) {
            skippedCount += 1;
            continue;
          }
          recipients = await db.query(
            `SELECT id, role FROM users
             WHERE institution_id = $1 AND is_active = TRUE
               AND (
                 (role = 'Student' AND (student_id = $2 OR linked_entity_id = $2))
                 OR (role = 'Parent' AND (linked_entity_id = $2 OR linked_student_ids ? $2))
               )`,
            [user.institutionId, studentId]
          );
        } else {
          const state = db.getLocalState();
          student = (state.students || []).find((row: any) =>
            String(row.id) === studentId &&
            String(row.institution_id || row.institutionId) === String(user.institutionId) &&
            row.is_deleted !== true && row.isDeleted !== true
          );
          if (!student) {
            skippedCount += 1;
            continue;
          }
          recipients = (state.users || []).filter((row: any) => {
            const linked = String(row.student_id || row.studentId || row.linked_entity_id || row.linkedEntityId || '');
            const linkedMany = row.linked_student_ids || row.linkedStudentIds || [];
            return String(row.institution_id || row.institutionId) === String(user.institutionId) &&
              row.is_active !== false && row.isActive !== false &&
              ((row.role === 'Student' && linked === studentId) ||
               (row.role === 'Parent' && (linked === studentId || linkedMany.includes(studentId))));
          }).map((row: any) => ({ id: row.id, role: row.role }));
        }

        if (recipients.length === 0) {
          skippedCount += 1;
          continue;
        }
        processedStudentCount += 1;

        const reminderDate = new Date().toISOString().slice(0, 10);
        const reminderKey = `fee-reminder:${studentId}:${reminderDate}`;
        for (const recipient of recipients) {
          let alreadySent = false;
          if (db.engine === 'PostgreSQL') {
            const prior = await db.query(
              `SELECT id FROM in_app_notifications
               WHERE institution_id = $1 AND recipient_user_id = $2
                 AND category = 'FEES'
                 AND data_payload->>'reminderKey' = $3
               LIMIT 1`,
              [user.institutionId, recipient.id, reminderKey]
            );
            alreadySent = prior.length > 0;
          } else {
            const state = db.getLocalState();
            alreadySent = (state.notifications || []).some((row: any) =>
              String(row.institution_id || row.institutionId) === String(user.institutionId) &&
              String(row.recipient_user_id || row.recipientUserId) === String(recipient.id) &&
              row.category === 'FEES' &&
              (row.data_payload || row.dataPayload || {}).reminderKey === reminderKey
            );
          }
          if (alreadySent) {
            skippedCount += 1;
            continue;
          }

          await createInAppNotification({
            institutionId: user.institutionId,
            recipientUserId: recipient.id,
            recipientRole: recipient.role,
            title,
            body,
            category: 'FEES',
            priority: 'HIGH',
            actionUrl: '/fees',
            sendPush: item.channels?.push !== false,
            dataPayload: {
              ...(item.data || {}),
              studentId,
              studentName: [student.first_name || student.firstName, student.last_name || student.lastName].filter(Boolean).join(' '),
              reminderKey,
              reminderDate,
              feeBalance: Number(student.fee_balance ?? student.feeBalance ?? 0)
            }
          });
          dispatchedCount += 1;
        }
      }

      res.json({ success: true, dispatchedCount, skippedCount, processedStudentCount, message: 'Fee reminder notifications processed.' });
    } catch (error: any) {
      console.error('[Notifications] Fee reminder dispatch failed:', error?.message || error);
      res.status(503).json({ error: 'Fee reminder notifications could not be completed.', code: 'FEE_REMINDER_DISPATCH_FAILED' });
    }
  }
);

// List in-app notifications for authenticated user
router.get('/notifications', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { unreadOnly, limit = '50' } = req.query;
  const safeLimit = Math.max(1, Math.min(100, Number.parseInt(String(limit), 10) || 50));

  let query = 'SELECT * FROM in_app_notifications WHERE institution_id = $1 AND recipient_user_id = $2';
  const params: any[] = [user.institutionId, user.id];

  if (unreadOnly === 'true') {
    query += ' AND is_read = FALSE';
  }
  params.push(safeLimit);
  query += ` ORDER BY created_at DESC LIMIT $3`;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(query, params);
      const unreadCountRes = await db.query(
        'SELECT count(*)::int as count FROM in_app_notifications WHERE institution_id = $1 AND recipient_user_id = $2 AND is_read = FALSE',
        [user.institutionId, user.id]
      );
      const unreadCount = unreadCountRes[0]?.count || 0;
      res.json({ success: true, count: rows.length, unreadCount, notifications: rows });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch notifications', details: err.message });
    }
  } else {
    const state = db.getLocalState();
    const allList = (state.notifications || []).filter((n: any) =>
      String(n.institution_id || n.institutionId) === String(user.institutionId) &&
      String(n.recipient_user_id || n.recipientUserId) === String(user.id)
    );
    const list = allList.slice(0, safeLimit);
    res.json({
      success: true,
      count: list.length,
      unreadCount: allList.filter((n: any) => !n.is_read && !n.isRead).length,
      notifications: list
    });
  }
});

// Get/update current user's notification preferences (role/tenant-isolated)
router.get('/notifications/preferences', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const preferences = await getUserNotificationPreferences(user.institutionId, user.id);
  res.json({ success: true, preferences });
});

router.put('/notifications/preferences', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const incoming = req.body && typeof req.body === 'object' ? (req.body.preferences || req.body) : {};
  const nextPrefs: NotificationPreferences = {
    inAppEnabled: incoming.inAppEnabled !== false,
    pushEnabled: incoming.pushEnabled !== false,
    attendanceAlerts: incoming.attendanceAlerts !== false,
    feeAlerts: incoming.feeAlerts !== false,
    examAlerts: incoming.examAlerts !== false,
    eventAnnouncements: incoming.eventAnnouncements !== false,
    meetingInvites: incoming.meetingInvites !== false
  };

  try {
    if (db.engine === 'PostgreSQL') {
      await ensureNotificationPreferencesSchema();
      await db.query(
        `INSERT INTO user_notification_preferences (institution_id, user_id, preferences, updated_at)
         VALUES ($1, $2, $3::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT (institution_id, user_id)
         DO UPDATE SET preferences = EXCLUDED.preferences, updated_at = CURRENT_TIMESTAMP`,
        [user.institutionId, user.id, JSON.stringify(nextPrefs)]
      );
    } else {
      const state = db.getLocalState() as any;
      if (!state.notification_preferences) state.notification_preferences = {};
      state.notification_preferences[`${user.institutionId}:${user.id}`] = nextPrefs;
      db.saveLocalState();
    }
    res.json({ success: true, preferences: nextPrefs });
  } catch (error: any) {
    res.status(500).json({ error: 'Unable to save notification preferences', details: error?.message });
  }
});

// Mark notification as read (PUT and PATCH aliases)
const markSingleNotificationRead = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const now = new Date();

  if (db.engine === 'PostgreSQL') {
    await db.query(
      'UPDATE in_app_notifications SET is_read = TRUE, read_at = $1 WHERE id = $2 AND institution_id = $3 AND recipient_user_id = $4',
      [now, id, user.institutionId, user.id]
    );
  } else {
    const state = db.getLocalState();
    (state.notifications || []).forEach((notification: any) => {
      if (
        String(notification.id) === String(id) &&
        String(notification.institution_id || notification.institutionId) === String(user.institutionId) &&
        String(notification.recipient_user_id || notification.recipientUserId) === String(user.id)
      ) {
        notification.is_read = true;
        notification.read_at = now.toISOString();
      }
    });
    db.saveLocalState();
  }
  res.json({ success: true, message: 'Notification marked read' });
};

router.put('/notifications/:id/read', authenticateToken, markSingleNotificationRead);
router.patch('/notifications/:id/read', authenticateToken, markSingleNotificationRead);

// Mark all as read (PUT /mark-all-read and POST /read-all aliases)
const markAllNotificationsRead = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const now = new Date();

  if (db.engine === 'PostgreSQL') {
    await db.query(
      'UPDATE in_app_notifications SET is_read = TRUE, read_at = $1 WHERE institution_id = $2 AND recipient_user_id = $3 AND is_read = FALSE',
      [now, user.institutionId, user.id]
    );
  } else {
    const state = db.getLocalState();
    (state.notifications || []).forEach((notification: any) => {
      if (
        String(notification.institution_id || notification.institutionId) === String(user.institutionId) &&
        String(notification.recipient_user_id || notification.recipientUserId) === String(user.id) &&
        !notification.is_read
      ) {
        notification.is_read = true;
        notification.read_at = now.toISOString();
      }
    });
    db.saveLocalState();
  }
  res.json({ success: true, message: 'All notifications marked read' });
};

router.put('/notifications/mark-all-read', authenticateToken, markAllNotificationsRead);
router.post('/notifications/read-all', authenticateToken, markAllNotificationsRead);

// ==========================================
// 4. STAFF PAYROLL & SALARY SLIPS
// ==========================================

// Confirm salary payment and generate payslip
router.post('/payroll/confirm', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const {
    staffId,
    payrollMonth, // e.g. '2026-10'
    paidDays = 30,
    leaveDeductionDays = 0,
    basicSalary,
    allowances = 0,
    deductions = 0,
    paymentMode = 'Bank Transfer',
    transactionRef
  } = req.body;

  if (!staffId) {
    res.status(400).json({ error: 'Staff ID is required', code: 'STAFF_ID_REQUIRED' });
    return;
  }
  if (!payrollMonth || !/^\d{4}-\d{2}$/.test(payrollMonth)) {
    res.status(400).json({ error: 'Valid payroll month (YYYY-MM) is required', code: 'INVALID_PAYROLL_MONTH' });
    return;
  }
  if (basicSalary === undefined || isNaN(Number(basicSalary))) {
    res.status(400).json({ error: 'Basic salary is required and must be numeric', code: 'INVALID_BASIC_SALARY' });
    return;
  }

  const basic = Number(basicSalary);
  const allow = Number(allowances) || 0;
  const ded = Number(deductions) || 0;
  const gross = basic + allow;
  const net = gross - ded;
  const now = new Date();

  if (db.engine === 'PostgreSQL') {
    try {
      // 1. Verify staff belongs to institution
      const sRows = await db.query(
        'SELECT id, emp_id, name, department, designation, phone, email FROM staff WHERE id = $1 AND institution_id = $2',
        [staffId, user.institutionId]
      );
      if (sRows.length === 0) {
        res.status(404).json({ error: 'Staff member not found in this institution', code: 'STAFF_NOT_FOUND' });
        return;
      }
      const staffMember = sRows[0];

      // 2. Check for duplicate confirmed record for this month
      const existingRows = await db.query(
        'SELECT * FROM payroll_records WHERE staff_id = $1 AND payroll_month = $2 AND institution_id = $3',
        [staffId, payrollMonth, user.institutionId]
      );
      if (existingRows.length > 0) {
        res.json({
          success: true,
          message: `Payroll already confirmed for ${payrollMonth}`,
          idempotentReplay: true,
          payrollRecord: existingRows[0]
        });
        return;
      }

      // 3. Generate authoritative slip number & record ID
      const recordId = `pay-${crypto.randomUUID()}`;
      const slipNo = `PAY-${payrollMonth}-${staffMember.emp_id}`;

      // 4. Save metadata in documents vault for official payslip
      const docVaultId = `doc-payslip-${crypto.randomUUID()}`;
      await db.query(
        `INSERT INTO documents (
          id, institution_id, owner_type, owner_id, category, title, original_filename,
          mime_type, extension, size_bytes, sha256_checksum, object_key, storage_provider,
          visibility, uploaded_by, uploaded_by_name, uploaded_by_role, entity_type, entity_id, file_name, created_at, updated_at
        ) VALUES (
          $1, $2, 'Staff', $3, 'Financial', $4, $5, 'application/pdf', 'pdf', 1024,
          $6, $7, 'SERVER_VAULT', 'PRIVATE', $8, $9, $10, 'Staff', $3, $5, $11, $11
        )`,
        [
          docVaultId,
          user.institutionId,
          staffId,
          `Official Payslip — ${payrollMonth} — ${staffMember.name}`,
          `${slipNo}.pdf`,
          crypto.createHash('sha256').update(`${slipNo}-${staffId}-${net}`).digest('hex'),
          `vault/${user.institutionId}/payslips/${slipNo}.pdf`,
          user.id,
          user.fullName || user.username,
          user.role,
          now
        ]
      );

      // 5. Insert payroll record
      await db.query(
        `INSERT INTO payroll_records (
          id, institution_id, payroll_slip_no, staff_id, staff_name, emp_id, department, designation,
          payroll_month, paid_days, leave_deduction_days, basic_salary, allowances, deductions,
          gross_salary, net_salary, payment_status, payment_mode, payment_date, transaction_ref,
          document_vault_id, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'CONFIRMED', $17, $18, $19, $20, $21, $22, $22)`,
        [
          recordId,
          user.institutionId,
          slipNo,
          staffId,
          staffMember.name,
          staffMember.emp_id,
          staffMember.department,
          staffMember.designation,
          payrollMonth,
          paidDays,
          leaveDeductionDays,
          basic,
          allow,
          ded,
          gross,
          net,
          paymentMode,
          now,
          transactionRef || `TXN-${payrollMonth}-${staffMember.emp_id}`,
          docVaultId,
          user.fullName || user.username,
          now
        ]
      );

      // 6. Resolve the staff login using its linked directory ID first, then
      // exact institution-scoped email/phone matches for older unlinked accounts.
      let salaryNotificationStatus: 'QUEUED' | 'NO_LOGIN_ACCOUNT' | 'SAVE_FAILED' = 'NO_LOGIN_ACCOUNT';
      const staffEmail = String(staffMember.email || '').trim().toLowerCase();
      const staffPhoneDigits = String(staffMember.phone || '').replace(/[^0-9]/g, '');
      try {
        const uRows = await db.query(
          `SELECT id, role
           FROM users
           WHERE institution_id = $1
             AND COALESCE(is_active, TRUE) = TRUE
             AND COALESCE(is_locked, FALSE) = FALSE
             AND LOWER(COALESCE(status, 'Active')) NOT IN ('deactivated', 'suspended', 'inactive')
             AND LOWER(role) IN ('teacher', 'staff')
             AND (
               linked_entity_id = $2
               OR ($3 <> '' AND LOWER(TRIM(COALESCE(email, ''))) = $3)
               OR ($4 <> '' AND regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') = $4)
             )
           ORDER BY CASE WHEN linked_entity_id = $2 THEN 0 ELSE 1 END
           LIMIT 1`,
          [user.institutionId, staffId, staffEmail, staffPhoneDigits]
        );

        if (uRows.length > 0) {
          await createInAppNotification({
            institutionId: user.institutionId,
            recipientUserId: uRows[0].id,
            recipientRole: uRows[0].role,
            title: `Salary Credited — ${payrollMonth}`,
            body: `Your net salary of ₹${net.toLocaleString()} for ${payrollMonth} has been confirmed. View and download your payslip.`,
            category: 'SALARY',
            actionUrl: '/payroll/my-slips',
            dataPayload: { payrollRecordId: recordId, slipNo, month: payrollMonth, netSalary: net }
          });
          salaryNotificationStatus = 'QUEUED';
        }
      } catch (notificationErr: any) {
        salaryNotificationStatus = 'SAVE_FAILED';
        console.warn('[Payroll] Salary record was confirmed but its notification could not be saved:', notificationErr.message);
      }

      res.status(201).json({
        success: true,
        message: `Salary payment confirmed for ${staffMember.name} (${payrollMonth})`,
        payrollRecord: {
          id: recordId,
          slipNo,
          staffId,
          staffName: staffMember.name,
          payrollMonth,
          netSalary: net,
          paymentStatus: 'CONFIRMED',
          documentVaultId: docVaultId,
          notificationStatus: salaryNotificationStatus
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to confirm payroll record', details: err.message });
    }
  } else {
    res.json({ success: true, message: 'Payroll confirmed in mock store' });
  }
});

// List payroll records (with date filters)
router.get('/payroll/records', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Accountant'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { startDate, endDate, department, staffId, month } = req.query;

  let query = 'SELECT * FROM payroll_records WHERE institution_id = $1';
  const params: any[] = [user.institutionId];
  let pIdx = 2;

  if (month && typeof month === 'string') {
    query += ` AND payroll_month = $${pIdx}`;
    params.push(month);
    pIdx++;
  }
  if (department && typeof department === 'string' && department !== 'ALL') {
    query += ` AND department = $${pIdx}`;
    params.push(department);
    pIdx++;
  }
  if (staffId && typeof staffId === 'string') {
    query += ` AND staff_id = $${pIdx}`;
    params.push(staffId);
    pIdx++;
  }
  if (startDate && typeof startDate === 'string') {
    query += ` AND payment_date >= $${pIdx}`;
    params.push(new Date(startDate));
    pIdx++;
  }
  if (endDate && typeof endDate === 'string') {
    query += ` AND payment_date <= $${pIdx}`;
    params.push(new Date(endDate));
    pIdx++;
  }

  query += ' ORDER BY payment_date DESC, created_at DESC';

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(query, params);
      res.json({ success: true, count: rows.length, records: rows });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch payroll records', details: err.message });
    }
  } else {
    res.json({ success: true, count: 0, records: [] });
  }
});

// Staff queries their own salary slips
router.get('/payroll/my-slips', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      // Resolve caller's staff ID
      let staffId = user.linkedEntityId;
      if (!staffId) {
        const uRows = await db.query(
          'SELECT linked_entity_id, email, phone FROM users WHERE id = $1 AND institution_id = $2',
          [user.id, user.institutionId]
        );
        if (uRows.length > 0 && uRows[0].linked_entity_id) {
          staffId = uRows[0].linked_entity_id;
        } else if (uRows.length > 0) {
          const sRows = await db.query(
            'SELECT id FROM staff WHERE institution_id = $1 AND (email = $2 OR phone = $3) LIMIT 1',
            [user.institutionId, uRows[0].email, uRows[0].phone]
          );
          if (sRows.length > 0) staffId = sRows[0].id;
        }
      }

      if (!staffId) {
        res.json({ success: true, count: 0, slips: [] });
        return;
      }

      const rows = await db.query(
        'SELECT * FROM payroll_records WHERE staff_id = $1 AND institution_id = $2 ORDER BY payment_date DESC',
        [staffId, user.institutionId]
      );
      res.json({ success: true, count: rows.length, slips: rows });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch salary slips', details: err.message });
    }
  } else {
    res.json({ success: true, count: 0, slips: [] });
  }
});

// View single payslip (Enforces staff ownership or management role)
router.get('/payroll/slip/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM payroll_records WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'Payslip record not found', code: 'PAYSLIP_NOT_FOUND' });
        return;
      }
      const record = rows[0];

      // If caller is Staff/Teacher, enforce they own this record
      const isManagement = ['Super Admin', 'School Admin', 'Admin', 'Principal', 'Accountant'].includes(user.role);
      if (!isManagement) {
        let callerStaffId = user.linkedEntityId;
        if (!callerStaffId) {
          const uRows = await db.query(
            'SELECT linked_entity_id, email, phone FROM users WHERE id = $1 AND institution_id = $2',
            [user.id, user.institutionId]
          );
          if (uRows.length > 0) callerStaffId = uRows[0].linked_entity_id;
        }
        if (callerStaffId !== record.staff_id) {
          res.status(403).json({ error: 'Forbidden: You cannot view another staff member payslip', code: 'FORBIDDEN_PAYSLIP_ACCESS' });
          return;
        }
      }

      res.json({ success: true, payslip: record });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch payslip details', details: err.message });
    }
  } else {
    res.json({ success: true, payslip: null });
  }
});

// ==========================================
// 5. STAFF ATTENDANCE & LEAVES (WITH DATE FILTERS)
// ==========================================

// Staff attendance with date range filter (default: current month)
router.get('/staff-attendance', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  let { startDate, endDate, department, staffId } = req.query;

  // Default to current calendar month in institution timezone
  const now = new Date();
  if (!startDate) {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    startDate = `${year}-${month}-01`;
  }
  if (!endDate) {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const lastDay = new Date(year, month, 0).getDate();
    endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  }

  // Validate start date <= end date
  if (new Date(String(startDate)) > new Date(String(endDate))) {
    res.status(400).json({ error: 'Start date cannot be after end date', code: 'INVALID_DATE_RANGE' });
    return;
  }

  let query = 'SELECT * FROM staff_attendance WHERE institution_id = $1 AND date >= $2 AND date <= $3';
  const params: any[] = [user.institutionId, startDate, endDate];
  let pIdx = 4;

  // If staff/teacher role, can only view own attendance unless authorized admin
  const isManagement = ['Super Admin', 'School Admin', 'Admin', 'Principal', 'Vice Principal'].includes(user.role);
  if (!isManagement) {
    query += ` AND staff_id = $${pIdx}`;
    params.push(user.linkedEntityId || user.id);
    pIdx++;
  } else if (staffId && typeof staffId === 'string') {
    query += ` AND staff_id = $${pIdx}`;
    params.push(staffId);
    pIdx++;
  }

  if (department && typeof department === 'string' && department !== 'ALL') {
    query += ` AND department = $${pIdx}`;
    params.push(department);
    pIdx++;
  }

  query += ' ORDER BY date DESC, staff_name ASC';

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(query, params);
      res.json({
        success: true,
        count: rows.length,
        startDate,
        endDate,
        attendance: rows
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch staff attendance', details: err.message });
    }
  } else {
    res.json({ success: true, count: 0, startDate, endDate, attendance: [] });
  }
});

// Staff leaves with date range filter
router.get('/staff-leaves', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  let { startDate, endDate, status, staffId } = req.query;

  const now = new Date();
  if (!startDate) {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    startDate = `${year}-${month}-01`;
  }
  if (!endDate) {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const lastDay = new Date(year, month, 0).getDate();
    endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  }

  if (new Date(String(startDate)) > new Date(String(endDate))) {
    res.status(400).json({ error: 'Start date cannot be after end date', code: 'INVALID_DATE_RANGE' });
    return;
  }

  let query = 'SELECT * FROM staff_leaves WHERE institution_id = $1 AND start_date >= $2 AND start_date <= $3';
  const params: any[] = [user.institutionId, startDate, endDate];
  let pIdx = 4;

  const isManagement = ['Super Admin', 'School Admin', 'Admin', 'Principal', 'Vice Principal'].includes(user.role);
  if (!isManagement) {
    query += ` AND staff_id = $${pIdx}`;
    params.push(user.linkedEntityId || user.id);
    pIdx++;
  } else if (staffId && typeof staffId === 'string') {
    query += ` AND staff_id = $${pIdx}`;
    params.push(staffId);
    pIdx++;
  }

  if (status && typeof status === 'string' && status !== 'ALL') {
    query += ` AND status = $${pIdx}`;
    params.push(status);
    pIdx++;
  }

  query += ' ORDER BY start_date DESC';

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(query, params);
      res.json({
        success: true,
        count: rows.length,
        startDate,
        endDate,
        leaves: rows
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to fetch staff leaves', details: err.message });
    }
  } else {
    res.json({ success: true, count: 0, startDate, endDate, leaves: [] });
  }
});

// Staff submits leave request
router.post('/staff-leaves', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { leaveType = 'Casual Leave', startDate, endDate, daysCount = 1, reason } = req.body;

  if (!startDate || !endDate) {
    res.status(400).json({ error: 'Start date and end date are required', code: 'DATES_REQUIRED' });
    return;
  }
  if (new Date(startDate) > new Date(endDate)) {
    res.status(400).json({ error: 'Start date cannot be after end date', code: 'INVALID_DATE_RANGE' });
    return;
  }
  if (!reason || !reason.trim()) {
    res.status(400).json({ error: 'Reason is required', code: 'REASON_REQUIRED' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      let staffId = user.linkedEntityId;
      let staffName = user.fullName || user.username;
      let department = 'General';

      const sRows = await db.query(
        'SELECT id, name, department FROM staff WHERE id = $1 AND institution_id = $2',
        [staffId || user.id, user.institutionId]
      );
      if (sRows.length > 0) {
        staffId = sRows[0].id;
        staffName = sRows[0].name;
        department = sRows[0].department;
      } else {
        staffId = user.id;
      }

      const id = `leave-${crypto.randomUUID()}`;
      const now = new Date();

      await db.query(
        `INSERT INTO staff_leaves (
          id, institution_id, staff_id, staff_name, department, leave_type,
          start_date, end_date, days_count, reason, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Pending', $11, $11)`,
        [
          id,
          user.institutionId,
          staffId,
          staffName,
          department,
          leaveType,
          startDate,
          endDate,
          Number(daysCount) || 1,
          reason.trim(),
          now
        ]
      );

      const managementUsers = await db.query(
        `SELECT id, role FROM users
         WHERE institution_id=$1
           AND LOWER(role) IN ('super admin','school admin','admin','principal','vice principal')
           AND COALESCE(is_active,TRUE)=TRUE AND COALESCE(is_locked,FALSE)=FALSE
           AND LOWER(COALESCE(status,'active')) NOT IN ('inactive','suspended','deactivated','locked')
           AND id <> $2`,
        [user.institutionId, user.id]
      );
      for (const recipient of managementUsers) {
        try {
          await createInAppNotification({
            institutionId: user.institutionId,
            recipientUserId: String(recipient.id),
            recipientRole: String(recipient.role),
            title: 'New staff leave request',
            body: `${staffName} submitted a ${leaveType} request from ${startDate} to ${endDate}.`,
            category: 'STAFF_LEAVE',
            actionUrl: '/staff-attendance?tab=leaves',
            dataPayload: { leaveId: id, staffId, startDate, endDate, status: 'Pending' }
          });
        } catch (notificationError: any) {
          console.warn('[StaffLeaves] Management notification failed:', notificationError?.message || notificationError);
        }
      }

      res.status(201).json({
        success: true,
        message: 'Leave request submitted successfully',
        leaveId: id,
        status: 'Pending'
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to submit leave request', details: err.message });
    }
  } else {
    res.json({ success: true, message: 'Leave submitted' });
  }
});

// Admin approves/rejects leave request
router.put('/staff-leaves/:id/status', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal', 'Vice Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const { status, rejectionReason } = req.body;

  if (status !== 'Approved' && status !== 'Rejected') {
    res.status(400).json({ error: 'Status must be Approved or Rejected', code: 'INVALID_STATUS' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const lRows = await db.query(
        'SELECT * FROM staff_leaves WHERE id = $1 AND institution_id = $2',
        [id, user.institutionId]
      );
      if (lRows.length === 0) {
        res.status(404).json({ error: 'Leave request not found', code: 'LEAVE_NOT_FOUND' });
        return;
      }
      const leave = lRows[0];
      const now = new Date();

      await db.query(
        `UPDATE staff_leaves SET
          status = $1,
          approved_by = $2,
          approved_at = $3,
          rejection_reason = $4,
          updated_at = $3
         WHERE id = $5`,
        [status, user.fullName || user.username, now, rejectionReason || null, id]
      );

      // Notify the staff member
      const uRows = await db.query(
        'SELECT id, role FROM users WHERE institution_id = $1 AND (linked_entity_id = $2 OR id = $2) LIMIT 1',
        [user.institutionId, leave.staff_id]
      );
      if (uRows.length > 0) {
        await createInAppNotification({
          institutionId: user.institutionId,
          recipientUserId: uRows[0].id,
          recipientRole: uRows[0].role,
          title: `Leave Request ${status}`,
          body: status === 'Approved'
            ? `Your leave request for ${leave.start_date} to ${leave.end_date} has been approved.`
            : `Your leave request was rejected: ${rejectionReason || 'No reason provided'}`,
          category: 'ATTENDANCE',
          dataPayload: { leaveId: id, status }
        });
      }

      res.json({
        success: true,
        message: `Leave request ${status.toLowerCase()} successfully`,
        status
      });
    } catch (err: any) {
      res.status(500).json({ error: 'Failed to update leave status', details: err.message });
    }
  } else {
    res.json({ success: true, message: `Leave ${status}` });
  }
});

export default router;
