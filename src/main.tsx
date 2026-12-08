import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { reportClientError } from './services/errorTelemetry';
import { apiClient } from './services/apiClient';

if (typeof window !== 'undefined') {
  // Report true authenticated app presence only while the user is recently active.
  // Background tabs and idle devices do not keep an account marked online.
  let lastPresenceActivityAt = Date.now();
  let presenceInFlight = false;
  const markPresenceActivity = () => { lastPresenceActivityAt = Date.now(); };
  const sendPresenceHeartbeat = async () => {
    if (presenceInFlight || document.visibilityState !== 'visible' ||
        Date.now() - lastPresenceActivityAt > 2 * 60 * 1000 ||
        !apiClient.getToken()) return;
    presenceInFlight = true;
    try {
      const isNative = Boolean((window as any).Capacitor?.isNativePlatform?.());
      const isElectron = Boolean((window as any).teqverseDesktop?.isElectron);
      await apiClient.post('/api/auth/presence/heartbeat', {
        clientType: isNative ? 'android' : (isElectron ? 'windows' : 'web')
      });
    } finally {
      presenceInFlight = false;
    }
  };
  ['pointerdown','keydown','touchstart','click'].forEach(eventName =>
    window.addEventListener(eventName, markPresenceActivity, { passive:true })
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      markPresenceActivity();
      void sendPresenceHeartbeat();
    }
  });
  window.addEventListener('teqverse_auth_changed', () => {
    if (apiClient.getToken()) {
      markPresenceActivity();
      void sendPresenceHeartbeat();
    }
  });
  void sendPresenceHeartbeat();
  window.setInterval(() => { void sendPresenceHeartbeat(); }, 60_000);

  window.addEventListener('error', (event) => {
    reportClientError({ source: 'window_error', severity: 'error', errorCode: event.error?.name || 'WINDOW_ERROR', message: event.message || 'Uncaught browser error', stack: event.error?.stack, route: window.location.pathname });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message = String(reason?.message || reason || 'Unhandled promise rejection');
    if (!/WebSocket/i.test(message)) {
      reportClientError({ source: 'unhandled_rejection', severity: 'error', errorCode: reason?.name || 'UNHANDLED_REJECTION', message, stack: reason?.stack, route: window.location.pathname });
    }
  });

  // A deployment can replace hashed chunks while an already-open tab still
  // references the previous build. Recover once by loading the current index
  // instead of leaving lazy-loaded modules permanently broken.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const recoveryKey = 'teqverse:preload-recovery-at';
    const now = Date.now();
    let shouldReload = true;
    try {
      const previousAttempt = Number(window.sessionStorage.getItem(recoveryKey) || 0);
      shouldReload = !previousAttempt || now - previousAttempt > 30_000;
      if (shouldReload) window.sessionStorage.setItem(recoveryKey, String(now));
    } catch {
      // If session storage is blocked, avoid an automatic reload loop.
      shouldReload = false;
    }
    if (shouldReload && !(window as any).__teqversePreloadRecoveryAttempted) {
      (window as any).__teqversePreloadRecoveryAttempted = true;
      window.location.reload();
    } else {
      console.error('[TEQVERSE] A module is still unavailable after automatic build recovery.');
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (
      event.reason &&
      (event.reason.message?.includes('WebSocket') ||
        event.reason.toString?.().includes('WebSocket'))
    ) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
