import { Router, Response } from 'express';
import crypto from 'crypto';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import { db } from '../db/connection';
import {
  activateInstitutionLicense,
  ensureLicenseSchema,
  getOrCreateInstitutionTrial,
  hashActivationKey,
  serializeInstitutionLicense
} from '../services/licenseAuthority';

const router = Router();
const activationLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  maxHits: 8,
  message: 'Too many activation attempts. Please wait 15 minutes.'
});

async function requireLicenseAdmin(req: AuthenticatedRequest, res: Response): Promise<boolean> {
  const ownerId=String(process.env.TEQVERSE_PLATFORM_OWNER_USER_ID||'').trim();
  const ownerInstitutionId=String(process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID||'inst-teqverse-main').trim();
  if(!req.user||!ownerId||req.user.id!==ownerId||req.user.institutionId!==ownerInstitutionId||String(req.user.role||'').toLowerCase()!=='platform owner'){
    res.status(403).json({error:'Only the configured TEQVERSE Platform Owner can manage global licenses.',code:'PLATFORM_OWNER_REQUIRED'});
    return false;
  }
  try{
    const rows=await db.query(`SELECT u.id FROM users u JOIN institutions i ON i.id=u.institution_id
      WHERE u.id=$1 AND u.institution_id=$2 AND COALESCE(u.is_active,FALSE)=TRUE AND LOWER(COALESCE(u.status,''))='active'
        AND (i.id='inst-teqverse-main' OR LOWER(COALESCE(i.code,''))='teqverse-01') LIMIT 1`,[ownerId,ownerInstitutionId]);
    if(!rows.length){res.status(403).json({error:'Configured Platform Owner account is not active.',code:'PLATFORM_OWNER_REQUIRED'});return false;}
    return true;
  }catch{
    res.status(503).json({error:'Platform Owner verification is unavailable.',code:'PLATFORM_OWNER_AUTH_UNAVAILABLE'});
    return false;
  }
}
router.get('/status', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const row = await getOrCreateInstitutionTrial(req.user!.institutionId);
    res.json({ success: true, license: serializeInstitutionLicense(row) });
  } catch (error: any) {
    res.status(503).json({ error: error.message || 'Central license service unavailable.', code: 'LICENSE_SERVICE_UNAVAILABLE' });
  }
});

router.post('/activate', authenticateToken, activationLimiter, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!(await requireLicenseAdmin(req, res))) return;
  try {
    const activationKey = String(req.body?.activationKey || req.body?.key || '');
    const row = await activateInstitutionLicense(req.user!.institutionId, activationKey);
    res.json({
      success: true,
      message: `${row.plan} license activated for this institution.`,
      license: serializeInstitutionLicense(row)
    });
  } catch (error: any) {
    const message = String(error?.message || 'License activation failed.');
    const status = /not found/i.test(message) ? 404 : /invalid|revoked|valid activation/i.test(message) ? 400 : 503;
    res.status(status).json({
      error: message,
      code: status === 400 ? 'INVALID_ACTIVATION_KEY' : status === 404 ? 'INSTITUTION_NOT_FOUND' : 'LICENSE_ACTIVATION_FAILED'
    });
  }
});

router.get('/admin/keys', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!(await requireLicenseAdmin(req, res))) return;
  try {
    await ensureLicenseSchema();
    const rows = await db.query(
      `SELECT id, plan, duration_days, status, activation_count, created_by, created_at, revoked_at
         FROM teqverse_global_license_keys ORDER BY created_at DESC LIMIT 250`
    );
    res.json({ keys: rows });
  } catch (error: any) {
    res.status(503).json({ error: error.message || 'Unable to load global activation keys.' });
  }
});

router.post('/admin/keys', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!requireLicenseAdmin(req, res)) return;
  const plan = String(req.body?.plan || '').toUpperCase();
  const durationDays = Number(req.body?.durationDays ?? 365);
  if (!['BASIC', 'PRO', 'PREMIUM', 'ENTERPRISE'].includes(plan)) {
    res.status(400).json({ error: 'Choose BASIC, PRO, PREMIUM, or ENTERPRISE.', code: 'INVALID_PLAN' });
    return;
  }
  if (!Number.isInteger(durationDays) || durationDays < 0 || durationDays > 36500) {
    res.status(400).json({ error: 'durationDays must be 0 (lifetime) or between 1 and 36500.', code: 'INVALID_DURATION' });
    return;
  }
  try {
    await ensureLicenseSchema();
    const key = `TVG-${plan}-${crypto.randomBytes(24).toString('base64url').toUpperCase()}`;
    const id = `TVKEY-${crypto.randomUUID()}`;
    await db.query(
      `INSERT INTO teqverse_global_license_keys (id, plan, key_hash, duration_days, status, created_by)
       VALUES ($1, $2, $3, $4, 'ACTIVE', $5)`,
      [id, plan, hashActivationKey(key), durationDays, req.user!.id]
    );
    // Plaintext is returned only once. Only its SHA-256 hash is stored.
    res.status(201).json({
      success: true,
      id,
      plan,
      durationDays,
      activationKey: key,
      message: 'Copy this global key now. It is not stored or shown again.'
    });
  } catch (error: any) {
    res.status(503).json({ error: error.message || 'Unable to generate activation key.' });
  }
});

router.get('/admin/licenses', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!requireLicenseAdmin(req, res)) return;
  try {
    await ensureLicenseSchema();
    const rows = await db.query(
      `SELECT l.institution_id, i.name AS institution_name, i.code AS institution_code,
              l.license_id, l.plan, l.status, l.issued_at, l.expires_at,
              l.is_evaluation, l.updated_at
         FROM teqverse_institution_licenses l
         JOIN institutions i ON i.id = l.institution_id
        ORDER BY l.updated_at DESC LIMIT 1000`
    );
    res.json({ licenses: rows });
  } catch (error: any) {
    res.status(503).json({ error: error.message || 'Unable to load institution licenses.' });
  }
});

router.patch('/admin/keys/:id/revoke', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!requireLicenseAdmin(req, res)) return;
  try {
    await ensureLicenseSchema();
    const rows = await db.query(
      `UPDATE teqverse_global_license_keys SET status = 'REVOKED', revoked_at = NOW()
        WHERE id = $1 AND status = 'ACTIVE' RETURNING id, plan, status, revoked_at`,
      [req.params.id]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Active key not found.' });
      return;
    }
    res.json({ success: true, key: rows[0] });
  } catch (error: any) {
    res.status(503).json({ error: error.message || 'Unable to revoke key.' });
  }
});

router.patch('/admin/licenses/:institutionId/:action', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!requireLicenseAdmin(req, res)) return;
  const action = String(req.params.action || '').toLowerCase();
  const status = action === 'suspend' ? 'SUSPENDED' : action === 'revoke' ? 'REVOKED' : action === 'reactivate' ? 'ACTIVE' : null;
  if (!status) {
    res.status(400).json({ error: 'Supported actions are suspend, revoke, and reactivate.' });
    return;
  }
  try {
    await ensureLicenseSchema();
    const rows = action === 'reactivate'
      ? await db.query(
          `UPDATE teqverse_institution_licenses SET status = 'ACTIVE', updated_at = NOW()
            WHERE institution_id = $1 AND status = 'SUSPENDED' AND (expires_at IS NULL OR expires_at > NOW())
            RETURNING institution_id, license_id, plan, status, expires_at`,
          [req.params.institutionId]
        )
      : await db.query(
          `UPDATE teqverse_institution_licenses SET status = $1, updated_at = NOW()
            WHERE institution_id = $2 RETURNING institution_id, license_id, plan, status, expires_at`,
          [status, req.params.institutionId]
        );
    if (!rows.length) {
      res.status(404).json({ error: 'Institution license not found.' });
      return;
    }
    res.json({ success: true, license: rows[0] });
  } catch (error: any) {
    res.status(503).json({ error: error.message || 'Unable to update institution license.' });
  }
});

export default router;
