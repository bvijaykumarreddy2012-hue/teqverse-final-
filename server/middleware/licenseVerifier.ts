import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth';
import { db } from '../db/connection';
import { getOrCreateInstitutionTrial, serializeInstitutionLicense } from '../services/licenseAuthority';

export interface LicenseVerifiedRequest extends AuthenticatedRequest {
  licensePayload?: any;
  licenseStatus?: 'Active' | 'Trial' | 'Expired' | 'Suspended' | 'Invalid';
}

/**
 * Central, fail-closed license gate for authenticated ERP API requests.
 * Activation secrets are never accepted by this middleware and are never embedded in clients.
 */
export async function licenseVerifier(
  req: LicenseVerifiedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user?.institutionId) {
    res.status(401).json({ error: 'Authentication is required before license verification.', code: 'AUTH_REQUIRED' });
    return;
  }

  // Development/offline desktop builds may use local persistence. Production must use PostgreSQL.
  if (db.engine !== 'PostgreSQL') {
    if (process.env.NODE_ENV === 'production') {
      res.status(503).json({ error: 'Central license authority requires PostgreSQL.', code: 'LICENSE_AUTHORITY_UNAVAILABLE' });
      return;
    }
    next();
    return;
  }

  try {
    const row = await getOrCreateInstitutionTrial(req.user.institutionId);
    const license = serializeInstitutionLicense(row);
    req.licensePayload = license;
    req.licenseStatus = license.status;

    if (license.status === 'Suspended') {
      res.status(403).json({
        error: 'This institution license has been suspended by TEQVERSE. Contact support.',
        code: 'LICENSE_SUSPENDED',
        license
      });
      return;
    }
    if (license.status === 'Expired' || license.status === 'Invalid') {
      res.status(402).json({
        error: 'The institution trial or paid license has expired. Activate a valid TEQVERSE plan to continue.',
        code: 'LICENSE_EXPIRED',
        license
      });
      return;
    }
    next();
  } catch (error: any) {
    res.status(503).json({
      error: error?.message || 'Central license verification is temporarily unavailable.',
      code: 'LICENSE_VERIFICATION_UNAVAILABLE'
    });
  }
}

export default licenseVerifier;
