/**
 * Centralized Typed API Client for TEQVERSE ERP
 * Handles authorization tokens, network health, and API requests across
 * Windows Electron, Browser PWA, and Android APK clients.
 */

function resolveApiBaseUrl(): string {
  // 1. Explicit build-time or runtime environment override (ignoring internal ais-dev/ais-pre preview proxies)
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (
    envUrl &&
    typeof envUrl === 'string' &&
    envUrl.trim() !== '' &&
    !envUrl.includes('ais-dev-') &&
    !envUrl.includes('ais-pre-')
  ) {
    return envUrl.trim().replace(/\/$/, '');
  }

  // 2. Runtime platform detection for native standalone builds (Electron / Capacitor)
  if (typeof window !== 'undefined') {
    const isFileProtocol = window.location.protocol === 'file:';
    const isCapacitorLocal = Boolean(
      (window as any).Capacitor?.isNativePlatform() ||
      (window.location.hostname === 'localhost' && window.location.protocol === 'https:' && !window.location.port)
    );

    if (isFileProtocol || isCapacitorLocal) {
      const customUrl = localStorage.getItem('teqverse_server_url');
      if (customUrl && customUrl.trim() && !customUrl.includes('ais-dev-') && !customUrl.includes('ais-pre-')) {
        return customUrl.trim().replace(/\/$/, '');
      }
      return 'https://school-management-software-bice.vercel.app';
    }

    // Standard web browser uses relative path on the same origin
    return '';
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

    try {
      const response = await fetch(url, {
        ...options,
        headers
      });

      const contentType = response.headers.get('content-type');
      let data: any = null;

      if (contentType && contentType.includes('application/json')) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      if (response.status === 401) {
        // Dispatched session expired event
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('teqverse_auth_expired', { detail: { code: data?.code } }));
        }
      }

      if (!response.ok) {
        return {
          error: data?.error || response.statusText || 'Request failed',
          code: data?.code,
          status: response.status,
          data
        };
      }

      return {
        data,
        status: response.status
      };
    } catch (err: any) {
      return {
        error: err.message || 'Network connection offline or unreachable',
        code: 'NETWORK_ERROR',
        status: 0
      };
    }
  }

  public async get<T = any>(endpoint: string): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET' });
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

  public async del<T = any>(endpoint: string): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }

  public async checkHealth(): Promise<boolean> {
    try {
      const res = await this.get('/api/health');
      return res.status === 200 && res.data?.status === 'healthy';
    } catch {
      return false;
    }
  }
}

export const apiClient = new ApiClient();
