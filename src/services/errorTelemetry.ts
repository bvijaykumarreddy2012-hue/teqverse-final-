import { APP_VERSION } from '../version';

export interface ClientErrorReport {
  source?: 'frontend' | 'api' | 'unhandled_rejection' | 'window_error' | 'error_boundary';
  severity?: 'error' | 'warning' | 'fatal';
  errorCode?: string;
  message: string;
  stack?: string;
  route?: string;
  method?: string;
  statusCode?: number;
}

const recentReports = new Map<string, number>();
let inFlight = 0;

function reportEndpoint(): string {
  if (typeof window === 'undefined') return '/api/developer-crm/telemetry/errors';
  const native = window.location.protocol === 'file:' ||
    Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
    Boolean((window as any).teqverseDesktop?.isElectron);

  if (!native) {
    return `${window.location.origin.replace(/\/$/, '')}/api/developer-crm/telemetry/errors`;
  }

  const configured = (() => {
    try { return localStorage.getItem('teqverse_server_url') || ''; } catch { return ''; }
  })();
  let trustedConfiguredOrigin = '';
  try {
    const parsed = new URL(configured);
    const host = parsed.hostname.toLowerCase();
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        !parsed.username && !parsed.password &&
        !host.endsWith('.neon.tech') && !host.includes('neonauth') &&
        host !== 'staging.teqverse.in' &&
        host !== 'localhost' && host !== '127.0.0.1' && host !== '0.0.0.0' && host !== '::1' &&
        !host.includes('ais-dev-') && !host.includes('ais-pre-')) {
      trustedConfiguredOrigin = parsed.origin;
    }
  } catch { /* Ignore invalid custom API origins. */ }
  const origin = trustedConfiguredOrigin || APP_VERSION.productionOrigin;
  return origin.replace(/\/$/, '') + '/api/developer-crm/telemetry/errors';
}

export function reportClientError(report: ClientErrorReport): void {
  if (typeof window === 'undefined' || inFlight >= 3) return;
  const message = String(report.message || '').replace(/Bearer\s+[^\s]+/gi, 'Bearer [REDACTED]').replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_TOKEN]').trim().slice(0, 1200);
  if (!message) return;
  const signature = [report.source || 'frontend', report.errorCode || '', message, report.route || window.location.pathname].join('|');
  const now = Date.now();
  const previous = recentReports.get(signature) || 0;
  if (now - previous < 60_000) return;
  recentReports.set(signature, now);
  if (recentReports.size > 200) {
    for (const [key, time] of recentReports) if (now - time > 10 * 60_000) recentReports.delete(key);
  }

  let token = '';
  try { token = localStorage.getItem('teqverse_auth_token') || ''; } catch { return; }
  if (!token) return;

  inFlight += 1;
  const payload = {
    ...report,
    message,
    stack: String(report.stack || '').replace(/Bearer\s+[^\s]+/gi, 'Bearer [REDACTED]').replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_TOKEN]').slice(0, 6000),
    route: String(report.route || window.location.pathname).split('?')[0].slice(0, 512),
    appVersion: APP_VERSION.versionName
  };
  void fetch(reportEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(payload),
    credentials: 'include',
    keepalive: true
  }).catch(() => undefined).finally(() => { inFlight = Math.max(0, inFlight - 1); });
}
