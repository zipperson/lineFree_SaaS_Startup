'use client';

import { useEffect, useRef } from 'react';

/**
 * Calls `fn` on an interval while the tab is visible. Pauses when the tab is
 * hidden and fires once immediately on becoming visible again, so the dashboard
 * reflects changes made elsewhere (e.g. from the mobile app) without a manual
 * refresh. `fn` should be stable (wrap it in useCallback).
 */
export function usePoll(fn: () => void, intervalMs = 5000): void {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) return;
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') fnRef.current();
      }, intervalMs);
    };
    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fnRef.current(); // refresh immediately when returning to the tab
        start();
      } else {
        stop();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    start();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [intervalMs]);
}
