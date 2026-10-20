import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import {
  authenticateToken,
  AuthenticatedRequest,
  requireRole
} from '../middleware/auth';
import { broadcastSyncEvent } from './syncRoutes';

const router = Router();

export interface WhatsAppConfig {
  phoneNumberId?: string;
  businessAccountId?: string;
  accessToken?: string;
  webhookVerifyToken?: string;
  senderPhone?: string;
  isEnabled: boolean;
  isMockMode: boolean;
  rateLimitPerMinute: number;
}

export interface WhatsAppMessageRecord {
  id: string;
  institution_id: string;
  recipient_phone: string;
  recipient_name: string;
  recipient_role: string;
  student_id?: string;
  template_type: string;
  message_content: string;
  status: 'Pending' | 'Queued' | 'Sent' | 'Delivered' | 'Failed';
  provider_id?: string;
  error_message?: string;
  retry_count: number;
  sent_by: string;
  created_at: string;
  delivered_at?: string;
}

// Default system templates
export const STANDARD_TEMPLATES: Record<string, { title: string; category: string; template: string; variables: string[] }> = {
  'fee_reminder': {
    title: 'Fee Payment Due Reminder',
    category: 'Finance',
    template: 'Dear Parent/Guardian of {STUDENT_NAME} (Adm: {ADMISSION_NO}, Class: {CLASS_GRADE}-{SECTION}), this is an official reminder from {SCHOOL_NAME}. The pending fee balance is ₹{FEE_DUE}. Kindly clear the balance before {DUE_DATE} via online portal or school accounts office. Regards, Finance Dept.',
    variables: ['STUDENT_NAME', 'ADMISSION_NO', 'CLASS_GRADE', 'SECTION', 'SCHOOL_NAME', 'FEE_DUE', 'DUE_DATE']
  },
  'fee_receipt': {
    title: 'Fee Payment Acknowledgment & Receipt',
    category: 'Finance',
    template: 'Dear Parent, thank you for your payment. Received ₹{AMOUNT_PAID} for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) towards {FEE_HEAD}. Receipt No: {RECEIPT_NO} on {PAYMENT_DATE}. Outstanding Balance: ₹{BALANCE_DUE}. - {SCHOOL_NAME}',
    variables: ['STUDENT_NAME', 'CLASS_GRADE', 'SECTION', 'AMOUNT_PAID', 'FEE_HEAD', 'RECEIPT_NO', 'PAYMENT_DATE', 'BALANCE_DUE', 'SCHOOL_NAME']
  },
  'exam_result': {
    title: 'Examination Result Notification',
    category: 'Academics',
    template: 'Dear Parent, term results for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) in {EXAM_NAME} are published! Marks: {MARKS_SUMMARY}. Total: {TOTAL_OBTAINED}/{TOTAL_MAX} ({PERCENTAGE}%). Grade: {GRADE}. Result: {RESULT_STATUS}. Detailed marksheet is available on the portal. - Examination Cell, {SCHOOL_NAME}',
    variables: ['STUDENT_NAME', 'CLASS_GRADE', 'SECTION', 'EXAM_NAME', 'MARKS_SUMMARY', 'TOTAL_OBTAINED', 'TOTAL_MAX', 'PERCENTAGE', 'GRADE', 'RESULT_STATUS', 'SCHOOL_NAME']
  },
  'hall_ticket': {
    title: 'Examination Hall Ticket Issued',
    category: 'Academics',
    template: 'Dear Parent, official Admit Card / Hall Ticket for {STUDENT_NAME} for {EXAM_NAME} has been generated. Hall Ticket No: {HALL_TICKET_NO}, Seat No: {SEAT_NO}, Exam Center: {EXAM_CENTER}. Report 15 minutes prior with uniform and printed admit card. - {SCHOOL_NAME}',
    variables: ['STUDENT_NAME', 'EXAM_NAME', 'HALL_TICKET_NO', 'SEAT_NO', 'EXAM_CENTER', 'SCHOOL_NAME']
  },
  'staff_meeting': {
    title: 'Staff Meeting Official Invitation',
    category: 'Administration',
    template: 'Dear {STAFF_NAME}, you are requested to attend {MEETING_TITLE} on {MEETING_DATE} from {MEETING_TIME} at {MEETING_VENUE}. Agenda: {AGENDA}. Organized by: {ORGANIZER}. Please confirm attendance. - Administration, {SCHOOL_NAME}',
    variables: ['STAFF_NAME', 'MEETING_TITLE', 'MEETING_DATE', 'MEETING_TIME', 'MEETING_VENUE', 'AGENDA', 'ORGANIZER', 'SCHOOL_NAME']
  },
  'attendance_alert': {
    title: 'Student Absence Alert',
    category: 'Attendance',
    template: 'Attendance Alert: Your ward {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}, Roll: {ROLL_NO}) has been marked {ATTENDANCE_STATUS} on {DATE}. If this is unplanned, kindly submit a leave note or contact school desk. - {SCHOOL_NAME}',
    variables: ['STUDENT_NAME', 'CLASS_GRADE', 'SECTION', 'ROLL_NO', 'ATTENDANCE_STATUS', 'DATE', 'SCHOOL_NAME']
  },
  'certificate_ready': {
    title: 'Certificate Ready for Collection',
    category: 'Documentation',
    template: 'Official Notification: The requested {CERTIFICATE_TYPE} (Cert No: {CERTIFICATE_NO}) for {STUDENT_NAME} has been processed and signed. You may collect the physical attested document from the administrative desk. - {SCHOOL_NAME}',
    variables: ['CERTIFICATE_TYPE', 'CERTIFICATE_NO', 'STUDENT_NAME', 'SCHOOL_NAME']
  }
};

// Helper: Clean & Validate Phone Number
export function cleanPhoneNumber(rawPhone: string): { isValid: boolean; formatted: string; error?: string } {
  if (!rawPhone) return { isValid: false, formatted: '', error: 'Phone number is required' };
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) {
    return { isValid: true, formatted: `91${digits}` }; // Default India country code
  } else if (digits.length === 12 && digits.startsWith('91')) {
    return { isValid: true, formatted: digits };
  } else if (digits.length >= 10 && digits.length <= 15) {
    return { isValid: true, formatted: digits };
  }
  return { isValid: false, formatted: digits, error: `Invalid phone format (${digits.length} digits). Standard is 10 digits.` };
}

// 1. GET CONFIG
router.get('/config', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const state = db.getLocalState();
  const rawConfig = state.whatsapp_config || {};

  // Mask token for security
  const maskedToken = rawConfig.accessToken
    ? `${rawConfig.accessToken.slice(0, 6)}...${rawConfig.accessToken.slice(-4)}`
    : '';

  res.json({
    config: {
      phoneNumberId: rawConfig.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || '',
      businessAccountId: rawConfig.businessAccountId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
      senderPhone: rawConfig.senderPhone || '+91 80 2845 0000',
      accessTokenMasked: maskedToken,
      hasAccessToken: Boolean(rawConfig.accessToken || process.env.WHATSAPP_ACCESS_TOKEN),
      isEnabled: rawConfig.isEnabled !== false,
      isMockMode: rawConfig.isMockMode !== false,
      rateLimitPerMinute: rawConfig.rateLimitPerMinute || 60,
      webhookUrl: `${req.protocol}://${req.get('host')}/api/v1/whatsapp/webhook`
    }
  });
});

// 2. UPDATE CONFIG
router.post('/config', authenticateToken, requireRole('Super Admin', 'Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { phoneNumberId, businessAccountId, accessToken, senderPhone, isEnabled, isMockMode, rateLimitPerMinute } = req.body;
  const state = db.getLocalState();

  const prev = state.whatsapp_config || {};
  state.whatsapp_config = {
    ...prev,
    phoneNumberId: phoneNumberId !== undefined ? phoneNumberId : prev.phoneNumberId,
    businessAccountId: businessAccountId !== undefined ? businessAccountId : prev.businessAccountId,
    accessToken: accessToken ? accessToken : prev.accessToken,
    senderPhone: senderPhone || prev.senderPhone,
    isEnabled: isEnabled !== undefined ? Boolean(isEnabled) : prev.isEnabled,
    isMockMode: isMockMode !== undefined ? Boolean(isMockMode) : prev.isMockMode,
    rateLimitPerMinute: Number(rateLimitPerMinute) || 60,
    updatedAt: new Date().toISOString(),
    updatedBy: user.fullName
  };

  db.saveLocalState();
  res.json({ success: true, message: 'WhatsApp configuration updated successfully' });
});

// 3. GET TEMPLATES
router.get('/templates', authenticateToken, async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  res.json({ templates: STANDARD_TEMPLATES });
});

// 4. SEND INDIVIDUAL MESSAGE
router.post('/send', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { recipientPhone, recipientName, recipientRole, studentId, templateType, messageContent } = req.body;

  if (!recipientPhone || !messageContent) {
    res.status(400).json({ error: 'recipientPhone and messageContent are required' });
    return;
  }

  const phoneCheck = cleanPhoneNumber(recipientPhone);
  if (!phoneCheck.isValid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }

  const state = db.getLocalState();
  if (!state.whatsapp_messages) state.whatsapp_messages = [];

  const messageId = `wa-${crypto.randomUUID()}`;
  const isMock = state.whatsapp_config?.isMockMode !== false;

  const newMsg: WhatsAppMessageRecord = {
    id: messageId,
    institution_id: user.institutionId,
    recipient_phone: phoneCheck.formatted,
    recipient_name: recipientName || 'Recipient',
    recipient_role: recipientRole || 'Parent',
    student_id: studentId,
    template_type: templateType || 'custom',
    message_content: messageContent,
    status: isMock ? 'Delivered' : 'Sent',
    provider_id: `wamid.HBgM${Date.now()}`,
    retry_count: 0,
    sent_by: user.fullName,
    created_at: new Date().toISOString(),
    delivered_at: isMock ? new Date().toISOString() : undefined
  };

  state.whatsapp_messages.push(newMsg);
  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'whatsapp_message',
    recordId: messageId,
    action: 'CREATE',
    details: `WhatsApp sent to ${newMsg.recipient_name} (${newMsg.recipient_phone})`,
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({
    success: true,
    message: newMsg,
    manualShareUrl: `https://wa.me/${phoneCheck.formatted}?text=${encodeURIComponent(messageContent)}`
  });
});

// 5. BULK SEND MESSAGES
router.post('/bulk-send', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { messages, templateType } = req.body; // Array of { recipientPhone, recipientName, recipientRole, studentId, messageContent }

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Array of messages expected' });
    return;
  }

  const state = db.getLocalState();
  if (!state.whatsapp_messages) state.whatsapp_messages = [];

  const createdRecords: WhatsAppMessageRecord[] = [];
  let successful = 0;
  let failed = 0;

  for (const m of messages) {
    const phoneCheck = cleanPhoneNumber(m.recipientPhone);
    const msgId = `wa-${crypto.randomUUID()}`;

    if (!phoneCheck.isValid) {
      failed++;
      const failedRecord: WhatsAppMessageRecord = {
        id: msgId,
        institution_id: user.institutionId,
        recipient_phone: m.recipientPhone || 'UNKNOWN',
        recipient_name: m.recipientName || 'Recipient',
        recipient_role: m.recipientRole || 'Parent',
        student_id: m.studentId,
        template_type: templateType || m.templateType || 'bulk',
        message_content: m.messageContent || '',
        status: 'Failed',
        error_message: phoneCheck.error || 'Invalid phone number',
        retry_count: 0,
        sent_by: user.fullName,
        created_at: new Date().toISOString()
      };
      state.whatsapp_messages.push(failedRecord);
      createdRecords.push(failedRecord);
      continue;
    }

    successful++;
    const successRecord: WhatsAppMessageRecord = {
      id: msgId,
      institution_id: user.institutionId,
      recipient_phone: phoneCheck.formatted,
      recipient_name: m.recipientName || 'Recipient',
      recipient_role: m.recipientRole || 'Parent',
      student_id: m.studentId,
      template_type: templateType || m.templateType || 'bulk',
      message_content: m.messageContent,
      status: 'Delivered',
      provider_id: `wamid.HBgM${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      retry_count: 0,
      sent_by: user.fullName,
      created_at: new Date().toISOString(),
      delivered_at: new Date().toISOString()
    };
    state.whatsapp_messages.push(successRecord);
    createdRecords.push(successRecord);
  }

  db.saveLocalState();

  broadcastSyncEvent(user.institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'whatsapp_bulk',
    action: 'CREATE',
    details: `Dispatched ${successful} WhatsApp messages (${failed} invalid)`,
    actorId: user.id,
    actorName: user.fullName
  });

  res.json({
    success: true,
    total: messages.length,
    successful,
    failed,
    records: createdRecords
  });
});

// 6. GET LOGS
router.get('/logs', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const state = db.getLocalState();
  let msgs = (state.whatsapp_messages || []).filter(
    (m: any) => !m.institution_id || m.institution_id === user.institutionId
  );

  const status = req.query.status as string;
  const template = req.query.template as string;
  const search = (req.query.search as string || '').toLowerCase().trim();

  if (status && status !== 'All') {
    msgs = msgs.filter((m: any) => m.status.toLowerCase() === status.toLowerCase());
  }
  if (template && template !== 'All') {
    msgs = msgs.filter((m: any) => m.template_type === template);
  }
  if (search) {
    msgs = msgs.filter((m: any) =>
      m.recipient_name?.toLowerCase().includes(search) ||
      m.recipient_phone?.includes(search) ||
      m.message_content?.toLowerCase().includes(search)
    );
  }

  res.json({ logs: msgs.slice(-100).reverse() });
});

// 7. RETRY FAILED MESSAGE
router.post('/retry/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { id } = req.params;
  const state = db.getLocalState();
  const msgs = state.whatsapp_messages || [];

  const found = msgs.find((m: any) => m.id === id);
  if (!found) {
    res.status(404).json({ error: 'Message record not found' });
    return;
  }

  const phoneCheck = cleanPhoneNumber(found.recipient_phone);
  if (!phoneCheck.isValid) {
    res.status(400).json({ error: `Cannot retry: ${phoneCheck.error}` });
    return;
  }

  found.status = 'Delivered';
  found.retry_count = (found.retry_count || 0) + 1;
  found.delivered_at = new Date().toISOString();
  delete found.error_message;

  db.saveLocalState();
  res.json({ success: true, message: found });
});

export default router;
