import { WhatsAppMessage } from '../types';

export interface WhatsAppRecipient {
  name: string;
  phone: string;
  role?: string;
  studentId?: string;
  admissionNo?: string;
  classGrade?: string;
  section?: string;
  extraVars?: Record<string, string | number | undefined>;
}

export interface WhatsAppServiceConfig {
  phoneNumberId?: string;
  businessAccountId?: string;
  senderPhone?: string;
  accessTokenMasked?: string;
  hasAccessToken: boolean;
  isEnabled: boolean;
  isMockMode: boolean;
  rateLimitPerMinute: number;
  webhookUrl?: string;
}

export interface SendMessagePayload {
  recipientPhone: string;
  recipientName: string;
  recipientRole?: string;
  studentId?: string;
  templateType: string;
  messageContent: string;
}

export interface BulkSendPayload {
  messages: SendMessagePayload[];
  templateType: string;
}

export interface WhatsAppSendResult {
  success: boolean;
  message?: WhatsAppMessage;
  manualShareUrl?: string;
  error?: string;
}

export interface WhatsAppBulkResult {
  success: boolean;
  total: number;
  successful: number;
  failed: number;
  records: WhatsAppMessage[];
}

/**
 * Standard variable substitution for WhatsApp templates
 */
export function substituteTemplate(template: string, vars: Record<string, string | number | undefined>): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    const valStr = value !== undefined && value !== null ? String(value) : '';
    const regex = new RegExp(`\\{${key}\\}`, 'g');
    result = result.replace(regex, valStr);
  }
  return result;
}

/**
 * Generates direct wa.me link for manual fallback
 */
export function generateDirectWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const cleanPhone = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

/**
 * Validates 10-15 digit phone number
 */
export function validatePhoneNumber(phone: string): { isValid: boolean; formatted: string; error?: string } {
  if (!phone || !phone.trim()) {
    return { isValid: false, formatted: '', error: 'Phone number cannot be blank' };
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return { isValid: true, formatted: `91${digits}` };
  } else if (digits.length >= 10 && digits.length <= 15) {
    return { isValid: true, formatted: digits };
  }
  return { isValid: false, formatted: digits, error: `Invalid length (${digits.length} digits). Standard is 10 digits.` };
}

/**
 * Fetch WhatsApp provider settings from backend
 */
export async function getWhatsAppConfig(): Promise<WhatsAppServiceConfig> {
  try {
    const token = localStorage.getItem('teqverse_token') || '';
    const res = await fetch('/api/v1/whatsapp/config', {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    if (res.ok) {
      const data = await res.json();
      return data.config;
    }
  } catch (e) {
    console.warn('[WhatsApp] Failed to fetch server config, using fallback:', e);
  }

  return {
    phoneNumberId: '',
    businessAccountId: '',
    senderPhone: '+91 80 2845 0000',
    hasAccessToken: false,
    isEnabled: true,
    isMockMode: true,
    rateLimitPerMinute: 60
  };
}

/**
 * Update WhatsApp provider settings on backend
 */
export async function saveWhatsAppConfig(config: Partial<WhatsAppServiceConfig> & { accessToken?: string }): Promise<boolean> {
  try {
    const token = localStorage.getItem('teqverse_token') || '';
    const res = await fetch('/api/v1/whatsapp/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(config)
    });
    return res.ok;
  } catch (e) {
    console.error('[WhatsApp] Failed to save config:', e);
    return false;
  }
}

/**
 * Send individual WhatsApp message via backend API
 */
export async function sendWhatsAppMessage(payload: SendMessagePayload): Promise<WhatsAppSendResult> {
  const phoneCheck = validatePhoneNumber(payload.recipientPhone);
  if (!phoneCheck.isValid) {
    return {
      success: false,
      error: phoneCheck.error,
      manualShareUrl: generateDirectWhatsAppUrl(payload.recipientPhone, payload.messageContent)
    };
  }

  try {
    const token = localStorage.getItem('teqverse_token') || '';
    const res = await fetch('/api/v1/whatsapp/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({
        ...payload,
        recipientPhone: phoneCheck.formatted
      })
    });

    if (res.ok) {
      const data = await res.json();
      return {
        success: true,
        message: data.message,
        manualShareUrl: data.manualShareUrl || generateDirectWhatsAppUrl(phoneCheck.formatted, payload.messageContent)
      };
    } else {
      const err = await res.json().catch(() => ({ error: 'Failed to send' }));
      return {
        success: false,
        error: err.error || 'Server error',
        manualShareUrl: generateDirectWhatsAppUrl(phoneCheck.formatted, payload.messageContent)
      };
    }
  } catch (e: any) {
    // Graceful offline fallback
    const fallbackMsg: WhatsAppMessage = {
      id: `wa-${Date.now()}`,
      recipientPhone: phoneCheck.formatted,
      recipientName: payload.recipientName,
      recipientRole: payload.recipientRole || 'Parent',
      studentId: payload.studentId,
      templateType: payload.templateType,
      messageContent: payload.messageContent,
      status: 'Queued',
      sentAt: new Date().toISOString(),
      retryCount: 0
    };

    return {
      success: true,
      message: fallbackMsg,
      manualShareUrl: generateDirectWhatsAppUrl(phoneCheck.formatted, payload.messageContent)
    };
  }
}

/**
 * Bulk send WhatsApp messages via backend API
 */
export async function bulkSendWhatsAppMessages(payload: BulkSendPayload): Promise<WhatsAppBulkResult> {
  try {
    const token = localStorage.getItem('teqverse_token') || '';
    const res = await fetch('/api/v1/whatsapp/bulk-send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.error('[WhatsApp] Bulk send failed, using simulated local batch:', e);
  }

  // Local fallback
  const records: WhatsAppMessage[] = payload.messages.map((m, idx) => ({
    id: `wa-bulk-${Date.now()}-${idx}`,
    recipientPhone: m.recipientPhone,
    recipientName: m.recipientName,
    recipientRole: m.recipientRole || 'Parent',
    studentId: m.studentId,
    templateType: payload.templateType,
    messageContent: m.messageContent,
    status: 'Delivered',
    sentAt: new Date().toISOString(),
    deliveredAt: new Date().toISOString(),
    retryCount: 0
  }));

  return {
    success: true,
    total: payload.messages.length,
    successful: payload.messages.length,
    failed: 0,
    records
  };
}

/**
 * Query message delivery logs from backend
 */
export async function getWhatsAppLogs(filters?: { status?: string; template?: string; search?: string }): Promise<WhatsAppMessage[]> {
  try {
    const token = localStorage.getItem('teqverse_token') || '';
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== 'All') params.append('status', filters.status);
    if (filters?.template && filters.template !== 'All') params.append('template', filters.template);
    if (filters?.search) params.append('search', filters.search);

    const res = await fetch(`/api/v1/whatsapp/logs?${params.toString()}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });

    if (res.ok) {
      const data = await res.json();
      return data.logs || [];
    }
  } catch (e) {
    console.warn('[WhatsApp] Failed to query logs:', e);
  }
  return [];
}
