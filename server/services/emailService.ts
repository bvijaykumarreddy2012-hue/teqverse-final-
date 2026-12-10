import { db } from '../db/connection';
import { APP_VERSION } from '../../src/version';

export function isValidEmailAddress(email?: string | null): boolean {
  const clean = String(email || '').trim().toLowerCase();
  return Boolean(clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean));
}

export function resolveAppLoginUrl(reqOrigin?: string | null): string {
  const raw =
    process.env.PUBLIC_APP_URL ||
    process.env.PUBLIC_APP_ORIGIN ||
    reqOrigin ||
    APP_VERSION.productionOrigin ||
    'https://upward-maroon-snake-73.hostingersite.com';
  return String(raw).trim().replace(/\/+$/, '');
}

export async function resolveInstitutionName(institutionId: string): Promise<string> {
  if (!institutionId) return 'TEQVERSE School';
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT name FROM institutions WHERE id = $1 LIMIT 1', [institutionId]);
      if (rows[0]?.name) return String(rows[0].name).trim();
    } catch {
      // Fallback below
    }
  }
  const inst = (db.getLocalState().institutions || []).find(
    (item: any) => String(item.id) === String(institutionId)
  );
  return String(inst?.name || 'TEQVERSE School').trim();
}

const escapeHtml = (value: string): string =>
  String(value || '').replace(/[&<>"]/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] || ch)
  );

export async function sendTransactionalEmail(params: {
  to?: string | null;
  subject: string;
  html: string;
}): Promise<{ sent: boolean; reason?: string; destinationEmail?: string }> {
  const to = String(params.to || '').trim().toLowerCase();
  if (!isValidEmailAddress(to)) {
    return { sent: false, reason: 'MISSING_OR_INVALID_EMAIL' };
  }
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const fromEmail = String(process.env.RESEND_FROM_EMAIL || '').trim();
  if (!resendKey || !fromEmail) {
    console.warn('[EmailService] Email skipped because RESEND_API_KEY or RESEND_FROM_EMAIL is not configured.');
    return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED', destinationEmail: to };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject: params.subject,
        html: params.html
      })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('[EmailService] Resend error:', response.status, detail.slice(0, 300));
      return { sent: false, reason: 'EMAIL_DELIVERY_FAILED', destinationEmail: to };
    }
    return { sent: true, destinationEmail: to };
  } catch (err: any) {
    console.error('[EmailService] Request error:', err?.message || err);
    return { sent: false, reason: 'EMAIL_DELIVERY_FAILED', destinationEmail: to };
  }
}

export async function sendAccountCredentialsEmail(params: {
  email?: string | null;
  fullName: string;
  username: string;
  temporaryPassword?: string | null;
  role: string;
  institutionId: string;
  schoolName?: string;
  activationToken?: string | null;
  expiryHours?: number;
  studentName?: string | null;
  reqOrigin?: string | null;
  isPasswordReset?: boolean;
}): Promise<{ sent: boolean; reason?: string; destinationEmail?: string }> {
  const to = String(params.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(to)) {
    return { sent: false, reason: 'MISSING_OR_INVALID_EMAIL' };
  }

  const school = params.schoolName || (await resolveInstitutionName(params.institutionId));
  const loginUrl = resolveAppLoginUrl(params.reqOrigin);
  const activationUrl = params.activationToken
    ? `${loginUrl}/?activate=${encodeURIComponent(params.activationToken)}`
    : null;
  const expiryHours = Math.max(1, Number(params.expiryHours || 48));
  const hasTempPassword = Boolean(params.temporaryPassword && String(params.temporaryPassword).trim());

  const subject = params.isPasswordReset
    ? `Your ${params.role} login credentials — ${school}`
    : hasTempPassword
      ? `Welcome to ${school}: Your ${params.role} Login Username & Password`
      : `Set up your ${params.role} account — ${school}`;

  const childLine = params.studentName
    ? `<p style="margin:0 0 12px;color:#334155">Linked Student: <b>${escapeHtml(params.studentName)}</b></p>`
    : '';

  const credentialsBox = `
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:16px 0">
      <p style="margin:0 0 8px;font-size:13px;color:#475569">Portal Login URL: <a href="${loginUrl}" style="color:#2563eb;font-weight:bold">${escapeHtml(loginUrl)}</a></p>
      <p style="margin:0 0 8px;font-size:14px"><b>Role:</b> ${escapeHtml(params.role)}</p>
      <p style="margin:0 0 ${hasTempPassword ? '8px' : '0'};font-size:15px"><b>Username / User ID:</b> <code style="background:#e2e8f0;padding:3px 8px;border-radius:5px;font-size:14px">${escapeHtml(params.username)}</code></p>
      ${hasTempPassword ? `<p style="margin:0;font-size:15px"><b>Temporary Password:</b> <code style="background:#e2e8f0;padding:3px 8px;border-radius:5px;font-size:14px">${escapeHtml(String(params.temporaryPassword))}</code></p>` : ''}
    </div>
  `;

  const actionButton = hasTempPassword
    ? `<p style="margin:18px 0"><a href="${loginUrl}" style="display:inline-block;padding:12px 22px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">Sign In to Web / Mobile Portal</a></p>`
    : '';

  const activationSection = activationUrl
    ? `<p style="margin:12px 0;font-size:13px;color:#475569">${hasTempPassword ? 'Or use this one-time link to set your own custom password directly:' : 'Verify this email and set your password using the secure one-time link below:'}</p>
       <p style="margin:10px 0"><a href="${activationUrl}" style="display:inline-block;padding:10px 18px;background:${hasTempPassword ? '#0f766e' : '#2563eb'};color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">Set Custom Password</a></p>
       <p style="font-size:12px;color:#64748b">The one-time link expires in ${expiryHours} hours. For security, please change your temporary password after your first sign in on Web or the TEQVERSE Android APK.</p>`
    : `<p style="font-size:12px;color:#64748b">You can sign in immediately using these credentials on both the Web portal and TEQVERSE Android APK. Please change your temporary password after logging in.</p>`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.5">
      <h2 style="color:#0f172a;margin-bottom:8px">${escapeHtml(school)}</h2>
      <p style="margin:0 0 12px">Hello <b>${escapeHtml(params.fullName)}</b>,</p>
      <p style="margin:0 0 12px">${params.isPasswordReset ? 'Your school administrator has sent your updated login credentials.' : `Your ${escapeHtml(params.role)} portal account has been created.`}</p>
      ${childLine}
      ${credentialsBox}
      ${actionButton}
      ${activationSection}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0" />
      <p style="font-size:11px;color:#64748b">If you were not expecting this email, please contact your school administrator.</p>
    </div>
  `;

  return sendTransactionalEmail({ to, subject, html });
}

export async function sendFeePaymentReceiptEmail(params: {
  to?: string | null;
  parentName?: string;
  studentName: string;
  classGrade: string;
  receiptNo: string;
  amountPaid: number;
  totalFee: number;
  totalPaidToDate: number;
  remainingBalance: number;
  paymentMode: string;
  paymentDate: string;
  institutionId: string;
  schoolName?: string;
}): Promise<{ sent: boolean; reason?: string; destinationEmail?: string }> {
  const to = String(params.to || '').trim().toLowerCase();
  if (!isValidEmailAddress(to)) {
    return { sent: false, reason: 'MISSING_OR_INVALID_EMAIL' };
  }

  const school = params.schoolName || (await resolveInstitutionName(params.institutionId));
  const loginUrl = resolveAppLoginUrl();
  const fmt = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.5">
      <h2 style="color:#0f172a;margin-bottom:6px">${escapeHtml(school)} — Fee Payment Confirmation</h2>
      <p style="margin:0 0 12px">Dear ${escapeHtml(params.parentName || 'Parent / Guardian')},</p>
      <p style="margin:0 0 14px">A fee payment has been received and recorded for <b>${escapeHtml(params.studentName)}</b> (${escapeHtml(params.classGrade || 'Student')}).</p>
      <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:14px">
        <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569">Receipt Number</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:bold">${escapeHtml(params.receiptNo)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569">Payment Date &amp; Mode</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0">${escapeHtml(params.paymentDate)} • ${escapeHtml(params.paymentMode)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569">Amount Paid Now</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#059669">${fmt(params.amountPaid)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569">Total Mentioned Fee (Net)</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0">${fmt(params.totalFee)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569">Total Paid to Date</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0">${fmt(params.totalPaidToDate)}</td></tr>
        <tr><td style="padding:10px 14px;color:#475569;font-weight:bold">Remaining Balance</td><td style="padding:10px 14px;font-weight:bold;color:${params.remainingBalance > 0 ? '#d97706' : '#059669'}">${fmt(params.remainingBalance)}</td></tr>
      </table>
      <p style="margin:16px 0"><a href="${loginUrl}" style="display:inline-block;padding:11px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">View Receipt &amp; Fee Ledger in Portal</a></p>
    </div>
  `;

  return sendTransactionalEmail({
    to,
    subject: `Fee Payment Confirmed (${fmt(params.amountPaid)}) — ${params.studentName} | ${school}`,
    html
  });
}
