import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { PushNotifications } from '@capacitor/push-notifications';
import { App } from '@capacitor/app';

export type HardwarePermissionType = 'camera' | 'microphone' | 'location' | 'notifications' | 'storage';

export type PermissionState = 'granted' | 'denied' | 'prompt' | 'permanently_denied' | 'unsupported';

export interface PermissionCheckResult {
  permission: HardwarePermissionType;
  state: PermissionState;
  canAskAgain: boolean;
  message?: string;
}

export function isNativeAndroidPlatform(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform());
}

export class AndroidPermissionService {
  private static instance: AndroidPermissionService;

  public static getInstance(): AndroidPermissionService {
    if (!AndroidPermissionService.instance) {
      AndroidPermissionService.instance = new AndroidPermissionService();
    }
    return AndroidPermissionService.instance;
  }

  /**
   * Check current status for a hardware feature permission
   */
  public async checkPermission(type: HardwarePermissionType): Promise<PermissionCheckResult> {
    const isNative = isNativeAndroidPlatform();

    try {
      if (type === 'camera') {
        if (isNative) {
          const res = await Camera.checkPermissions();
          console.log('[Permissions] Camera.checkPermissions status:', JSON.stringify(res));
          
          const cameraState = res.camera;
          // Capacitor 6+ mapping:
          // 'granted' -> OK
          // 'denied' -> User permanently blocked (open settings)
          // 'prompt' / 'prompt-with-rationale' -> Ask again
          
          if (cameraState === 'granted') {
            return { permission: 'camera', state: 'granted', canAskAgain: true };
          } else if (cameraState === 'denied') {
            return { permission: 'camera', state: 'permanently_denied', canAskAgain: false };
          } else {
            return { permission: 'camera', state: 'prompt', canAskAgain: true };
          }
        } else if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          if (navigator.permissions?.query) {
            try {
              const status = await navigator.permissions.query({ name: 'camera' as any });
              return {
                permission: 'camera',
                state: status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt',
                canAskAgain: status.state !== 'denied'
              };
            } catch {
              return { permission: 'camera', state: 'prompt', canAskAgain: true };
            }
          }
          return { permission: 'camera', state: 'prompt', canAskAgain: true };
        }
        return { permission: 'camera', state: 'unsupported', canAskAgain: false, message: 'Camera hardware not available on this device' };
      }

      if (type === 'location') {
        if (isNative) {
          const res = await Geolocation.checkPermissions();
          const locState = res.location;
          if (locState === 'granted') {
            return { permission: 'location', state: 'granted', canAskAgain: true };
          } else if (locState === 'denied') {
            return { permission: 'location', state: 'permanently_denied', canAskAgain: false };
          } else {
            return { permission: 'location', state: 'prompt', canAskAgain: true };
          }
        } else if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
          if (navigator.permissions?.query) {
            try {
              const status = await navigator.permissions.query({ name: 'geolocation' });
              return {
                permission: 'location',
                state: status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt',
                canAskAgain: status.state !== 'denied'
              };
            } catch {
              return { permission: 'location', state: 'prompt', canAskAgain: true };
            }
          }
          return { permission: 'location', state: 'prompt', canAskAgain: true };
        }
        return { permission: 'location', state: 'unsupported', canAskAgain: false, message: 'Location services not supported on this device' };
      }

      if (type === 'notifications') {
        if (isNative) {
          const res = await PushNotifications.checkPermissions();
          if (res.receive === 'granted') {
            return { permission: 'notifications', state: 'granted', canAskAgain: true };
          } else if (res.receive === 'denied') {
            return { permission: 'notifications', state: 'permanently_denied', canAskAgain: false };
          } else {
            return { permission: 'notifications', state: 'prompt', canAskAgain: true };
          }
        } else if (typeof window !== 'undefined' && 'Notification' in window) {
          const state = Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'prompt';
          return { permission: 'notifications', state, canAskAgain: state !== 'denied' };
        }
        return { permission: 'notifications', state: 'unsupported', canAskAgain: false, message: 'Web Notifications API not available' };
      }

      if (type === 'microphone') {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          if (navigator.permissions?.query) {
            try {
              const status = await navigator.permissions.query({ name: 'microphone' as any });
              return {
                permission: 'microphone',
                state: status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt',
                canAskAgain: status.state !== 'denied'
              };
            } catch {
              return { permission: 'microphone', state: 'prompt', canAskAgain: true };
            }
          }
          return { permission: 'microphone', state: 'prompt', canAskAgain: true };
        }
        return { permission: 'microphone', state: 'unsupported', canAskAgain: false, message: 'Microphone hardware not available' };
      }

      if (type === 'storage') {
        // Android SAF (Storage Access Framework) file input works without broad storage permissions
        return { permission: 'storage', state: 'granted', canAskAgain: true };
      }
    } catch (e: any) {
      console.warn(`[Permissions] Check error for ${type}:`, e.message);
    }

    return { permission: type, state: 'prompt', canAskAgain: true };
  }

  /**
   * Request permission for a feature
   */
  public async requestPermission(type: HardwarePermissionType): Promise<PermissionCheckResult> {
    const isNative = isNativeAndroidPlatform();
    console.log(`[Permissions] Requesting ${type} permission (Native: ${isNative})`);

    try {
      if (type === 'camera') {
        if (isNative) {
          // Explicitly request both camera and photos for OCR workflows
          const res = await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
          console.log('[Permissions] Camera.requestPermissions result:', JSON.stringify(res));
          
          const isCameraGranted = res.camera === 'granted';
          const isPhotosGranted = res.photos === 'granted';
          
          if (isCameraGranted) {
            return { permission: 'camera', state: 'granted', canAskAgain: true };
          } else if (res.camera === 'denied' || res.camera === 'prompt-with-rationale') {
            // If it's denied, check if we can still ask (prompt-with-rationale) or if it's fixed
            const state = res.camera === 'denied' ? 'permanently_denied' : 'denied';
            return { permission: 'camera', state, canAskAgain: res.camera !== 'denied' };
          }
          return { permission: 'camera', state: 'denied', canAskAgain: true };
        } else if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            stream.getTracks().forEach(track => track.stop());
            return { permission: 'camera', state: 'granted', canAskAgain: true };
          } catch (err: any) {
            console.warn('[Permissions] Web Camera request failed:', err.name, err.message);
            const state = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' ? 'denied' : 'unsupported';
            return { permission: 'camera', state, canAskAgain: false, message: err.message };
          }
        }
      }

      if (type === 'location') {
        if (isNative) {
          const res = await Geolocation.requestPermissions({ permissions: ['location'] });
          const state = res.location === 'granted' ? 'granted' : 'permanently_denied';
          return { permission: 'location', state, canAskAgain: state === 'granted' };
        } else if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
          return new Promise(resolve => {
            navigator.geolocation.getCurrentPosition(
              () => resolve({ permission: 'location', state: 'granted', canAskAgain: true }),
              err => {
                const state = err.code === err.PERMISSION_DENIED ? 'denied' : 'unsupported';
                resolve({ permission: 'location', state, canAskAgain: false, message: err.message });
              },
              { timeout: 10000, enableHighAccuracy: true }
            );
          });
        }
      }

      if (type === 'notifications') {
        if (isNative) {
          const res = await PushNotifications.requestPermissions();
          const state = res.receive === 'granted' ? 'granted' : 'permanently_denied';
          return { permission: 'notifications', state, canAskAgain: state === 'granted' };
        } else if (typeof window !== 'undefined' && 'Notification' in window) {
          const res = await Notification.requestPermission();
          const state = res === 'granted' ? 'granted' : 'denied';
          return { permission: 'notifications', state, canAskAgain: state === 'granted' };
        }
      }

      if (type === 'microphone') {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(track => track.stop());
            return { permission: 'microphone', state: 'granted', canAskAgain: true };
          } catch (err: any) {
            const state = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' ? 'denied' : 'unsupported';
            return { permission: 'microphone', state, canAskAgain: false, message: err.message };
          }
        }
      }

      if (type === 'storage') {
        return { permission: 'storage', state: 'granted', canAskAgain: true };
      }
    } catch (e: any) {
      console.warn(`[Permissions] Request error for ${type}:`, e.message);
      return { permission: type, state: 'denied', canAskAgain: false, message: e.message };
    }

    return { permission: type, state: 'denied', canAskAgain: false };
  }

  /**
   * Open Android App Settings if permission is permanently denied
   */
  public async openAppSettings(): Promise<void> {
    if (isNativeAndroidPlatform()) {
      try {
        // Use Capacitor App plugin or native intent fallback if available
        await (App as any).openAppSettings?.();
      } catch (e) {
        console.warn('[Permissions] Failed to open app settings:', e);
      }
    } else {
      alert('Permission was blocked. Please enable permission in your browser or device settings.');
    }
  }
}

export const androidPermissionService = AndroidPermissionService.getInstance();
