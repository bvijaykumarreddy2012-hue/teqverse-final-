import { db } from '../db/connection';

type PushSendResult = {
  status: 'SENT' | 'NO_DEVICE' | 'NOT_CONFIGURED' | 'FAILED' | 'SKIPPED';
  sentCount: number;
  failedCount: number;
  message?: string;
};

let firebaseAdminPromise: Promise<any | null> | null = null;

function parseServiceAccount(): any | null {
  const raw =
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT ||
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
    '';

  if (raw.trim()) {
    try {
      const decoded = raw.trim().startsWith('base64:')
        ? Buffer.from(raw.trim().slice(7), 'base64').toString('utf8')
        : raw.trim();
      const serviceAccount = JSON.parse(decoded);
      if (serviceAccount.private_key) {
        serviceAccount.private_key = String(serviceAccount.private_key).replace(/\\n/g, '\n');
      }
      return serviceAccount;
    } catch (error: any) {
      console.warn('[PushNotifications] Firebase service-account JSON is invalid:', error.message);
      return null;
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n')
    };
  }

  return null;
}

async function getFirebaseAdmin(): Promise<any | null> {
  if (firebaseAdminPromise) return firebaseAdminPromise;

  firebaseAdminPromise = (async () => {
    const serviceAccount = parseServiceAccount();
    if (!serviceAccount) return null;

    try {
      const imported: any = await import('firebase-admin');
      const admin = imported.default || imported;
      const appName = 'teqverse-erp-push';
      let app = Array.isArray(admin.apps)
        ? admin.apps.find((candidate: any) => candidate.name === appName)
        : null;

      if (!app) {
        app = admin.initializeApp(
          {
            credential: admin.credential.cert(serviceAccount),
            projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID
          },
          appName
        );
      }
      return { admin, app };
    } catch (error: any) {
      firebaseAdminPromise = null;
      console.warn('[PushNotifications] Firebase Admin initialization failed:', error.message);
      return null;
    }
  })();

  return firebaseAdminPromise;
}

const SENSITIVE_PUSH_CATEGORIES = new Set([
  'FEES',
  'SALARY',
  'PAYROLL',
  'MEDICAL',
  'HEALTH',
  'PARENT_ACCOUNT',
  'PASSWORD',
  'SECURITY'
]);

const ALLOWED_FCM_DATA_KEYS = new Set([
  'notificationId',
  'category',
  'route',
  'module',
  'entityId',
  'meetingId',
  'inviteToken',
  'actionUrl',
  'targetTab'
]);

export function sanitizePushContent(params: {
  title: string;
  body: string;
  category: string;
}): { title: string; body: string } {
  const cat = String(params.category || 'GENERAL').trim().toUpperCase();
  const safeTitle = String(params.title || 'TEQVERSE Notification').slice(0, 120);

  // Never expose financial amounts, salary figures, phone numbers, emails, Aadhaar/ID numbers,
  // or medical details in insecure lock-screen push payloads.
  if (SENSITIVE_PUSH_CATEGORIES.has(cat)) {
    const labelMap: Record<string, string> = {
      FEES: 'You have a new fee update. Open TEQVERSE to view details.',
      SALARY: 'Your payroll statement has been updated. Open TEQVERSE to view securely.',
      PAYROLL: 'Your payroll statement has been updated. Open TEQVERSE to view securely.',
      MEDICAL: 'A student health update has been posted. Open TEQVERSE to view securely.',
      HEALTH: 'A student health update has been posted. Open TEQVERSE to view securely.',
      PARENT_ACCOUNT: 'Your parent portal account has an update. Open TEQVERSE to continue.',
      SECURITY: 'A security alert requires your review in TEQVERSE.'
    };
    return {
      title: safeTitle,
      body: labelMap[cat] || 'You have a new notification. Open TEQVERSE to view details.'
    };
  }

  let safeBody = String(params.body || '').slice(0, 220);
  // Redact phone numbers, email addresses, currency figures, and 10+ digit IDs from push text
  safeBody = safeBody
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[protected]')
    .replace(/(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?/gi, '[amount]')
    .replace(/\b(?:\+?\d[\d\s-]{8,}\d)\b/g, '[protected]');

  return { title: safeTitle, body: safeBody || 'Open TEQVERSE to view details.' };
}

function toFcmData(dataPayload: any, notification: {
  id: string;
  category: string;
  actionUrl?: string;
}): Record<string, string> {
  const source = dataPayload && typeof dataPayload === 'object' ? dataPayload : {};
  const data: Record<string, string> = {
    notificationId: notification.id,
    category: notification.category,
    route: 'notifications'
  };

  for (const [key, value] of Object.entries(source)) {
    if (!ALLOWED_FCM_DATA_KEYS.has(key)) continue;
    if (value === null || value === undefined) continue;
    data[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }

  if (notification.actionUrl) {
    data.actionUrl = notification.actionUrl;
  }
  if (source.meetingId) {
    data.route = 'meetings';
  }
  return data;
}

/**
 * Sends an already-persisted in-app notification to every active device
 * registered by the recipient. In-app delivery remains authoritative: missing
 * FCM credentials or devices never prevents the notification from appearing
 * in the web/APK notification bell.
 */
export async function sendPushNotificationToUser(params: {
  institutionId: string;
  recipientUserId: string;
  notificationId: string;
  title: string;
  body: string;
  category: string;
  priority?: string;
  dataPayload?: any;
  actionUrl?: string;
}): Promise<PushSendResult> {
  if (db.engine !== 'PostgreSQL') {
    return { status: 'SKIPPED', sentCount: 0, failedCount: 0, message: 'Native push requires the cloud database.' };
  }

  let tokens: Array<{ id: string; device_token: string }> = [];
  try {
    tokens = await db.query(
      `SELECT id, device_token
       FROM device_tokens
       WHERE institution_id = $1 AND user_id = $2 AND is_active = TRUE
       ORDER BY last_seen_at DESC`,
      [params.institutionId, params.recipientUserId]
    );
  } catch (error: any) {
    console.warn('[PushNotifications] Unable to load recipient device tokens:', error.message);
    return { status: 'FAILED', sentCount: 0, failedCount: 0, message: 'Device tokens could not be loaded.' };
  }

  if (tokens.length === 0) {
    return { status: 'NO_DEVICE', sentCount: 0, failedCount: 0, message: 'No registered push device for this user.' };
  }

  const firebase = await getFirebaseAdmin();
  if (!firebase) {
    return { status: 'NOT_CONFIGURED', sentCount: 0, failedCount: 0, message: 'Firebase Admin credentials are not configured.' };
  }

  try {
    const messaging = firebase.admin.messaging(firebase.app);
    const sanitizedPush = sanitizePushContent({
      title: params.title,
      body: params.body,
      category: params.category
    });
    const response = await messaging.sendEachForMulticast({
      tokens: tokens.map(row => row.device_token),
      notification: {
        title: sanitizedPush.title,
        body: sanitizedPush.body
      },
      data: toFcmData(
        params.dataPayload,
        {
          id: params.notificationId,
          category: params.category,
          actionUrl: params.actionUrl
        }
      ),
      android: {
        priority: params.priority === 'HIGH' || params.priority === 'URGENT' ? 'high' : 'normal',
        notification: {
          sound: 'default',
          clickAction: 'FCM_PLUGIN_ACTIVITY'
        }
      }
    });

    const invalidTokenIds: string[] = [];
    response.responses.forEach((result: any, index: number) => {
      const errorCode = result.error?.code || '';
      if (
        errorCode.includes('registration-token-not-registered') ||
        errorCode.includes('invalid-registration-token')
      ) {
        invalidTokenIds.push(tokens[index].id);
      }
    });

    if (invalidTokenIds.length > 0) {
      await db.query(
        'UPDATE device_tokens SET is_active = FALSE WHERE institution_id = $1 AND id = ANY($2::text[])',
        [params.institutionId, invalidTokenIds]
      );
    }

    const sentCount = Number(response.successCount || 0);
    const failedCount = Number(response.failureCount || 0);
    return {
      status: sentCount > 0 ? 'SENT' : 'FAILED',
      sentCount,
      failedCount,
      message: failedCount > 0 ? 'Some registered devices did not accept the push.' : 'Push delivered to registered devices.'
    };
  } catch (error: any) {
    console.warn('[PushNotifications] FCM send failed:', error.message);
    return { status: 'FAILED', sentCount: 0, failedCount: tokens.length, message: error.message };
  }
}
