import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

/**
 * Typed API client with automatic Bearer auth and a refresh-token queue.
 * On 401 it transparently refreshes once and replays the failed request;
 * concurrent 401s share a single in-flight refresh call.
 */

export const API_BASE = import.meta.env.VITE_API_URL ?? "/api/v1";

const ACCESS_KEY = "vhc_access_token";
const REFRESH_KEY = "vhc_refresh_token";

export const tokenStore = {
  get access() {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh: string) {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export const api = axios.create({ baseURL: API_BASE });

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStore.access;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing: Promise<string | null> | null = null;

async function doRefresh(): Promise<string | null> {
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) return null;
  try {
    const res = await axios.post(`${API_BASE}/auth/refresh`, {
      refresh_token: refreshToken,
    });
    const { access_token, refresh_token } = res.data;
    tokenStore.set(access_token, refresh_token);
    return access_token as string;
  } catch {
    tokenStore.clear();
    return null;
  }
}

const SKIP_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/otp/",
  "/auth/google",
  "/auth/apple",
  "/auth/me/mfa",
  "/auth/me/password",
];

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & {
      _retried?: boolean;
    };
    const reqUrl = original?.url ?? "";
    const skipRefresh = SKIP_REFRESH_PATHS.some((p) => reqUrl.includes(p));
    if (error.response?.status === 401 && original && !original._retried && !skipRefresh) {
      original._retried = true;
      refreshing = refreshing ?? doRefresh();
      const newToken = await refreshing.finally(() => {
        refreshing = null;
      });
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
      if (!location.pathname.startsWith("/login") && !location.pathname.startsWith("/register")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export function errMessage(err: unknown, fallback = "Something went wrong"): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return "Cannot reach the backend server — verify the API is running and try again.";
    }
    const detail = (err.response?.data as { detail?: unknown })?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      if (first?.msg) {
        const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1] ?? "") : "";
        return field && field !== "body" ? `${field}: ${first.msg}` : first.msg;
      }
    }
  }
  return fallback;
}

// ------------------------------------------------------------------ types
export interface User {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  is_mfa_enabled: boolean;
  created_at: string;
}

export interface CloneProfile {
  id: string;
  display_name: string | null;
  gender: string | null;
  date_of_birth: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  bmi: number | null;
  body_type: string;
  shoulder_width_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  arm_length_cm: number | null;
  leg_length_cm: number | null;
  inseam_cm: number | null;
  neck_cm: number | null;
  thigh_cm: number | null;
  foot_size_eu: number | null;
  skin_tone: string | null;
  hair_color: string | null;
  hair_type: string | null;
  hair_length: string | null;
  face_shape: string | null;
  eye_color: string | null;
  posture_notes: string | null;
  special_notes: string | null;
  scan_data: Record<string, unknown> | null;
  profile_completeness: number;
  version: number;
}
