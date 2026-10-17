'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  clearCustomerToken,
  getCustomerToken,
  requestOtp,
  verifyOtp,
} from './public-join-api';

/**
 * Minimal customer session for the public customer web app (/go). Reuses the
 * phone+OTP flow and the `lf_customer_token` key (independent of staff login).
 */
export function useCustomer() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setToken(getCustomerToken());
    setReady(true);
  }, []);

  const sendOtp = useCallback(
    (phone: string) => requestOtp(phone),
    [],
  );

  const verify = useCallback(
    async (phone: string, code: string, name?: string) => {
      const t = await verifyOtp(phone, code, name);
      setToken(t);
      return t;
    },
    [],
  );

  const logout = useCallback(() => {
    clearCustomerToken();
    setToken(null);
  }, []);

  return { token, ready, isLoggedIn: !!token, sendOtp, verify, logout };
}
