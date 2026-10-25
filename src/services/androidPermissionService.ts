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
  code?: string;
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

  public async checkPermission(type: HardwarePermissionType): Promise<PermissionCheckResult> {
    const isNative = isNativeAndroidPlatform();
    console.log(`[Permissions] checkPermission(${type}) - Native: ${isNative}`);

    try {
      if (type === 'camera') {
        if (isNative) {
          const res = await Camera.checkPermissions();
          const cameraState = res.camera;
          if (cameraState === 'granted') return { permission: 'camera', state: 'granted', canAskAgain: true, code: 'OK_GRANTED' };
          if (cameraState === 'denied') return { permission: 'camera', state: 'permanently_denied', canAskAgain: false, code: 'ERR_CAM_DENIED' };
          return { permission: 'camera', state: 'prompt', canAskAgain: true, code: 'OK_PROMPT' };
        }
      }
      // Re-add other permission checks for location, notifications, microphone, storage ...
      return { permission: type, state: 'prompt', canAskAgain: true, code: 'OK_DEFAULT' };
    } catch (e: any) {
      return { permission: type, state: 'unsupported', canAskAgain: true, code: 'ERR_CHECK_EXCEPTION', message: e?.message };
    }
  }

  public async requestPermission(type: HardwarePermissionType): Promise<PermissionCheckResult> {
    const isNative = isNativeAndroidPlatform();
    try {
      if (type === 'camera') {
        if (isNative) {
          try {
            const res = await Camera.requestPermissions({ permissions: ['camera'] });
            if (res.camera === 'granted') return { permission: 'camera', state: 'granted', canAskAgain: true, code: 'OK_GRANTED' };
            if (res.camera === 'denied') return { permission: 'camera', state: 'permanently_denied', canAskAgain: false, code: 'ERR_CAM_DENIED', message: 'Camera permission denied.' };
            return { permission: 'camera', state: 'prompt', canAskAgain: true, code: 'OK_PROMPT' };
          } catch (reqErr: any) {
            return { permission: 'camera', state: 'denied', canAskAgain: true, code: 'ERR_CAM_BRIDGE_EXCEPTION', message: `Bridge Error: ${reqErr?.message || String(reqErr)}` };
          }
        }
      }
      return { permission: type, state: 'denied', canAskAgain: true, code: 'ERR_UNKNOWN_TYPE' };
    } catch (e: any) {
      return { permission: type, state: 'denied', canAskAgain: true, code: 'ERR_REQUEST_EXCEPTION', message: e?.message };
    }
  }

  public async openAppSettings(): Promise<void> {
    if (isNativeAndroidPlatform()) {
      try {
        if (App && typeof App.openAppSettings === 'function') {
          await App.openAppSettings();
          return;
        }
        throw new Error('App.openAppSettings not available.');
      } catch (e: any) {
        throw new Error(`ERR_SETTINGS_FAILED: ${e?.message}`);
      }
    }
  }
}

export const androidPermissionService = AndroidPermissionService.getInstance();
