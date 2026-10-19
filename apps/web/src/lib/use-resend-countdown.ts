'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Matches the server's OTP cooldown (OTP_REQUEST_COOLDOWN_SECONDS, default
// 100s). Kept in sync manually; if the server value changes, update this.
export const OTP_RESEND_SECONDS = 100;

/**
 * A simple resend cooldown timer for OTP screens. Call `start()` right after a
 * code is sent; `seconds` counts down to 0 and `canResend` flips true when the
 * cooldown elapses. Lets the UI disable "resend" and show the remaining time
 * instead of letting the user hit the server's 429.
 */
export function useResendCountdown(initial = OTP_RESEND_SECONDS) {
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const start = useCallback(
    (from: number = initial) => {
      clear();
      setSeconds(from);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s <= 1) {
            clear();
            return 0;
          }
          return s - 1;
        });
      }, 1000);
    },
    [clear, initial],
  );

  // Tidy up the interval on unmount.
  useEffect(() => clear, [clear]);

  return { seconds, canResend: seconds === 0, start };
}
