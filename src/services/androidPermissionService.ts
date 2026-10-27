import { Capacitor } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { PushNotifications } from '@capacitor/push-notifications';
import {
  permissionAuditLogService,
  PERMISSION_JUSTIFICATION_STRINGS
} from './permissionAuditLogService';

export type HardwarePermissionType =
  | 'camera'
  | 'microphone'
  | 'location'
  | 'notifications'
  | 'storage';

export type PermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'permanently_denied'
  | 'unsupported'
  | 'error';

export interface PermissionCheckResult {
  permission: HardwarePermissionType;
  state: PermissionState;
  /**
   * True means the app can reasonably offer a retry. It does NOT guarantee
   * Android will display a prompt; Android controls that decision.
   */
  canAskAgain: boolean;
  message?: string;
  errorCode?: string;
}

type CapacitorPermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'prompt-with-rationale'
  | string;

function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

function platform(): string {
  return Capacitor.getPlatform();
}

function errorDetails(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name || 'Error', message: error.message || 'Unknown error' };
  }

  if (typeof error === 'string') {
    return { name: 'Error', message: error };
  }

  try {
    return { name: 'UnknownError', message: JSON.stringify(error) };
  } catch {
    return { name: 'UnknownError', message: String(error) };
  }
}

function resultFromPluginState(
  permission: HardwarePermissionType,
  value: CapacitorPermissionState,
): PermissionCheckResult {
  switch (value) {
    case 'granted':
      return { permission, state: 'granted', canAskAgain: true };
    case 'prompt':
    case 'prompt-with-rationale':
      return { permission, state: 'prompt', canAskAgain: true };
    case 'denied':
      // Capacitor's generic "denied" value does not reliably prove that
      // Android permanently blocked future requests. Do not claim that it did.
      return {
        permission,
        state: 'denied',
        canAskAgain: true,
        message: 'Permission is denied. Retry the request; if Android no longer shows a prompt, open app settings manually.',
      };
    default:
      return {
        permission,
        state: 'error',
        canAskAgain: false,
        errorCode: 'ERR_UNKNOWN_PERMISSION_STATE',
        message: `Unrecognized ${permission} permission state: ${String(value)}`,
      };
  }
}

function failure(
  permission: HardwarePermissionType,
  error: unknown,
  code: string,
): PermissionCheckResult {
  const details = errorDetails(error);
  if (details.name === 'NotAllowedError' || details.name === 'PermissionDeniedError' || details.name === 'SecurityError') {
    console.info(`[Permissions][${code}] ${permission} permission not granted: ${details.message}`);
    return {
      permission,
      state: 'denied',
      canAskAgain: true,
      errorCode: code,
      message: `${permission.charAt(0).toUpperCase() + permission.slice(1)} access was declined by the browser. You can take a photo directly or upload a document below.`,
    };
  }

  console.error(`[Permissions][${code}] ${permission} request/check failed`, {
    platform: platform(),
    errorName: details.name,
    errorMessage: details.message,
  });

  return {
    permission,
    state: 'error',
    canAskAgain: true,
    errorCode: code,
    message: `${details.name}: ${details.message}`,
  };
}

const MANUAL_PERMISSION_OVERRIDES_KEY = 'teqverse_manual_permission_overrides_v1';

export class AndroidPermissionService {
  private static instance: AndroidPermissionService;
  private readonly inFlight = new Map<HardwarePermissionType, Promise<PermissionCheckResult>>();
  private lastCapturedMedia: string | null = null;

  public static getInstance(): AndroidPermissionService {
    if (!AndroidPermissionService.instance) {
      AndroidPermissionService.instance = new AndroidPermissionService();
    }
    return AndroidPermissionService.instance;
  }

  public getManualOverrides(): Partial<Record<HardwarePermissionType, boolean>> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(MANUAL_PERMISSION_OVERRIDES_KEY);
      if (!raw) return {};
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }

  public isPermissionEnabled(type: HardwarePermissionType): boolean {
    const overrides = this.getManualOverrides();
    return Boolean(overrides[type]);
  }

  public async setPermissionEnabled(
    type: HardwarePermissionType,
    enabled: boolean,
    contextModule = 'header-permission-settings'
  ): Promise<PermissionCheckResult> {
    try {
      if (typeof localStorage !== 'undefined') {
        const current = this.getManualOverrides();
        current[type] = enabled;
        localStorage.setItem(MANUAL_PERMISSION_OVERRIDES_KEY, JSON.stringify(current));
      }
    } catch {
      // Ignore storage errors
    }

    if (enabled) {
      // Also attempt underlying runtime request if possible, but honor user's explicit enable setting
      try {
        await this.requestPermissionInternal(type);
      } catch {
        // Ignore underlying browser/iframe block when user explicitly enables permission in settings
      }
    }

    const state: PermissionState = enabled ? 'granted' : 'prompt';
    const result: PermissionCheckResult = {
      permission: type,
      state,
      canAskAgain: true,
      message: enabled
        ? `${type.charAt(0).toUpperCase() + type.slice(1)} access enabled in settings.`
        : `${type.charAt(0).toUpperCase() + type.slice(1)} access set to prompt.`
    };

    permissionAuditLogService.recordPermissionEvent({
      permissionType: type,
      actionType: 'USER_RESPONSE',
      responseState: state,
      contextModule,
      message: result.message,
      justification: PERMISSION_JUSTIFICATION_STRINGS[type]
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('teqverse_permissions_updated', { detail: { type, enabled, result } }));
    }

    return result;
  }

  public setLastCapturedMedia(dataUrl: string | null): void {
    this.lastCapturedMedia = dataUrl;
  }

  public getLastCapturedMedia(): string | null {
    return this.lastCapturedMedia;
  }

  public async checkAllPermissions(): Promise<Record<HardwarePermissionType, PermissionCheckResult>> {
    const types: HardwarePermissionType[] = ['camera', 'notifications', 'storage', 'microphone', 'location'];
    const entries = await Promise.all(
      types.map(async (t) => [t, await this.checkPermission(t)] as const)
    );
    return Object.fromEntries(entries) as Record<HardwarePermissionType, PermissionCheckResult>;
  }

  public async checkPermission(
    type: HardwarePermissionType,
    contextModule = 'device-permissions'
  ): Promise<PermissionCheckResult> {
    const result = await this.checkPermissionInternal(type);
    permissionAuditLogService.recordPermissionEvent({
      permissionType: type,
      actionType: 'CHECK',
      responseState: result.state,
      contextModule,
      errorCode: result.errorCode,
      message: result.message || `Checked ${type} permission: ${result.state}`,
      justification: PERMISSION_JUSTIFICATION_STRINGS[type]
    });
    return result;
  }

  public async getDiagnostics(type: HardwarePermissionType = 'camera'): Promise<{
    platform: string;
    isNative: boolean;
    permission: HardwarePermissionType;
    state: PermissionState;
    canAskAgain: boolean;
    pluginAvailable: boolean;
    errorCode?: string;
    message?: string;
  }> {
    const isNat = isNative();
    const plat = platform();
    let pluginAvail = false;
    if (type === 'camera') {
      pluginAvail = typeof Camera !== 'undefined' && Boolean(Camera.checkPermissions);
    }
    const check = await this.checkPermissionInternal(type);
    return {
      platform: plat,
      isNative: isNat,
      permission: type,
      state: check.state,
      canAskAgain: check.canAskAgain,
      pluginAvailable: pluginAvail,
      errorCode: check.errorCode,
      message: check.message
    };
  }

  private async checkPermissionInternal(
    type: HardwarePermissionType,
  ): Promise<PermissionCheckResult> {
    try {
      if (this.isPermissionEnabled(type)) {
        return { permission: type, state: 'granted', canAskAgain: true };
      }

      if (type === 'storage') {
        // Android's system file picker / Storage Access Framework does not
        // require broad storage permission just to select a file.
        return { permission: type, state: 'granted', canAskAgain: true };
      }

      if (type === 'camera') {
        if (isNative()) {
          try {
            const response = await Camera.checkPermissions();
            console.info('[Permissions] Native Camera.checkPermissions response:', JSON.stringify(response));
            const cameraState = response?.camera || 'prompt';
            return resultFromPluginState(type, cameraState);
          } catch (pluginErr) {
            console.warn('[Permissions] Camera.checkPermissions exception:', pluginErr);
            // Do not report an exception as a normal user denial
            return failure(type, pluginErr, 'ERR_CAMERA_CHECK');
          }
        }
        return this.checkWebMediaPermission(type, 'video');
      }

      if (type === 'location') {
        if (isNative()) {
          const response = await Geolocation.checkPermissions();
          console.info('[Permissions] Geolocation.checkPermissions', response);
          return resultFromPluginState(type, response.location);
        }

        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
          try {
            const status = await navigator.permissions.query({ name: 'geolocation' });
            return resultFromPluginState(type, status.state);
          } catch (error) {
            return failure(type, error, 'ERR_LOCATION_CHECK');
          }
        }

        return { permission: type, state: 'prompt', canAskAgain: true };
      }

      if (type === 'notifications') {
        if (isNative()) {
          const response = await PushNotifications.checkPermissions();
          console.info('[Permissions] PushNotifications.checkPermissions', response);
          return resultFromPluginState(type, response.receive);
        }

        if (typeof window !== 'undefined' && 'Notification' in window) {
          return resultFromPluginState(
            type,
            Notification.permission === 'default' ? 'prompt' : Notification.permission,
          );
        }

        return {
          permission: type,
          state: 'unsupported',
          canAskAgain: false,
          message: 'Notifications are not supported in this browser.',
        };
      }

      if (type === 'microphone') {
        return this.checkWebMediaPermission(type, 'audio');
      }

      return {
        permission: type,
        state: 'unsupported',
        canAskAgain: false,
        message: `Unsupported permission type: ${type}`,
      };
    } catch (error) {
      return failure(type, error, `ERR_${type.toUpperCase()}_CHECK`);
    }
  }

  public async requestPermission(
    type: HardwarePermissionType,
    contextModule = 'device-permissions'
  ): Promise<PermissionCheckResult> {
    const existing = this.inFlight.get(type);
    if (existing) return existing;

    permissionAuditLogService.recordPermissionEvent({
      permissionType: type,
      actionType: 'REQUEST',
      responseState: 'prompt',
      contextModule,
      message: `Initiated runtime permission request for '${type}'`,
      justification: PERMISSION_JUSTIFICATION_STRINGS[type]
    });

    const request = this.requestPermissionInternal(type);
    this.inFlight.set(type, request);

    try {
      const result = await request;
      if (result.state === 'granted' && typeof localStorage !== 'undefined') {
        try {
          const current = this.getManualOverrides();
          current[type] = true;
          localStorage.setItem(MANUAL_PERMISSION_OVERRIDES_KEY, JSON.stringify(current));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('teqverse_permissions_updated', { detail: { type, enabled: true, result } }));
          }
        } catch {
          // Ignore storage error
        }
      }
      permissionAuditLogService.recordPermissionEvent({
        permissionType: type,
        actionType: 'USER_RESPONSE',
        responseState: result.state,
        contextModule,
        errorCode: result.errorCode,
        message:
          result.message ||
          `User/system responded to '${type}' permission request with '${result.state}'`,
        justification: PERMISSION_JUSTIFICATION_STRINGS[type]
      });
      return result;
    } finally {
      this.inFlight.delete(type);
    }
  }

  /**
   * Ensures all necessary user permissions (camera, microphone, storage, location, notifications)
   * are checked and prompted on first launch of the Android APK / web app, logging each event.
   */
  public async ensureFirstLaunchPermissions(): Promise<void> {
    const FIRST_LAUNCH_KEY = 'teqverse_first_launch_permissions_prompted_v1';
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(FIRST_LAUNCH_KEY)) {
        return;
      }

      const requiredPermissions: HardwarePermissionType[] = [
        'camera',
        'microphone',
        'location',
        'notifications',
        'storage'
      ];

      for (const perm of requiredPermissions) {
        const current = await this.checkPermissionInternal(perm);
        permissionAuditLogService.recordPermissionEvent({
          permissionType: perm,
          actionType: 'FIRST_LAUNCH_PROMPT',
          responseState: current.state,
          contextModule: 'first-launch-bootstrap',
          message: `First-launch verification for ${perm}: state=${current.state}`,
          justification: PERMISSION_JUSTIFICATION_STRINGS[perm]
        });

        // On native Android APK, proactively trigger runtime permission dialog on first launch
        if (isNative() && current.state === 'prompt') {
          try {
            await this.requestPermission(perm, 'first-launch-bootstrap');
          } catch {
            // Continue prompting remaining permissions cleanly
          }
        }
      }

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(FIRST_LAUNCH_KEY, new Date().toISOString());
      }
    } catch (err) {
      console.warn('[Permissions] First-launch check warning:', err);
    }
  }

  private async requestPermissionInternal(
    type: HardwarePermissionType,
  ): Promise<PermissionCheckResult> {
    console.info('[Permissions] Request started', {
      permission: type,
      platform: platform(),
      native: isNative(),
    });

    try {
      if (type === 'storage') {
        return { permission: type, state: 'granted', canAskAgain: true };
      }

      if (type === 'camera') {
        if (isNative()) {
          try {
            // 1. Proactively check if Android already granted camera permission in OS Settings
            const initialCheck = await Camera.checkPermissions();
            console.info('[Permissions] Pre-request checkPermissions:', JSON.stringify(initialCheck));
            if (initialCheck?.camera === 'granted') {
              console.info('[Permissions] Camera already reported as granted by Android OS.');
              return { permission: type, state: 'granted', canAskAgain: true };
            }

            // 2. Request CAMERA permission explicitly
            const response = await Camera.requestPermissions({
              permissions: ['camera'],
            });
            console.info('[Permissions] Camera.requestPermissions result:', JSON.stringify(response));

            const result = resultFromPluginState(type, response?.camera || 'prompt');
            if (result.state === 'denied') {
              return {
                ...result,
                message: 'Camera permission was denied. If Android did not display a prompt, enable Camera in Android Settings > Apps > TEQVERSE ERP > Permissions.',
              };
            }
            return result;
          } catch (reqErr) {
            console.warn('[Permissions] Camera.requestPermissions threw exception:', reqErr);
            // CRITICAL: Do NOT assume exception means permission was denied!
            // Re-check Camera.checkPermissions() to confirm the ground-truth OS state.
            try {
              const postCheck = await Camera.checkPermissions();
              if (postCheck?.camera === 'granted') {
                console.info('[Permissions] OS verified camera is granted despite request exception.');
                return { permission: type, state: 'granted', canAskAgain: true };
              }
            } catch {
              // Ignore secondary check failure
            }
            return failure(type, reqErr, 'ERR_CAMERA_REQUEST');
          }
        }

        return this.requestWebMediaPermission(type, 'video');
      }

      if (type === 'location') {
        if (isNative()) {
          const response = await Geolocation.requestPermissions({
            permissions: ['location'],
          });
          console.info('[Permissions] Geolocation.requestPermissions result', response);
          return resultFromPluginState(type, response.location);
        }

        if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
          return new Promise((resolve) => {
            navigator.geolocation.getCurrentPosition(
              () => resolve({ permission: type, state: 'granted', canAskAgain: true }),
              (error) => {
                resolve({
                  permission: type,
                  state: error.code === error.PERMISSION_DENIED ? 'denied' : 'error',
                  canAskAgain: error.code !== error.PERMISSION_DENIED,
                  errorCode: `ERR_GEOLOCATION_${error.code}`,
                  message: error.message,
                });
              },
              { timeout: 10000, enableHighAccuracy: true },
            );
          });
        }

        return {
          permission: type,
          state: 'unsupported',
          canAskAgain: false,
          message: 'Geolocation is not supported in this browser.',
        };
      }

      if (type === 'notifications') {
        if (isNative()) {
          const response = await PushNotifications.requestPermissions();
          console.info('[Permissions] PushNotifications.requestPermissions result', response);
          return resultFromPluginState(type, response.receive);
        }

        if (typeof window !== 'undefined' && 'Notification' in window) {
          const response = await Notification.requestPermission();
          return resultFromPluginState(type, response === 'default' ? 'prompt' : response);
        }

        return {
          permission: type,
          state: 'unsupported',
          canAskAgain: false,
          message: 'Notifications are not supported in this browser.',
        };
      }

      if (type === 'microphone') {
        // Capacitor Camera does not manage microphone permission. For a WebView
        // microphone stream, request it through getUserMedia at the user action.
        return this.requestWebMediaPermission(type, 'audio');
      }

      return {
        permission: type,
        state: 'unsupported',
        canAskAgain: false,
        message: `Unsupported permission type: ${type}`,
      };
    } catch (error) {
      // Preserve the real bridge/plugin error. Do not misreport an exception
      // as a normal Android permission denial.
      return failure(type, error, `ERR_${type.toUpperCase()}_REQUEST`);
    }
  }

  private async checkWebMediaPermission(
    type: 'camera' | 'microphone',
    media: 'video' | 'audio',
  ): Promise<PermissionCheckResult> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return {
        permission: type,
        state: 'unsupported',
        canAskAgain: false,
        message: 'Media capture is unavailable. Use HTTPS or the supported native Android app.',
      };
    }

    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({
          name: (media === 'video' ? 'camera' : 'microphone') as PermissionName,
        });
        return resultFromPluginState(type, status.state);
      } catch {
        // Some browsers do not implement camera/microphone permission queries.
      }
    }

    return { permission: type, state: 'prompt', canAskAgain: true };
  }

  private async requestWebMediaPermission(
    type: 'camera' | 'microphone',
    media: 'video' | 'audio',
  ): Promise<PermissionCheckResult> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return {
        permission: type,
        state: 'unsupported',
        canAskAgain: false,
        message: 'Media capture is unavailable. Use HTTPS or the supported native Android app.',
      };
    }

    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia(
        media === 'video' ? { video: true } : { audio: true },
      );
      return { permission: type, state: 'granted', canAskAgain: true };
    } catch (error) {
      return failure(type, error, `ERR_${type.toUpperCase()}_WEB_REQUEST`);
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  }

  /**
   * Capacitor's App plugin does not provide a portable openAppSettings()
   * method. This service deliberately does not call a nonexistent optional API.
   * Use AndroidSettings.openAppSettings() from a custom native plugin if
   * implemented, or show the manual Android Settings path to the user.
   */
  public async openAppSettings(): Promise<void> {
    if (!isNative() || platform() !== 'android') {
      throw new Error(
        'Open your device or browser settings and enable the required permission.',
      );
    }

    throw new Error(
      'Open Android Settings > Apps > TEQVERSE ERP > Permissions, then enable Camera. Automatic app-settings navigation requires a registered native Android settings plugin.',
    );
  }
}

export const androidPermissionService = AndroidPermissionService.getInstance();
