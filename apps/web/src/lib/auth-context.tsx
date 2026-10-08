'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  apiFetch,
  clearToken,
  getRefreshToken,
  getToken,
  setAuthExpiredHandler,
  setTokens,
} from './api';
import type { AuthResult, StaffAccount } from './types';

export interface BusinessSignupInput {
  businessName: string;
  ownerName: string;
  email: string;
  password: string;
}

interface AuthContextValue {
  account: StaffAccount | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (input: BusinessSignupInput) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// JWT payload returned by GET /auth/me for a staff token.
interface MePayload {
  sub: string;
  type: 'staff' | 'customer';
  businessId?: string;
  role?: StaffAccount['role'];
  email?: string;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<StaffAccount | null>(null);
  const [loading, setLoading] = useState(true);

  // If a refresh fails irrecoverably mid-session, drop the account so the
  // dashboard layout bounces to /login.
  useEffect(() => {
    setAuthExpiredHandler(() => setAccount(null));
    return () => setAuthExpiredHandler(null);
  }, []);

  // On mount, if we have a token (or a refresh token), hydrate the account.
  useEffect(() => {
    if (!getToken() && !getRefreshToken()) {
      setLoading(false);
      return;
    }
    apiFetch<MePayload>('/auth/me')
      .then((me) => {
        if (me.type === 'staff' && me.businessId && me.role && me.email) {
          setAccount({
            id: me.sub,
            type: 'staff',
            name: null,
            role: me.role,
            businessId: me.businessId,
            email: me.email,
          });
        } else {
          clearToken();
        }
      })
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiFetch<AuthResult>('/auth/staff/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
    setTokens(result.accessToken, result.refreshToken);
    setAccount(result.account);
  }, []);

  const signup = useCallback(async (input: BusinessSignupInput) => {
    const result = await apiFetch<AuthResult>('/auth/business/signup', {
      method: 'POST',
      body: input,
      auth: false,
    });
    setTokens(result.accessToken, result.refreshToken);
    setAccount(result.account);
  }, []);

  const logout = useCallback(() => {
    // Best-effort server-side revocation of the refresh token.
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      void apiFetch('/auth/logout', {
        method: 'POST',
        body: { refreshToken },
        auth: false,
      }).catch(() => {});
    }
    clearToken();
    setAccount(null);
  }, []);

  return (
    <AuthContext.Provider value={{ account, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
