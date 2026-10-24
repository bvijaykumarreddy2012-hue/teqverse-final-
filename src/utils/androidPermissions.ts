/**
 * TEQVERSE ERP — Android APK & Browser Runtime Permissions Manager
 * Requests Camera, Microphone, Media/Storage, and Notification permissions
 * so Android WebView / Capacitor prompts the user to "Allow" access for
 * document uploads, OCR scanning, and live video/audio meetings.
 */

export interface AppPermissionStatus {
  camera: 'granted' | 'denied' | 'prompt';
  microphone: 'granted' | 'denied' | 'prompt';
  notifications: 'granted' | 'denied' | 'prompt';
  storage: 'granted' | 'prompt';
}

const PERM_STORAGE_KEY = 'teqverse_permissions_prompted_v1';

export async function checkAppPermissions(): Promise<AppPermissionStatus> {
  const status: AppPermissionStatus = {
    camera: 'prompt',
    microphone: 'prompt',
    notifications: 'prompt',
    storage: 'granted'
  };

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return status;
  }

  try {
    if ('Notification' in window) {
      status.notifications =
        Notification.permission === 'default' ? 'prompt' : Notification.permission;
    }
  } catch {}

  try {
    if (navigator.permissions && navigator.permissions.query) {
      const cam = await navigator.permissions.query({ name: 'camera' as PermissionName });
      status.camera = cam.state;
      const mic = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      status.microphone = mic.state;
    }
  } catch {}

  return status;
}

/**
 * Triggers native OS / WebView permission dialogs for Camera, Microphone,
 * Notifications, and Persistent Storage. Immediately releases media tracks
 * after permission is granted so the camera indicator turns off until needed.
 */
export async function requestAllAppPermissions(options?: {
  camera?: boolean;
  microphone?: boolean;
  notifications?: boolean;
}): Promise<AppPermissionStatus> {
  const wantCamera = options?.camera ?? true;
  const wantMic = options?.microphone ?? true;
  const wantNotifications = options?.notifications ?? true;

  if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
    // 1. Request Camera & Microphone access (triggers Android native Allow dialog)
    if ((wantCamera || wantMic) && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: wantCamera,
          audio: wantMic
        });
        stream.getTracks().forEach(track => track.stop());
      } catch {
        // Fallback: try camera and audio individually if combined request failed
        if (wantCamera) {
          try {
            const vStream = await navigator.mediaDevices.getUserMedia({ video: true });
            vStream.getTracks().forEach(t => t.stop());
          } catch {}
        }
        if (wantMic) {
          try {
            const aStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            aStream.getTracks().forEach(t => t.stop());
          } catch {}
        }
      }
    }

    // 2. Request Push / Local Notifications permission
    if (wantNotifications && 'Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {}
    }

    // 3. Request Persistent Storage for offline vault & documents
    try {
      if (navigator.storage && navigator.storage.persist) {
        await navigator.storage.persist();
      }
    } catch {}

    try {
      localStorage.setItem(PERM_STORAGE_KEY, 'true');
    } catch {}
  }

  return checkAppPermissions();
}

export function hasPromptedPermissionsOnce(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(PERM_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}
