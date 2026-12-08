import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, refreshSession, session } from '@/lib/api';
import type { AuthResponse, User } from '@/lib/types';

type AuthState = {
  user: User | null;
  /** True until the first session check finishes. */
  checking: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: { name: string; email?: string; phone?: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  // On load, try to resume the session from the refresh credential.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (await refreshSession()) {
        const me = await api.get<{ user: User }>('/auth/me').catch(() => null);
        if (!cancelled && me) setUser(me.user);
      }
      if (!cancelled) setChecking(false);
    })();
    session.onSignedOut(() => setUser(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const accept = useCallback((res: AuthResponse) => {
    session.set(res);
    setUser(res.user);
  }, []);

  const login = useCallback(
    async (identifier: string, password: string) => accept(await api.post<AuthResponse>('/auth/login', { identifier, password })),
    [accept],
  );

  const register = useCallback(
    async (input: { name: string; email?: string; phone?: string; password: string }) =>
      accept(await api.post<AuthResponse>('/auth/register', input)),
    [accept],
  );

  const logout = useCallback(async () => {
    const refreshToken = session.nativeRefreshToken();
    await api.post('/auth/logout', refreshToken ? { refreshToken } : {}).catch(() => undefined);
    session.clear();
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, checking, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
