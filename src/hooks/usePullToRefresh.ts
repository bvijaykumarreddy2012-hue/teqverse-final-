import { useEffect, useRef, useState } from 'react';

interface UsePullToRefreshOptions {
  enabled?: boolean;
  thresholdPx?: number;
  maxPullPx?: number;
  onRefresh: () => Promise<void> | void;
}

export interface PullToRefreshState {
  pullDistance: number;
  isPulling: boolean;
  isRefreshing: boolean;
  readyToRelease: boolean;
}

function isInteractiveOrEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'option') {
    return true;
  }
  if (target.closest('[role="dialog"], [data-no-pull-refresh="true"], form[data-dirty="true"]')) {
    return true;
  }
  return false;
}

function hasActiveFocusedFormInput(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  const tag = active.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || active.isContentEditable;
}

/**
 * Lightweight touch pull-to-refresh hook for mobile web & Android WebView.
 * - Activates only when scrolled to the very top of the page.
 * - Protects unsaved form inputs and active modal dialogs from accidental refreshes.
 * - Prevents duplicate concurrent refreshes via an internal lock + cooldown.
 */
export function usePullToRefresh({
  enabled = true,
  thresholdPx = 72,
  maxPullPx = 112,
  onRefresh
}: UsePullToRefreshOptions): PullToRefreshState {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const refreshingLockRef = useRef(false);
  const lastRefreshAtRef = useRef(0);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleTouchStart = (e: TouchEvent) => {
      if (refreshingLockRef.current) return;
      if (e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (isInteractiveOrEditableElement(e.target) || hasActiveFocusedFormInput()) return;
      startYRef.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || refreshingLockRef.current) return;
      if (window.scrollY > 2) {
        startYRef.current = null;
        setPullDistance(0);
        setIsPulling(false);
        return;
      }
      const deltaY = e.touches[0].clientY - startYRef.current;
      if (deltaY <= 8) {
        setPullDistance(0);
        setIsPulling(false);
        return;
      }
      const damped = Math.min(maxPullPx, Math.round(deltaY * 0.55));
      setIsPulling(true);
      setPullDistance(damped);
    };

    const handleTouchEnd = () => {
      if (startYRef.current === null) return;
      const shouldTrigger = pullDistance >= thresholdPx && !refreshingLockRef.current;
      startYRef.current = null;
      setIsPulling(false);
      setPullDistance(0);

      const now = Date.now();
      if (shouldTrigger && now - lastRefreshAtRef.current >= 4000) {
        refreshingLockRef.current = true;
        lastRefreshAtRef.current = now;
        setIsRefreshing(true);
        Promise.resolve(onRefreshRef.current())
          .catch((err) => console.warn('[PullToRefresh] Refresh notice:', err))
          .finally(() => {
            setTimeout(() => {
              refreshingLockRef.current = false;
              setIsRefreshing(false);
            }, 350);
          });
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [enabled, thresholdPx, maxPullPx, pullDistance]);

  return {
    pullDistance,
    isPulling,
    isRefreshing,
    readyToRelease: pullDistance >= thresholdPx
  };
}
