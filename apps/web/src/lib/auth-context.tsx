'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch, clearToken, getToken, setToken } from './api';
import type { AuthResult, StaffAccount } from './types';

interface AuthContextValue {
  account: StaffAccount | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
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

  // On mount, if we have a token, validate it and hydrate the account.
  useEffect(() => {
    const token = getToken();
    if (!token) {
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
    setToken(result.accessToken);
    setAccount(result.account);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setAccount(null);
  }, []);

  return (
    <AuthContext.Provider value={{ account, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
