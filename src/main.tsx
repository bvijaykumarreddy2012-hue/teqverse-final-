import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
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
      // Storage can be disabled; the page-level guard still prevents loops.
      shouldReload = !(window as any).__teqversePreloadRecoveryAttempted;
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
