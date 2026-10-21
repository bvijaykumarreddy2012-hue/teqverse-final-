import { PushNotifications } from '@capacitor/push-notifications';
import { apiClient } from './apiClient';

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
      const isCapacitor = typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform();
      if (!isCapacitor) {
        console.log('[FCM] Web browser environment detected; native push notifications bypassed.');
        return;
      }

      const permStatus = await PushNotifications.requestPermissions();
      if (permStatus.receive !== 'granted') {
        console.warn('[FCM] Push notification permission not granted by user.');
        return;
      }

      // 1. Register all required listeners BEFORE calling PushNotifications.register()
      PushNotifications.addListener('registration', async (token) => {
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

      PushNotifications.addListener('registrationError', (error: any) => {
        console.error('[FCM] Push registration error: ', error.error);
      });

      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        console.log('[FCM] Push notification received in foreground:', notification.title);
      });

      PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
        console.log('[FCM] Push notification action performed:', notification.notification?.title);
        const data = notification.notification.data;
        if (data?.route && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_navigate', { detail: { route: data.route } }));
        }
      });

      // 2. Call register after listeners are attached
      await PushNotifications.register();

      this.isInitialized = true;
      console.log('[FCM] Native push notifications initialized successfully.');
    } catch (e) {
      console.warn('[FCM] Initialization notice:', e);
    }
  }
}

export const fcmService = FcmService.getInstance();
