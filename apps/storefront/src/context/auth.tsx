import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, refreshSession, session } from '@/lib/api';
import type { AuthResponse, Me, User } from '@/lib/types';

export type RegisterInput = {
  name: string;
  email?: string;
  phone?: string;
  password: string;
  accountType?: 'PERSONAL' | 'BUSINESS';
  business?: { companyName: string; gstin?: string };
};

type AuthState = {
  user: User | null;
  /** The buyer's company, for business accounts. */
  organisation: Me['organisation'];
  /** Staff accounts belong in the admin portal; the shop points them there. */
  isStaff: boolean;
  /** True until the first session check finishes. */
  checking: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const user = me?.user ?? null;
  const [checking, setChecking] = useState(true);

  // On load, try to resume the session from the refresh credential.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (await refreshSession()) {
        const profile = await api.get<Me>('/auth/me').catch(() => null);
        if (!cancelled && profile) setMe(profile);
      }
      if (!cancelled) setChecking(false);
    })();
    session.onSignedOut(() => setMe(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const accept = useCallback(async (res: AuthResponse) => {
    session.set(res);
    // /auth/me adds the organisation and staff flag to what sign-in returned.
    const profile = await api.get<Me>('/auth/me').catch(() => null);
    setMe(profile ?? { user: res.user, organisation: null, permissions: [], isStaff: res.user.role !== 'CUSTOMER' });
  }, []);

  const login = useCallback(
    async (identifier: string, password: string) => accept(await api.post<AuthResponse>('/auth/login', { identifier, password })),
    [accept],
  );

  const register = useCallback(
    async (input: RegisterInput) =>
      accept(await api.post<AuthResponse>('/auth/register', input)),
    [accept],
  );

  const logout = useCallback(async () => {
    const refreshToken = session.nativeRefreshToken();
    await api.post('/auth/logout', refreshToken ? { refreshToken } : {}).catch(() => undefined);
    session.clear();
    setMe(null);
  }, []);

  return <AuthContext.Provider value={{ user, organisation: me?.organisation ?? null, isStaff: me?.isStaff ?? false, checking, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
