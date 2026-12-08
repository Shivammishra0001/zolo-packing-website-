import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, refreshSession, session } from '@/lib/api';
import type { AuthResponse, Me, Permission } from '@/lib/types';

type AuthState = {
  me: Me | null;
  /** True until the first session check finishes. */
  checking: boolean;
  can: (permission: Permission) => boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/**
 * Staff session. Permissions come from /auth/me and only decide what the portal shows; the API checks
 * them again on every request, so hiding a button is never the only protection.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (await refreshSession()) {
        const profile = await api.get<Me>('/auth/me').catch(() => null);
        if (!cancelled && profile?.isStaff) setMe(profile);
      }
      if (!cancelled) setChecking(false);
    })();
    session.onSignedOut(() => setMe(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await api.post<AuthResponse>('/auth/login', { identifier, password });
    session.set(res);
    setMe(await api.get<Me>('/auth/me'));
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    session.clear();
    setMe(null);
  }, []);

  const can = useCallback((p: Permission) => me?.permissions.includes(p) ?? false, [me]);

  return <AuthContext.Provider value={{ me, checking, can, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
