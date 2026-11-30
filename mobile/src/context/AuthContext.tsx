import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, clearTokens, getAccessToken, getRefreshToken, saveTokens } from '../api/client';
import type { UserProfile } from '../types/api';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string, totpCode?: string) => Promise<void>;
  register: (email: string, password: string, fullName: string, consentGiven: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await authApi.me();
      setUser(res.data);
    } catch {
      await clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string, totpCode?: string) => {
    const res = await authApi.login({
      email,
      password,
      ...(totpCode ? { totp_code: totpCode } : {}),
    });
    await saveTokens(res.data);
    const me = await authApi.me();
    setUser(me.data);
  };

  const register = async (
    email: string,
    password: string,
    fullName: string,
    consentGiven: boolean,
  ) => {
    const res = await authApi.register({
      email,
      password,
      full_name: fullName,
      consent_given: consentGiven,
    });
    await saveTokens(res.data);
    const me = await authApi.me();
    setUser(me.data);
  };

  const logout = async () => {
    const rt = await getRefreshToken();
    if (rt) {
      try {
        await authApi.logout(rt);
      } catch {
        // ensure local tokens are cleared regardless of network status
      }
    }
    await clearTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
