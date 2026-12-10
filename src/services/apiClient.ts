/**
 * Centralized Typed API Client for TEQVERSE ERP
 * Handles authorization tokens, network health, and API requests across
 * Windows Electron, Browser PWA, and Android APK clients.
 */

import { APP_VERSION } from '../version';
import { reportClientError } from './errorTelemetry';

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1' || host === '[::1]';
}

export function isValidBackendOrigin(
  url: string | undefined | null,
  pageLocation?: { protocol?: string; hostname?: string }
): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase();
    // Reject database connection URLs, Neon Auth endpoints, deleted staging domain, or internal preview proxies
    if (
      host.endsWith('.neon.tech') ||
      host === 'neon.tech' ||
      host.includes('neonauth') ||
      host === 'staging.teqverse.in' ||
      host.includes('ais-dev-') ||
      host.includes('ais-pre-')
    ) {
      return false;
    }

    const activeLoc = pageLocation || (typeof window !== 'undefined' ? window.location : undefined);
    const pageProto = String(activeLoc?.protocol || '').toLowerCase();
    const pageHost = String(activeLoc?.hostname || '').toLowerCase();
    const isRemoteHttpsWebPage = pageProto === 'https:' && Boolean(pageHost) && !isLoopbackHostname(pageHost);

    if (isRemoteHttpsWebPage) {
      // Never allow insecure http:// (mixed content blocked by Android Chrome) or localhost targets from a deployed HTTPS origin
      if (parsed.protocol !== 'https:') return false;
      if (isLoopbackHostname(host)) return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function resolveApiBaseUrl(options?: {
  pageLocation?: { protocol?: string; hostname?: string; port?: string; origin?: string };
  envApiBaseUrl?: string;
  customServerUrl?: string | null;
  isNativePlatform?: boolean;
  isElectron?: boolean;
}): string {
  const hasWindow = typeof window !== 'undefined';
  const loc = options?.pageLocation || (hasWindow ? window.location : undefined);
  const envUrl = options?.envApiBaseUrl ?? (import.meta as any).env?.VITE_API_BASE_URL;

  if (loc) {
    const protocol = String(loc.protocol || '').toLowerCase();
    const hostname = String(loc.hostname || '').toLowerCase();
    const port = String(loc.port || '');

    const isFileProtocol = protocol === 'file:';
    const isCapacitorLocal = Boolean(
      options?.isNativePlatform ??
      (hasWindow && (
        Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
        (hostname === 'localhost' && protocol === 'https:' && !port)
      ))
    );
    const isElectron = Boolean(
      options?.isElectron ?? (hasWindow && Boolean((window as any).teqverseDesktop?.isElectron))
    );

    const isNativeStandalone = isFileProtocol || isCapacitorLocal || isElectron;

    // 1. Native standalone builds (Windows Electron / Android Capacitor APK)
    if (isNativeStandalone) {
      let customUrl = options?.customServerUrl;
      if (customUrl === undefined && hasWindow) {
        try {
          customUrl = localStorage.getItem('teqverse_server_url');
        } catch {
          customUrl = null;
        }
      }
      if (isValidBackendOrigin(customUrl, loc)) {
        return new URL(customUrl!.trim()).origin;
      }
      if (isValidBackendOrigin(envUrl, loc)) {
        return new URL(envUrl.trim()).origin;
      }
      return APP_VERSION.productionOrigin.replace(/\/$/, '');
    }

    // 2. Standard Web Browser (Desktop & Android Chrome on Hostinger, teqverse.in, Vercel, localhost)
    // Ignore stale localStorage server overrides on standard web browsers so a cached/dev URL can never break mobile login.
    if (isValidBackendOrigin(envUrl, loc)) {
      const normalizedEnvOrigin = new URL(envUrl.trim()).origin;
      if (loc.origin && normalizedEnvOrigin === loc.origin) {
        return '';
      }
      return normalizedEnvOrigin;
    }

    // Default to same-origin relative /api routes (zero CORS/mixed-content mismatch)
    return '';
  }

  if (isValidBackendOrigin(envUrl)) {
    return new URL(envUrl.trim()).origin;
  }
  return '';
}

export interface ApiResponse<T = any> {
  data?: T;
  error?: string;
  code?: string;
  status: number;
}

class ApiClient {
  private token: string | null = null;

  constructor() {
    this.token = this.loadToken();
    this.purgeStaleWebServerOverride();
  }

  private purgeStaleWebServerOverride(): void {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem('teqverse_server_url');
      if (!stored) return;
      const protocol = String(window.location?.protocol || '').toLowerCase();
      const hostname = String(window.location?.hostname || '').toLowerCase();
      const port = String(window.location?.port || '');
      const isNativeStandalone =
        protocol === 'file:' ||
        Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
        Boolean((window as any).teqverseDesktop?.isElectron) ||
        (hostname === 'localhost' && protocol === 'https:' && !port);
      if (!isNativeStandalone && protocol === 'https:' && !isLoopbackHostname(hostname)) {
        localStorage.removeItem('teqverse_server_url');
      } else if (!isValidBackendOrigin(stored)) {
        localStorage.removeItem('teqverse_server_url');
      }
    } catch {
      // Ignored
    }
  }

  private loadToken(): string | null {
    try {
      return localStorage.getItem('teqverse_auth_token');
    } catch {
      return null;
    }
  }

  public setToken(token: string | null): void {
    this.token = token;
    try {
      if (token) {
        localStorage.setItem('teqverse_auth_token', token);
      } else {
        localStorage.removeItem('teqverse_auth_token');
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('teqverse_auth_changed', { detail: { token } }));
      }
    } catch {
      // Ignored
    }
  }

  public getToken(): string | null {
    if (!this.token) {
      this.token = this.loadToken();
    }
    return this.token;
  }

  public getBaseUrl(): string {
    return resolveApiBaseUrl();
  }

  public async request<T = any>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
    const baseUrl = resolveApiBaseUrl();
    const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers as Record<string, string> || {})
    };

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutMs = (options as any).timeoutMs || 20000;
    let didTimeout = false;
    const timeoutId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);

    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timeoutId);
        return {
          error: 'Request was cancelled. Please try again.',
          code: 'REQUEST_ABORTED',
          status: 0
        };
      }
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    try {
      const response = await fetch(url, {
        ...options,
        credentials: options.credentials ?? 'include',
        headers,
        signal: controller.signal
      });

      // Keep the request deadline active while the response body is being read.
      // Clearing it immediately after fetch() resolves can leave response.json()/text()
      // waiting forever, which keeps screens such as the Students directory in loading state.
      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      let data: any = null;
      let rawText = '';

      if (contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch {
          data = null;
        }
      } else {
        rawText = await response.text();
        try {
          if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
            data = JSON.parse(rawText);
          } else {
            data = rawText;
          }
        } catch {
          data = rawText;
        }
      }

      clearTimeout(timeoutId);

      // Guard against reverse proxies or static web servers returning an HTML page for /api/* routes with HTTP 200
      const isApiEndpoint = endpoint.startsWith('/api/') || url.includes('/api/');
      const looksLikeHtml = typeof data === 'string' && /^\s*<!doctype\s+html|^\s*<html[\s>]/i.test(data);
      if (response.ok && isApiEndpoint && looksLikeHtml) {
        return {
          error: 'The server returned a web page instead of an API response. Check the backend server or proxy routing.',
          code: 'INVALID_API_RESPONSE',
          status: 502
        };
      }

      if (response.status === 401 && !endpoint.includes('/api/auth/login') && !endpoint.includes('/api/auth/me')) {
        // Dispatched session expired event
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_auth_expired', { detail: { code: data?.code } }));
        }
      }

      if (!response.ok) {
        if (response.status >= 500 && !endpoint.includes('/telemetry/errors')) {
          reportClientError({ source: 'api', severity: response.status >= 500 ? 'error' : 'warning', errorCode: typeof data === 'object' ? data?.code : `HTTP_${response.status}`, message: (typeof data === 'object' && data?.error) ? String(data.error) : `API returned HTTP ${response.status}`, route: endpoint, method: String(options.method || 'GET'), statusCode: response.status });
        }

        if (response.status === 403 && typeof data === 'object' && data?.code === 'CORS_ORIGIN_FORBIDDEN') {
          return {
            error: 'This domain is not yet allowed by the backend CORS policy. Please contact TEQVERSE support.',
            code: 'CORS_ORIGIN_FORBIDDEN',
            status: 403,
            data
          };
        }

        if (isApiEndpoint && looksLikeHtml && (response.status === 404 || response.status === 403)) {
          return {
            error: `The API endpoint could not be reached on this host (HTTP ${response.status}). Check Node.js backend routing.`,
            code: 'API_ROUTE_UNAVAILABLE',
            status: response.status
          };
        }

        const fallbackStatusMsg =
          response.status === 502 || response.status === 503 || response.status === 504
            ? `The TEQVERSE backend server is temporarily unavailable or restarting (HTTP ${response.status}). Please try again shortly.`
            : response.status >= 500
              ? `Server error (HTTP ${response.status}). Please try again shortly.`
              : response.statusText
                ? `HTTP ${response.status} (${response.statusText})`
                : `Server returned HTTP ${response.status}`;
        return {
          error: (typeof data === 'object' && data?.error) ? data.error : fallbackStatusMsg,
          code: typeof data === 'object' && data?.code ? data.code : (response.status === 502 || response.status === 503 || response.status === 504 ? 'BACKEND_UNAVAILABLE' : `HTTP_${response.status}`),
          status: response.status,
          data
        };
      }

      return {
        data,
        status: response.status
      };
    } catch (err: any) {
      clearTimeout(timeoutId);
      const rawMsg = String(err?.message || err || '');
      if (!endpoint.includes('/telemetry/errors') && !controller.signal.aborted) {
        reportClientError({ source: 'api', severity: 'warning', errorCode: err?.name || 'NETWORK_ERROR', message: rawMsg || 'API network request failed', route: endpoint, method: String(options.method || 'GET') });
      }
      const isAbortOrTimeout =
        didTimeout ||
        controller.signal.aborted ||
        err?.name === 'AbortError' ||
        err?.name === 'TimeoutError' ||
        /aborted|abort|timed?\s*out/i.test(rawMsg);

      if (isAbortOrTimeout) {
        return {
          error: didTimeout
            ? 'Request timed out. The server may be waking up—please try again.'
            : 'Request was interrupted. Please try again.',
          code: didTimeout ? 'TIMEOUT_ERROR' : 'REQUEST_ABORTED',
          status: 0
        };
      }

      const isDeviceOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isDeviceOffline) {
        return {
          error: 'Your device appears to be offline. Please check your internet connection and try again.',
          code: 'OFFLINE_ERROR',
          status: 0
        };
      }

      const targetHost = (() => {
        try {
          if (baseUrl) return new URL(baseUrl).host;
          if (typeof window !== 'undefined' && window.location?.host) return window.location.host;
        } catch {}
        return 'the server';
      })();

      return {
        error: `Unable to reach the TEQVERSE authentication server (${targetHost}). The backend service, SSL certificate, or CORS configuration may be unavailable. Please retry shortly.`,
        code: 'SERVER_UNREACHABLE',
        status: 0
      };
    }
  }

  public async get<T = any>(endpoint: string, timeoutMs = 20000): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET', timeoutMs } as RequestInit);
  }

  public async post<T = any>(endpoint: string, body?: any): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined
    });
  }

  public async put<T = any>(endpoint: string, body?: any): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined
    });
  }

  public async patch<T = any>(endpoint: string, body?: any): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined
    });
  }

  public async del<T = any>(endpoint: string): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }

  public async delete<T = any>(endpoint: string): Promise<ApiResponse<T>> {
    return this.del<T>(endpoint);
  }

  public async checkHealth(): Promise<boolean> {
    try {
      const res = await this.get('/api/health');
      return res.status === 200 && res.data?.status === 'healthy';
    } catch {
      return false;
    }
  }

  /**
   * Verified cloud database reachability check with bounded timeout.
   * Explicitly distinguishes live PostgreSQL cloud database from local offline standalone servers.
   */
  public async checkCloudHealth(): Promise<{ isOnline: boolean; isLocalStandalone: boolean; engine?: string; error?: string }> {
    try {
      const res = await this.request('/api/health', { timeoutMs: 6000 } as any);
      if (res.status !== 200 || !res.data || res.data.status !== 'healthy') {
        return { isOnline: false, isLocalStandalone: false, error: res.error || 'Backend unreachable' };
      }

      const isLocalStandalone =
        res.data.database?.status === 'unverified_local_offline_mode' ||
        res.data.database?.status === 'offline_local_only' ||
        res.data.cloudStatus === 'unverified' ||
        res.data.mode === 'Win32-Native-Embedded-Server';

      const isPostgresHealthy =
        res.data.database?.status === 'healthy' &&
        (res.data.database?.engine === 'PostgreSQL' || !res.data.database?.engine);

      return {
        isOnline: !isLocalStandalone && isPostgresHealthy,
        isLocalStandalone,
        engine: res.data.database?.engine || (isLocalStandalone ? 'LocalPersistence' : 'Unknown'),
        error: isLocalStandalone ? 'Local standalone server active (Authoritative cloud DB unverified)' : undefined
      };
    } catch (err: any) {
      return { isOnline: false, isLocalStandalone: false, error: err.message };
    }
  }

  public async fetchStudents(): Promise<ApiResponse<{ students: any[]; total?: number; institutionId?: string }>> {
    return this.get('/api/v1/students');
  }

  public async fetchStudentById(id: string): Promise<ApiResponse<{ student: any }>> {
    return this.get(`/api/v1/students/${encodeURIComponent(id)}`);
  }

  public async createStudent(payload: any): Promise<ApiResponse<{ success?: boolean; student: any }>> {
    return this.post('/api/v1/students', payload);
  }

  public async updateStudent(id: string, payload: any): Promise<ApiResponse<{ success?: boolean; student: any }>> {
    return this.put(`/api/v1/students/${encodeURIComponent(id)}`, payload);
  }

  public async deleteStudent(id: string, permanent = false): Promise<ApiResponse<{ success?: boolean }>> {
    const query = permanent ? '?permanent=true' : '';
    return this.delete(`/api/v1/students/${encodeURIComponent(id)}${query}`);
  }

  public async restoreStudent(id: string): Promise<ApiResponse<{ success?: boolean; student?: any }>> {
    return this.post(`/api/v1/students/${encodeURIComponent(id)}/restore`);
  }

  public async fetchStudentMedicalRecords(): Promise<ApiResponse<{ success?: boolean; records: any[] }>> {
    return this.get('/api/v1/students/medical-records');
  }

  public async updateStudentMedicalRecord(studentId: string, record: any): Promise<ApiResponse<{ success?: boolean; record?: any }>> {
    return this.put(`/api/v1/students/${encodeURIComponent(studentId)}/medical-record`, record);
  }

  public async fetchStudentLifecycle(
    studentId: string,
    params?: { startDate?: string; endDate?: string }
  ): Promise<ApiResponse<{
    success: boolean;
    schemes: any[];
    issuedItems: any[];
    payments: any[];
    examMarks: any[];
    hallTickets: any[];
    attendance: any[];
    certificates?: any[];
  }>> {
    const query = new URLSearchParams();
    if (params?.startDate) query.set('startDate', params.startDate);
    if (params?.endDate) query.set('endDate', params.endDate);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.get(`/api/v1/students/${encodeURIComponent(studentId)}/lifecycle${qs}`);
  }

  public async fetchDiagnostics(): Promise<ApiResponse<any>> {
    return this.get('/api/v1/diagnostics');
  }
}

export const apiClient = new ApiClient();
