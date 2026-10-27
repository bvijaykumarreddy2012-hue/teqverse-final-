import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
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
   * True means the app can reasonably offer a runtime request.
   * False means Android marked the permission as permanently denied (Don't ask again)
   * and the user should be directed to Android App Settings.
   */
  canAskAgain: boolean;
  rawStatus?: string;
  message?: string;
  errorCode?: string;
}

interface NativePermissionStatusResponse {
  permission: string;
  state: PermissionState;
  canAskAgain: boolean;
}

interface TeqversePermissionsPluginInterface {
  checkPermission(options: { permission: HardwarePermissionType }): Promise<NativePermissionStatusResponse>;
  requestPermission(options: { permission: HardwarePermissionType }): Promise<NativePermissionStatusResponse>;
  openAppSettings(): Promise<{ opened: boolean; packageName: string }>;
}

const TeqversePermissions = registerPlugin<TeqversePermissionsPluginInterface>('TeqversePermissions');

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
  const raw = String(value || 'prompt');
  switch (raw) {
    case 'granted':
      return { permission, state: 'granted', canAskAgain: true, rawStatus: raw };
    case 'prompt':
    case 'prompt-with-rationale':
      return { permission, state: 'prompt', canAskAgain: true, rawStatus: raw };
    case 'permanently_denied':
      return {
        permission,
        state: 'permanently_denied',
        canAskAgain: false,
        rawStatus: raw,
        message: `${permission.charAt(0).toUpperCase() + permission.slice(1)} permission is disabled in Android Settings. Tap "Open Settings" to allow it for TEQVERSE ERP.`,
      };
    case 'denied':
      return {
        permission,
        state: 'denied',
        canAskAgain: true,
        rawStatus: raw,
        message: `${permission.charAt(0).toUpperCase() + permission.slice(1)} permission was denied. Please allow the permission when prompted or enable it in Android Settings.`,
      };
    default:
      return {
        permission,
        state: 'error',
        canAskAgain: false,
        rawStatus: raw,
        errorCode: 'ERR_UNKNOWN_PERMISSION_STATE',
        message: `Unrecognized ${permission} permission state: ${raw}`,
      };
  }
}

function failure(
  permission: HardwarePermissionType,
  error: unknown,
  code: string,
): PermissionCheckResult {
  const details = errorDetails(error);
  if (
    details.name === 'NotAllowedError' ||
    details.name === 'PermissionDeniedError' ||
    details.name === 'SecurityError'
  ) {
    console.info(`[Permissions][${code}] ${permission} permission not granted: ${details.message}`);
    return {
      permission,
      state: 'denied',
      canAskAgain: true,
      rawStatus: details.name,
      errorCode: code,
      message: `${permission.charAt(0).toUpperCase() + permission.slice(1)} access was declined. You can retry or select a file using the system picker.`,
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
    rawStatus: details.name,
    errorCode: code,
    message: `${details.name}: ${details.message}`,
  };
}

const MANUAL_PERMISSION_OVERRIDES_KEY = 'teqverse_manual_permission_overrides_v1';

export class AndroidPermissionService {
  private static instance: AndroidPermissionService;
  private readonly inFlight = new Map<HardwarePermissionType, Promise<PermissionCheckResult>>();
  private lastCapturedMedia: string | null = null;
  private resumeListenerAttached = false;

  public static getInstance(): AndroidPermissionService {
    if (!AndroidPermissionService.instance) {
      AndroidPermissionService.instance = new AndroidPermissionService();
    }
    return AndroidPermissionService.instance;
  }

  public isNativeAndroid(): boolean {
    return isNative() && platform() === 'android';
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
      // On Native Android, always trigger the real OS permission request and return its actual result!
      if (isNative()) {
        const nativeResult = await this.requestPermission(type, contextModule);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('teqverse_permissions_updated', { detail: { type, enabled, result: nativeResult } })
          );
        }
        return nativeResult;
      }

      // On Web, attempt underlying browser request if supported, and fall back to user preference in preview iframes
      try {
        await this.requestPermissionInternal(type);
      } catch {
        // Ignore underlying browser/iframe block when user explicitly enables permission in web settings
      }
    }

    const state: PermissionState = enabled ? 'granted' : 'prompt';
    const result: PermissionCheckResult = {
      permission: type,
      state,
      canAskAgain: true,
      rawStatus: state,
      message: enabled
        ? `${type.charAt(0).toUpperCase() + type.slice(1)} access enabled in settings.`
        : `${type.charAt(0).toUpperCase() + type.slice(1)} access set to prompt on demand.`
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
      window.dispatchEvent(
        new CustomEvent('teqverse_permissions_updated', { detail: { type, enabled, result } })
      );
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
    } else if (type === 'location') {
      pluginAvail = typeof Geolocation !== 'undefined' && Boolean(Geolocation.checkPermissions);
    } else if (type === 'notifications') {
      pluginAvail = typeof PushNotifications !== 'undefined' && Boolean(PushNotifications.checkPermissions);
    } else {
      pluginAvail = Capacitor.isPluginAvailable('TeqversePermissions');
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

  private async checkNativeWithBridgeFallback(
    type: HardwarePermissionType,
    fallbackFn: () => Promise<PermissionCheckResult>
  ): Promise<PermissionCheckResult> {
    if (Capacitor.isPluginAvailable('TeqversePermissions')) {
      try {
        const res = await TeqversePermissions.checkPermission({ permission: type });
        if (res && res.state) {
          return {
            permission: type,
            state: res.state,
            canAskAgain: Boolean(res.canAskAgain),
            rawStatus: res.state
          };
        }
      } catch (err) {
        console.warn(`[Permissions] TeqversePermissions.checkPermission(${type}) fallback:`, err);
      }
    }
    return fallbackFn();
  }

  private async checkPermissionInternal(
    type: HardwarePermissionType,
  ): Promise<PermissionCheckResult> {
    try {
      if (type === 'storage') {
        // Android's system file picker / Storage Access Framework does not
        // require broad storage permission just to select or upload a file.
        return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'system_picker_ready' };
      }

      // CRITICAL: On Native Android, ALWAYS query the ground-truth OS permission state!
      // Never short-circuit native checks using localStorage web overrides.
      if (!isNative() && this.isPermissionEnabled(type)) {
        return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'web_override_enabled' };
      }

      if (type === 'camera') {
        if (isNative()) {
          return this.checkNativeWithBridgeFallback('camera', async () => {
            try {
              const response = await Camera.checkPermissions();
              console.info('[Permissions] Native Camera.checkPermissions response:', JSON.stringify(response));
              const cameraState = response?.camera || 'prompt';
              return resultFromPluginState(type, cameraState);
            } catch (pluginErr) {
              console.warn('[Permissions] Camera.checkPermissions exception:', pluginErr);
              return failure(type, pluginErr, 'ERR_CAMERA_CHECK');
            }
          });
        }
        return this.checkWebMediaPermission(type, 'video');
      }

      if (type === 'microphone') {
        if (isNative()) {
          return this.checkNativeWithBridgeFallback('microphone', async () => {
            return { permission: 'microphone', state: 'prompt', canAskAgain: true, rawStatus: 'prompt' };
          });
        }
        return this.checkWebMediaPermission(type, 'audio');
      }

      if (type === 'location') {
        if (isNative()) {
          return this.checkNativeWithBridgeFallback('location', async () => {
            const response = await Geolocation.checkPermissions();
            console.info('[Permissions] Geolocation.checkPermissions', response);
            return resultFromPluginState(type, response.location);
          });
        }

        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
          try {
            const status = await navigator.permissions.query({ name: 'geolocation' });
            return resultFromPluginState(type, status.state);
          } catch (error) {
            return failure(type, error, 'ERR_LOCATION_CHECK');
          }
        }

        return { permission: type, state: 'prompt', canAskAgain: true, rawStatus: 'prompt' };
      }

      if (type === 'notifications') {
        if (isNative()) {
          return this.checkNativeWithBridgeFallback('notifications', async () => {
            const response = await PushNotifications.checkPermissions();
            console.info('[Permissions] PushNotifications.checkPermissions', response);
            return resultFromPluginState(type, response.receive);
          });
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
          rawStatus: 'unsupported',
          message: 'Notifications are not supported in this browser.',
        };
      }

      return {
        permission: type,
        state: 'unsupported',
        canAskAgain: false,
        rawStatus: 'unsupported',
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
      if (result.state === 'granted' && !isNative() && typeof localStorage !== 'undefined') {
        try {
          const current = this.getManualOverrides();
          current[type] = true;
          localStorage.setItem(MANUAL_PERMISSION_OVERRIDES_KEY, JSON.stringify(current));
        } catch {
          // Ignore storage error
        }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('teqverse_permissions_updated', {
            detail: { type, enabled: result.state === 'granted', result }
          })
        );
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
   * Attaches app-resume listeners (so returning from Android App Settings rechecks permission states)
   * and performs a non-blocking passive status check without spamming permission dialogs at startup.
   */
  public async ensureFirstLaunchPermissions(): Promise<void> {
    this.attachResumePermissionRecheck();
    try {
      await this.checkAllPermissions();
    } catch (err) {
      console.warn('[Permissions] Initial status check notice:', err);
    }
  }

  private attachResumePermissionRecheck(): void {
    if (this.resumeListenerAttached || typeof window === 'undefined') return;
    this.resumeListenerAttached = true;

    if (isNative()) {
      try {
        CapacitorApp.addListener('appStateChange', async ({ isActive }) => {
          if (isActive) {
            const updated = await this.checkAllPermissions();
            window.dispatchEvent(
              new CustomEvent('teqverse_permissions_updated', { detail: { statuses: updated } })
            );
          }
        });
      } catch (err) {
        console.warn('[Permissions] CapacitorApp.addListener notice:', err);
      }
    }

    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') {
        try {
          const updated = await this.checkAllPermissions();
          window.dispatchEvent(
            new CustomEvent('teqverse_permissions_updated', { detail: { statuses: updated } })
          );
        } catch {
          // Ignore passive visibility check errors
        }
      }
    });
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
        return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'system_picker_ready' };
      }

      if (type === 'camera') {
        if (isNative()) {
          try {
            // 1. Check ground-truth OS state first
            const initialCheck = await Camera.checkPermissions();
            console.info('[Permissions] Pre-request Camera.checkPermissions:', JSON.stringify(initialCheck));
            if (initialCheck?.camera === 'granted') {
              return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
            }

            // 2. Request CAMERA permission via Capacitor Camera plugin
            const response = await Camera.requestPermissions({
              permissions: ['camera'],
            });
            console.info('[Permissions] Camera.requestPermissions result:', JSON.stringify(response));

            if (response?.camera === 'granted') {
              return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
            }

            // 3. Inspect rationale via TeqversePermissions to distinguish denied vs permanently_denied
            if (Capacitor.isPluginAvailable('TeqversePermissions')) {
              const detailed = await TeqversePermissions.checkPermission({ permission: 'camera' });
              return resultFromPluginState(type, detailed.state);
            }

            return resultFromPluginState(type, response?.camera || 'denied');
          } catch (reqErr) {
            console.warn('[Permissions] Camera.requestPermissions threw exception:', reqErr);
            try {
              const postCheck = await Camera.checkPermissions();
              if (postCheck?.camera === 'granted') {
                return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
              }
            } catch {
              // Ignore secondary check failure
            }
            return failure(type, reqErr, 'ERR_CAMERA_REQUEST');
          }
        }

        return this.requestWebMediaPermission(type, 'video');
      }

      if (type === 'microphone') {
        if (isNative() && Capacitor.isPluginAvailable('TeqversePermissions')) {
          try {
            const res = await TeqversePermissions.requestPermission({ permission: 'microphone' });
            return resultFromPluginState(type, res.state);
          } catch (micErr) {
            console.warn('[Permissions] TeqversePermissions.requestPermission(microphone) fallback:', micErr);
          }
        }
        return this.requestWebMediaPermission(type, 'audio');
      }

      if (type === 'location') {
        if (isNative()) {
          const initial = await Geolocation.checkPermissions();
          if (initial?.location === 'granted' || (initial as any)?.coarseLocation === 'granted') {
            return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
          }

          const response = await Geolocation.requestPermissions({
            permissions: ['location'],
          });
          console.info('[Permissions] Geolocation.requestPermissions result', response);
          if (response?.location === 'granted' || (response as any)?.coarseLocation === 'granted') {
            return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
          }

          if (Capacitor.isPluginAvailable('TeqversePermissions')) {
            const detailed = await TeqversePermissions.checkPermission({ permission: 'location' });
            return resultFromPluginState(type, detailed.state);
          }

          return resultFromPluginState(type, response.location);
        }

        if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
          return new Promise((resolve) => {
            navigator.geolocation.getCurrentPosition(
              () => resolve({ permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' }),
              (error) => {
                resolve({
                  permission: type,
                  state: error.code === error.PERMISSION_DENIED ? 'denied' : 'error',
                  canAskAgain: error.code !== error.PERMISSION_DENIED,
                  rawStatus: `code_${error.code}`,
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
          rawStatus: 'unsupported',
          message: 'Geolocation is not supported in this browser.',
        };
      }

      if (type === 'notifications') {
        if (isNative()) {
          if (Capacitor.isPluginAvailable('TeqversePermissions')) {
            try {
              const pre = await TeqversePermissions.checkPermission({ permission: 'notifications' });
              if (pre.state === 'granted') {
                return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
              }
            } catch {
              // Fall through to PushNotifications plugin
            }
          }

          const response = await PushNotifications.requestPermissions();
          console.info('[Permissions] PushNotifications.requestPermissions result', response);
          if (response.receive === 'granted') {
            return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
          }

          if (Capacitor.isPluginAvailable('TeqversePermissions')) {
            const detailed = await TeqversePermissions.checkPermission({ permission: 'notifications' });
            return resultFromPluginState(type, detailed.state);
          }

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
          rawStatus: 'unsupported',
          message: 'Notifications are not supported in this browser.',
        };
      }

      return {
        permission: type,
        state: 'unsupported',
        canAskAgain: false,
        rawStatus: 'unsupported',
        message: `Unsupported permission type: ${type}`,
      };
    } catch (error) {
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
        rawStatus: 'mediaDevices_unavailable',
        message: 'Media capture is unavailable. Use HTTPS or the native Android app.',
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

    return { permission: type, state: 'prompt', canAskAgain: true, rawStatus: 'prompt' };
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
        rawStatus: 'mediaDevices_unavailable',
        message: 'Media capture is unavailable. Use HTTPS or the native Android app.',
      };
    }

    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia(
        media === 'video' ? { video: true } : { audio: true },
      );
      return { permission: type, state: 'granted', canAskAgain: true, rawStatus: 'granted' };
    } catch (error) {
      return failure(type, error, `ERR_${type.toUpperCase()}_WEB_REQUEST`);
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  }

  /**
   * Opens the native Android Application Details Settings screen for `in.teqverse.erp`
   * when running inside the Capacitor Android app, or provides clear manual instructions on web.
   */
  public async openAppSettings(): Promise<void> {
    if (isNative() && platform() === 'android' && Capacitor.isPluginAvailable('TeqversePermissions')) {
      await TeqversePermissions.openAppSettings();
      return;
    }

    throw new Error(
      'Open Android Settings > Apps > TEQVERSE School ERP > Permissions, then set the required permission to Allow.',
    );
  }
}

export const androidPermissionService = AndroidPermissionService.getInstance();
