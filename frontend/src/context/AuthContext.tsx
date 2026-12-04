import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, tokenStore, type User } from "../api/client";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, totp?: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  handleGoogleCallback: (code: string) => Promise<void>;
  sendOtp: (phone: string) => Promise<void>;
  verifyOtp: (phone: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export interface RegisterPayload {
  email?: string;
  phone?: string;
  password?: string;
  full_name?: string;
  consent_given: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const me = await api.get<User>("/auth/me");
    setUser(me.data);
  }, []);

  useEffect(() => {
    if (!tokenStore.access && !tokenStore.refresh) {
      setLoading(false);
      return;
    }
    api
      .get<User>("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => {
        tokenStore.clear();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const persistTokens = (data: { access_token: string; refresh_token: string }) => {
    tokenStore.set(data.access_token, data.refresh_token);
  };

  const login = useCallback(
    async (email: string, password: string, totp?: string) => {
      const res = await api.post("/auth/login", { email, password, totp_code: totp });
      persistTokens(res.data);
      const me = await api.get<User>("/auth/me");
      setUser(me.data);
    },
    []
  );

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await api.post("/auth/register", payload);
    persistTokens(res.data);
    const me = await api.get<User>("/auth/me");
    setUser(me.data);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const res = await api.get("/auth/google");
    window.location.href = res.data.authorize_url as string;
  }, []);

  const handleGoogleCallback = useCallback(async (code: string) => {
    const res = await api.post("/auth/google/callback", { code });
    persistTokens(res.data);
    const me = await api.get<User>("/auth/me");
    setUser(me.data);
  }, []);

  const sendOtp = useCallback(async (phone: string) => {
    await api.post("/auth/otp/send", { phone });
  }, []);

  const verifyOtp = useCallback(async (phone: string, code: string) => {
    const res = await api.post("/auth/otp/verify", { phone, code });
    persistTokens(res.data);
    const me = await api.get<User>("/auth/me");
    setUser(me.data);
  }, []);

  const logout = useCallback(async () => {
    const access = tokenStore.access;
    const refresh = tokenStore.refresh;
    try {
      if (refresh && access) {
        await api.post(
          "/auth/logout",
          { refresh_token: refresh },
          { headers: { Authorization: `Bearer ${access}` } }
        );
      }
    } catch {
      // ensure local tokens are always cleared even if session already expired
    } finally {
      tokenStore.clear();
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      register,
      loginWithGoogle,
      handleGoogleCallback,
      sendOtp,
      verifyOtp,
      logout,
      refreshUser,
    }),
    [
      user,
      loading,
      login,
      register,
      loginWithGoogle,
      handleGoogleCallback,
      sendOtp,
      verifyOtp,
      logout,
      refreshUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
