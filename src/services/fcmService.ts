import { PushNotifications } from '@capacitor/push-notifications';
import { apiClient } from './apiClient';

/**
 * Native Firebase Cloud Messaging is optional for side-loaded builds.
 *
 * The Capacitor PushNotifications.register() native method calls
 * FirebaseMessaging.getInstance(). If the Android build has no configured
 * FirebaseApp (for example, no android/app/google-services.json was present
 * when Gradle built the APK), that call throws an IllegalStateException on a
 * native Capacitor thread and can terminate the whole app.
 *
 * Opt in only for builds that include a valid Firebase Android configuration:
 * set VITE_FIREBASE_MESSAGING_ENABLED=true at Vite build time.
 * Default is deliberately OFF so login/core ERP modules remain usable without
 * FCM configuration. This does not disable login or cloud API access.
 */
const isFirebaseMessagingEnabled =
  String((import.meta as any).env?.VITE_FIREBASE_MESSAGING_ENABLED ?? '')
    .trim()
    .toLowerCase() === 'true';

export class FcmService {
  private static instance: FcmService;
  private isInitialized = false;
  private deviceToken: string | null = null;

  public static getInstance(): FcmService {
    if (!FcmService.instance) {
      FcmService.instance = new FcmService();
    }
    return FcmService.instance;
  }

  private async registerDeviceTokenForCurrentUser(token: string): Promise<void> {
    const normalizedToken = String(token || '').trim();
    if (!normalizedToken) return;
    this.deviceToken = normalizedToken;
    if (!apiClient.getToken()) return;

    await apiClient.post('/api/v1/notifications/device-token', {
      token: normalizedToken,
      platform: 'android',
      appId: 'in.teqverse.erp'
    });
  }

  /**
   * Called before logout while the current user's API session is still valid.
   * The token is retained in memory so the next account signed in on this
   * physical device can safely claim it during initialize().
   */
  public async deactivateCurrentDevice(): Promise<void> {
    if (!this.deviceToken || !apiClient.getToken()) return;
    await apiClient.post('/api/v1/notifications/device-token', {
      token: this.deviceToken,
      platform: 'android',
      appId: 'in.teqverse.erp',
      action: 'unregister'
    });
  }

  public async initialize(): Promise<void> {
    try {
      const isCapacitor =
        typeof window !== 'undefined' &&
        Boolean((window as any).Capacitor?.isNativePlatform?.());

      if (!isCapacitor) {
        console.log('[FCM] Web browser environment detected; native push notifications bypassed.');
        return;
      }

      if (!isFirebaseMessagingEnabled) {
        this.isInitialized = true;
        console.info(
          '[FCM] Skipped native push registration because VITE_FIREBASE_MESSAGING_ENABLED is not true. Login and core ERP features remain enabled.'
        );
        return;
      }

      // Re-register the cached physical-device token after account switches.
      // The server transfers its active ownership to the account in the current session.
      if (this.isInitialized) {
        if (this.deviceToken) {
          try {
            await this.registerDeviceTokenForCurrentUser(this.deviceToken);
          } catch (e) {
            console.warn('[FCM] Device token refresh for current account failed:', e);
          }
        }
        return;
      }

      const permStatus = await PushNotifications.requestPermissions();
      if (permStatus.receive !== 'granted') {
        console.warn('[FCM] Push notification permission not granted by user.');
        return;
      }

      // Attach listeners before calling the native register method.
      await PushNotifications.addListener('registration', async (token) => {
        const masked = token.value ? `${token.value.slice(0, 8)}...` : 'undefined';
        console.log('[FCM] Device push registration token received:', masked);
        try {
          await this.registerDeviceTokenForCurrentUser(token.value);
        } catch (e) {
          console.warn('[FCM] Failed to register device token with backend:', e);
        }
      });

      await PushNotifications.addListener('registrationError', (error: any) => {
        console.error('[FCM] Push registration error:', error?.error || error);
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        console.log('[FCM] Push notification received in foreground:', notification.title);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_notification_received'));
        }
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
        console.log('[FCM] Push notification action performed:', notification.notification?.title);
        const data = notification.notification.data || {};
        if (typeof window === 'undefined') return;

        if (data.meetingId && data.inviteToken) {
          const inviteUrl = String(data.inviteUrl || data.actionUrl || '');
          if (inviteUrl) {
            try {
              const target = new URL(inviteUrl, window.location.origin);
              if (target.origin === window.location.origin) {
                window.history.replaceState({}, '', `${target.pathname}${target.search}${target.hash}`);
              }
            } catch {}
          }
          window.dispatchEvent(new CustomEvent('teqverse_navigate', { detail: { route: 'meetings' } }));
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('teqverse_open_meeting_invite', {
              detail: {
                meetingId: data.meetingId,
                inviteToken: data.inviteToken,
                inviteUrl
              }
            }));
          }, 220);
          return;
        }

        if (data.actionUrl) {
          try {
            const target = new URL(data.actionUrl, window.location.origin);
            if (target.origin === window.location.origin) {
              window.history.replaceState({}, '', `${target.pathname}${target.search}${target.hash}`);
            }
          } catch {}
        }
        if (data?.route) {
          window.dispatchEvent(new CustomEvent('teqverse_navigate', { detail: { route: data.route } }));
        }
        window.dispatchEvent(new CustomEvent('teqverse_notification_received'));
      });

      // This is called only in builds explicitly configured with Firebase.
      await PushNotifications.register();

      this.isInitialized = true;
      console.log('[FCM] Native push notifications initialized successfully.');
    } catch (e) {
      // FCM is auxiliary; never block login/core ERP if notification setup fails.
      console.warn('[FCM] Initialization notice (non-fatal):', e);
    }
  }
}

export const fcmService = FcmService.getInstance();
