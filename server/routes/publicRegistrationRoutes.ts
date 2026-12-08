import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { ensureInstitutionRoles } from '../services/institutionRoleBootstrap';
import { hashPassword } from '../middleware/auth';
import { getClientIp } from '../utils/clientIp';
import { ensureLicenseSchema } from '../services/licenseAuthority';

const router = Router();
let rateLimitSchemaPromise: Promise<void> | null = null;

async function ensureRegistrationRateLimitSchema(): Promise<void> {
  if (!rateLimitSchemaPromise) {
    rateLimitSchemaPromise = db.query(`
      CREATE TABLE IF NOT EXISTS teqverse_public_rate_limits (
        bucket_key VARCHAR(128) PRIMARY KEY,
        window_started_at TIMESTAMPTZ NOT NULL,
        hit_count INTEGER NOT NULL CHECK (hit_count >= 0)
      )
    `).then(() => undefined).catch((error) => {
      rateLimitSchemaPromise = null;
      throw error;
    });
  }
  await rateLimitSchemaPromise;
}

const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernamePattern = /^[a-zA-Z][a-zA-Z0-9._-]{2,31}$/;
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const digest = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

async function sendMail(to: string, subject: string, html: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!key || !from) return false;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('[TEQVERSE mail] Resend rejected message', { status: response.status, detail: detail.slice(0, 240) });
    return false;
  }
  return true;
}

const registrationLimiter = async (req: Request, res: Response, next: any): Promise<void> => {
  if (db.engine !== 'PostgreSQL') {
    res.status(503).json({ error: 'Registration requires the authoritative PostgreSQL database.', code: 'POSTGRES_REQUIRED' });
    return;
  }
  try {
    await ensureRegistrationRateLimitSchema();
    const ipDigest = digest(getClientIp(req));
    const bucketKey = `school-registration:${ipDigest}`;
    const rows = await db.query(
      `INSERT INTO teqverse_public_rate_limits (bucket_key, window_started_at, hit_count)
       VALUES ($1, NOW(), 1)
       ON CONFLICT (bucket_key) DO UPDATE SET
         hit_count = CASE WHEN teqverse_public_rate_limits.window_started_at <= NOW() - INTERVAL '1 hour'
           THEN 1 ELSE teqverse_public_rate_limits.hit_count + 1 END,
         window_started_at = CASE WHEN teqverse_public_rate_limits.window_started_at <= NOW() - INTERVAL '1 hour'
           THEN NOW() ELSE teqverse_public_rate_limits.window_started_at END
       RETURNING hit_count,
         GREATEST(1, CEIL(EXTRACT(EPOCH FROM (window_started_at + INTERVAL '1 hour' - NOW())))::integer) AS retry_after_seconds`,
      [bucketKey]
    );
    if (Number(rows[0]?.hit_count || 0) > 5) {
      res.setHeader('Retry-After', Number(rows[0]?.retry_after_seconds || 3600));
      res.status(429).json({ error: 'Too many registration attempts. Please try again after one hour.', code: 'RATE_LIMIT_EXCEEDED' });
      return;
    }
    next();
  } catch (error: any) {
    console.error('[School Registration Rate Limit]', error?.message || error);
    res.status(503).json({ error: 'Registration protection is temporarily unavailable.', code: 'RATE_LIMIT_STORAGE_UNAVAILABLE' });
  }
};

router.post('/register-school', registrationLimiter, async (req: Request, res: Response): Promise<void> => {
  const schoolName = clean(req.body?.schoolName, 200);
  const contactName = clean(req.body?.contactName, 160);
  const email = clean(req.body?.email, 254).toLowerCase();
  const mobileInput = clean(req.body?.mobile, 32);
  const mobileDigits = mobileInput.replace(/\D/g, '');
  const mobile = mobileDigits.length >= 10 ? mobileDigits.slice(-10) : mobileDigits;
  const username = clean(req.body?.username, 32).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const address = clean(req.body?.address, 500);
  const city = clean(req.body?.city, 100);
  const state = clean(req.body?.state, 100);
  const country = clean(req.body?.country || 'India', 80);

  if (!schoolName || !contactName || !emailPattern.test(email) || mobile.length !== 10 ||
      !usernamePattern.test(username) || password.length < 8 || password.length > 128 ||
      !address || !city || !state) {
    res.status(400).json({
      error: 'Enter valid school/contact details, a 10-digit mobile, username (3–32 characters) and password (8–128 characters).',
      code: 'INVALID_REGISTRATION_DATA'
    });
    return;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({ error: 'Password must contain at least one letter and one number.', code: 'WEAK_PASSWORD' });
    return;
  }
  if (db.engine !== 'PostgreSQL') {
    res.status(503).json({ error: 'School registration requires PostgreSQL.', code: 'POSTGRES_REQUIRED' });
    return;
  }
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    res.status(503).json({ error: 'Registration email is not configured. No account was created.', code: 'REGISTRATION_EMAIL_NOT_CONFIGURED' });
    return;
  }

  try {
    await ensureLicenseSchema();
    const institutionId = `inst-${crypto.randomUUID()}`;
    const schoolCode = `TV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const userId = `usr-${crypto.randomUUID()}`;
    const activationToken = crypto.randomBytes(32).toString('hex');
    const activationExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const { salt, hash } = hashPassword(password);

    await db.withTransaction(async (client: any) => {
      // Advisory locks close the race between simultaneous registrations for the same identity.
      for (const key of [`school-email:${email}`, `school-mobile:${mobile}`, `school-username:${username}`, `school-name:${schoolName.toLowerCase().replace(/[^a-z0-9]/g, '')}`]) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
      }
      const duplicate = await client.query(
        `SELECT 'email' AS field FROM institutions WHERE LOWER(COALESCE(email,'')) = $1
         UNION ALL SELECT 'mobile' FROM institutions WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','','g'),10) = $2
         UNION ALL SELECT 'school_name' FROM institutions
           WHERE REGEXP_REPLACE(LOWER(COALESCE(name,'')),'[^a-z0-9]','','g') = $3
         UNION ALL SELECT 'email' FROM users WHERE LOWER(COALESCE(email,'')) = $1
         UNION ALL SELECT 'mobile' FROM users WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','','g'),10) = $2
         UNION ALL SELECT 'username' FROM users WHERE LOWER(COALESCE(username,'')) = $4
         LIMIT 1`,
        [email, mobile, schoolName.toLowerCase().replace(/[^a-z0-9]/g, ''), username]
      );
      if (duplicate.length) {
        const err: any = new Error('A school or account already uses this school name, email, mobile or username.');
        err.code = 'REGISTRATION_ALREADY_EXISTS';
        err.field = duplicate[0].field;
        throw err;
      }
      await client.query(
        `INSERT INTO institutions (id, code, name, email, phone, address, city, state, country, academic_year)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [institutionId, schoolCode, schoolName, email, mobile, address, city, state, country, `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`]
      );
      await client.query(
        `INSERT INTO users
          (id, institution_id, username, email, password_hash, password_salt, full_name, role, phone, designation,
           status, is_active, activation_token, activation_expires_at, is_locked, failed_attempts)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'School Admin',$8,'School Administrator',
           'Pending Email Verification',FALSE,$9,$10,FALSE,0)`,
        [userId, institutionId, username, email, hash, salt, contactName, mobile, activationToken, activationExpiresAt]
      );
      await client.query('INSERT INTO identity_policies (institution_id) VALUES ($1) ON CONFLICT (institution_id) DO NOTHING', [institutionId]);
    });

    // Seed the school's role definitions only after its registration transaction commits.
    await ensureInstitutionRoles(institutionId);

    const baseUrl = (process.env.PUBLIC_APP_URL || 'https://teqverse.in').replace(/\/$/, '');
    const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${encodeURIComponent(activationToken)}`;
    const sent = await sendMail(
      email,
      'Verify your TEQVERSE school registration',
      `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033">
        <h2>Welcome to TEQVERSE</h2><p>Hello ${escapeHtml(contactName)},</p>
        <p>Your school <b>${escapeHtml(schoolName)}</b> has been registered. Confirm your email to activate the account.</p>
        <p><b>School ID:</b> ${escapeHtml(schoolCode)}<br/><b>Username:</b> ${escapeHtml(username)}</p>
        <p><a href="${verifyUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Verify Email Address</a></p>
        <p>This one-time link expires in 48 hours. Your password is never sent by email.</p></div>`
    );
    if (!sent) {
      await db.query(`UPDATE users SET status='Email Delivery Failed', is_active=FALSE, activation_token=NULL, activation_expires_at=NULL WHERE id=$1`, [userId]);
      res.status(503).json({ error: 'School details were saved but the verification email could not be delivered. Contact TEQVERSE support to resend verification.', code: 'REGISTRATION_EMAIL_DELIVERY_FAILED', schoolId: schoolCode, username });
      return;
    }

    res.status(201).json({
      success: true,
      message: 'Registration received. Check your email and tap Verify Email Address before signing in.',
      schoolId: schoolCode,
      username,
      emailVerificationRequired: true,
      activationExpiresAt: activationExpiresAt.toISOString(),
      trialDays: 7
    });
  } catch (error: any) {
    console.error('[School Registration]', { message: error?.message, code: error?.code, ip: getClientIp(req) });
    if (error?.code === 'REGISTRATION_ALREADY_EXISTS') {
      res.status(409).json({ error: error.message, code: 'REGISTRATION_ALREADY_EXISTS', duplicateField: error.field });
      return;
    }
    res.status(503).json({ error: 'School registration could not be completed. Please try again later.', code: 'SCHOOL_REGISTRATION_FAILED' });
  }
});

// GET only displays a confirmation page. Mail security scanners may prefetch links;
// account activation happens only after the user explicitly submits the POST form.
router.get('/verify-email', async (req: Request, res: Response): Promise<void> => {
  const token = clean(req.query.token, 128);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    res.status(400).type('html').send('<!doctype html><html><body><h2>Invalid verification link</h2><p>Please request a new verification email.</p></body></html>');
    return;
  }
  try {
    const rows = await db.query(
      `SELECT username, email, activation_expires_at
         FROM users
        WHERE activation_token=$1
          AND activation_expires_at > CURRENT_TIMESTAMP
          AND LOWER(COALESCE(role,''))='school admin'
        LIMIT 1`,
      [token]
    );
    if (!rows.length) {
      res.status(410).type('html').send('<!doctype html><html><body><h2>Verification link expired or already used</h2><p>Please contact TEQVERSE support to request a new link.</p></body></html>');
      return;
    }
    const safeToken = escapeHtml(token);
    res.status(200).type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Confirm TEQVERSE email</title></head><body style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#172033"><h1>Confirm your email address</h1><p>Click the button below to activate the school administrator account for <b>${escapeHtml(String(rows[0].email))}</b>.</p><form method="post" action="/api/auth/verify-email"><input type="hidden" name="token" value="${safeToken}"><button type="submit" style="padding:12px 20px;background:#2563eb;color:#fff;border:0;border-radius:8px;font-size:16px">Confirm email and activate account</button></form></body></html>`);
  } catch (error: any) {
    console.error('[Email Verification Page]', error?.message || error);
    res.setHeader('Retry-After', '5');
    res.status(503).type('html').send('<!doctype html><html><head><meta http-equiv="refresh" content="5"></head><body><h2>Verification service is temporarily unavailable</h2><p>Your link has not been used. This page will retry in 5 seconds.</p></body></html>');
  }
});

router.post('/verify-email', async (req: Request, res: Response): Promise<void> => {
  const token = clean(req.body?.token, 128);
  res.setHeader('Cache-Control', 'no-store');
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    res.status(400).type('html').send('<!doctype html><html><body><h2>Invalid verification request</h2><p>Please open the latest verification email.</p></body></html>');
    return;
  }
  try {
    const rows = await db.query(
      `UPDATE users
          SET status='Pending Developer Approval', is_active=FALSE, activation_token=NULL,
              activation_expires_at=NULL, updated_at=CURRENT_TIMESTAMP
        WHERE activation_token=$1
          AND activation_expires_at > CURRENT_TIMESTAMP
          AND LOWER(COALESCE(role,''))='school admin'
          AND LOWER(COALESCE(status,''))='pending email verification'
        RETURNING username, email`,
      [token]
    );
    if (!rows.length) {
      res.status(410).type('html').send('<!doctype html><html><body><h2>Verification link expired or already used</h2><p>If your account is already active, continue to login. Otherwise request a new link.</p></body></html>');
      return;
    }
    res.status(200).type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email verified</title></head><body style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#172033"><h1>Email verified successfully</h1><p>Your school registration is now waiting for TEQVERSE Developer approval. You can sign in after approval is granted.</p><p>Username: <b>${escapeHtml(String(rows[0].username))}</b></p><p><a href="/">Continue to TEQVERSE login</a></p></body></html>`);
  } catch (error: any) {
    console.error('[Email Verification]', error?.message || error);
    res.setHeader('Retry-After', '5');
    res.status(503).type('html').send('<!doctype html><html><head><meta http-equiv="refresh" content="5"></head><body><h2>Verification service is temporarily unavailable</h2><p>Your link has not been used. Please retry in a few seconds.</p></body></html>');
  }
});

export default router;
