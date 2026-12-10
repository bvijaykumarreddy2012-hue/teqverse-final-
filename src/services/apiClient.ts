/**
 * Centralized Typed API Client for TEQVERSE ERP
 * Handles authorization tokens, network health, and API requests across
 * Windows Electron, Browser PWA, and Android APK clients.
 */

import { APP_VERSION } from '../version';
import { reportClientError } from './errorTelemetry';

function isValidBackendOrigin(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return false;
  // Reject database connection URLs, Neon Auth endpoints, or internal preview proxies
  if (
    trimmed.includes('neon.tech') ||
    trimmed.includes('neonauth') ||
    trimmed.includes('ais-dev-') ||
    trimmed.includes('ais-pre-')
  ) {
    return false;
  }
  return true;
}

function resolveApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    // 1. Prioritize user-configured server URL if valid
    const customUrl = localStorage.getItem('teqverse_server_url');
    if (isValidBackendOrigin(customUrl)) {
      return customUrl!.trim().replace(/\/$/, '');
    }

    const isFileProtocol = window.location.protocol === 'file:';
    const isCapacitorLocal = Boolean(
      (window as any).Capacitor?.isNativePlatform() ||
      (window.location.hostname === 'localhost' && window.location.protocol === 'https:' && !window.location.port)
    );
    const isElectron = Boolean((window as any).teqverseDesktop?.isElectron);

    // 2. Native standalone builds (Windows Electron / Android Capacitor APK)
    if (isFileProtocol || isCapacitorLocal || isElectron) {
      const envUrl = (import.meta as any).env?.VITE_API_BASE_URL;
      if (isValidBackendOrigin(envUrl)) {
        return envUrl.trim().replace(/\/$/, '');
      }
      return APP_VERSION.productionOrigin;
    }

    // 3. Standard web browser (Vercel, AI Studio preview, localhost) uses same-origin /api
    return '';
  }

  const envUrl = (import.meta as any).env?.VITE_API_BASE_URL;
  if (isValidBackendOrigin(envUrl)) {
    return envUrl.trim().replace(/\/$/, '');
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
      'Content-Type': 'application/json',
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
      const contentType = response.headers.get('content-type');
      let data: any = null;

      if (contentType && contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch {
          data = null;
        }
      } else {
        data = await response.text();
      }

      clearTimeout(timeoutId);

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
        const fallbackStatusMsg =
          response.status >= 500
            ? 'Server temporarily unavailable. Please try again shortly.'
            : response.statusText
              ? `HTTP ${response.status} (${response.statusText})`
              : `Server returned HTTP ${response.status}`;
        return {
          error: (typeof data === 'object' && data?.error) ? data.error : fallbackStatusMsg,
          code: typeof data === 'object' ? data?.code : `HTTP_${response.status}`,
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

      return {
        error: 'Cannot connect to the server. Please check your internet connection.',
        code: 'NETWORK_ERROR',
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
