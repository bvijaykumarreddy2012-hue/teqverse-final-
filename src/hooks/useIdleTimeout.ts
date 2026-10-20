import { useState, useEffect, useRef, useCallback } from 'react';

const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes in milliseconds
const WARNING_BEFORE_TIMEOUT_MS = 60 * 1000; // Show warning 60 seconds before logout

interface UseIdleTimeoutOptions {
  onTimeout: () => void;
  timeoutMs?: number;
  warningMs?: number;
  isEnabled?: boolean;
}

export function useIdleTimeout({
  onTimeout,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  warningMs = WARNING_BEFORE_TIMEOUT_MS,
  isEnabled = true
}: UseIdleTimeoutOptions) {
  const [isWarningVisible, setIsWarningVisible] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(Math.round(warningMs / 1000));
  const lastActivityRef = useRef<number>(Date.now());
  const timerRef = useRef<any>(null);
  const intervalRef = useRef<any>(null);

  const resetTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIsWarningVisible(false);
    setSecondsRemaining(Math.round(warningMs / 1000));
  }, [warningMs]);

  useEffect(() => {
    if (!isEnabled) {
      setIsWarningVisible(false);
      return;
    }

    const activityEvents = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
      'wheel',
      'click'
    ];

    // Throttle activity updates
    let lastHandled = 0;
    const handleUserActivity = () => {
      const now = Date.now();
      if (now - lastHandled > 1000) {
        lastHandled = now;
        lastActivityRef.current = now;
        if (isWarningVisible) {
          setIsWarningVisible(false);
        }
      }
    };

    activityEvents.forEach(event => {
      window.addEventListener(event, handleUserActivity, { passive: true });
    });

    // Check idle interval every 1 second
    intervalRef.current = setInterval(() => {
      const idleTime = Date.now() - lastActivityRef.current;

      if (idleTime >= timeoutMs) {
        setIsWarningVisible(false);
        clearInterval(intervalRef.current);
        onTimeout();
      } else if (idleTime >= timeoutMs - warningMs) {
        const remaining = Math.max(0, Math.ceil((timeoutMs - idleTime) / 1000));
        setSecondsRemaining(remaining);
        setIsWarningVisible(true);
      } else {
        setIsWarningVisible(false);
      }
    }, 1000);

    return () => {
      activityEvents.forEach(event => {
        window.removeEventListener(event, handleUserActivity);
      });
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isEnabled, timeoutMs, warningMs, onTimeout, isWarningVisible]);

  return {
    isWarningVisible,
    secondsRemaining,
    resetTimer
  };
}
