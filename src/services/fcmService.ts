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

  public static getInstance(): FcmService {
    if (!FcmService.instance) {
      FcmService.instance = new FcmService();
    }
    return FcmService.instance;
  }

  public async initialize(): Promise<void> {
    if (this.isInitialized) return;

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
          await apiClient.post('/api/v1/notifications/device-token', {
            token: token.value,
            platform: 'android',
            appId: 'in.teqverse.erp'
          });
        } catch (e) {
          console.warn('[FCM] Failed to register device token with backend:', e);
        }
      });

      await PushNotifications.addListener('registrationError', (error: any) => {
        console.error('[FCM] Push registration error:', error?.error || error);
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        console.log('[FCM] Push notification received in foreground:', notification.title);
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
        console.log('[FCM] Push notification action performed:', notification.notification?.title);
        const data = notification.notification.data;
        if (data?.route && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_navigate', { detail: { route: data.route } }));
        }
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
