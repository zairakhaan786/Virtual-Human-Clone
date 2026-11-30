import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type {
  BrandComparisonRow,
  ChatMessage,
  CloneProfile,
  ConversationSummary,
  DashboardData,
  MeasurementHistoryItem,
  MedicalRecord,
  SizeRecommendation,
  TokenPair,
  UserProfile,
  WardrobeItem,
} from '../types/api';

const API_BASE =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:8000/api/v1';

const ACCESS_KEY = 'vhc_access_token';
const REFRESH_KEY = 'vhc_refresh_token';

async function getStored(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function setStored(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteStored(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveTokens(tokens: TokenPair): Promise<void> {
  await setStored(ACCESS_KEY, tokens.access_token);
  await setStored(REFRESH_KEY, tokens.refresh_token);
}

export async function clearTokens(): Promise<void> {
  await deleteStored(ACCESS_KEY);
  await deleteStored(REFRESH_KEY);
}

export async function getAccessToken(): Promise<string | null> {
  return getStored(ACCESS_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return getStored(REFRESH_KEY);
}

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
});

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function rotateRefreshToken(): Promise<string | null> {
  const rt = await getRefreshToken();
  if (!rt) return null;
  try {
    const res = await axios.post<TokenPair>(`${API_BASE}/auth/refresh`, { refresh_token: rt });
    await saveTokens(res.data);
    return res.data.access_token;
  } catch {
    await clearTokens();
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      if (!refreshPromise) {
        refreshPromise = rotateRefreshToken().finally(() => {
          refreshPromise = null;
        });
      }
      const nextToken = await refreshPromise;
      if (nextToken) {
        original.headers.Authorization = `Bearer ${nextToken}`;
        return api(original);
      }
    }
    return Promise.reject(error);
  },
);

export const authApi = {
  register: (payload: {
    email: string;
    password: string;
    full_name?: string;
    consent_given: boolean;
  }) => api.post<TokenPair>('/auth/register', payload),
  login: (payload: { email: string; password: string; totp_code?: string }) =>
    api.post<TokenPair>('/auth/login', payload),
  logout: (refresh_token: string) => api.post('/auth/logout', { refresh_token }),
  me: () => api.get<UserProfile>('/auth/me'),
  getConsent: () =>
    api.get<{ consent_given: boolean; consent_date: string | null }>('/auth/me/consent'),
  updateConsent: (consent_given: boolean) =>
    api.patch<{ consent_given: boolean; consent_date: string | null }>('/auth/me/consent', {
      consent_given,
    }),
  exportData: () => api.get('/auth/export'),
  deleteAccount: () => api.delete('/auth/me'),
};

export const dashboardApi = {
  get: () => api.get<DashboardData>('/dashboard/'),
};

export const cloneApi = {
  get: () => api.get<CloneProfile>('/clone/'),
  update: (payload: Partial<CloneProfile>) => api.patch<CloneProfile>('/clone/', payload),
  history: () => api.get<MeasurementHistoryItem[]>('/clone/measurements/history'),
  sizeRec: () => api.get<SizeRecommendation>('/clone/size-recommendation'),
  uploadFacePhoto: async (uri: string, name = 'face.jpg', type = 'image/jpeg') => {
    const form = new FormData();
    form.append('file', { uri, name, type } as unknown as Blob);
    return api.post('/clone/face-photo', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};

export const fashionApi = {
  wardrobe: () => api.get<WardrobeItem[]>('/fashion/wardrobe'),
  addWardrobe: (payload: { name: string; category: string; brand?: string; size?: string; color?: string }) =>
    api.post<WardrobeItem>('/fashion/wardrobe', payload),
  outfitRec: (payload: { occasion?: string; currency?: string }) =>
    api.post('/fashion/outfit-recommendation', payload),
  compareBrands: (currency = 'INR') =>
    api.get<{ comparisons?: BrandComparisonRow[]; items?: BrandComparisonRow[] }>(
      '/fashion/brands/compare',
      { params: { currency } },
    ),
  convertCurrency: (amount_inr: number, target: string) =>
    api.get<{ converted_amount?: number; formatted?: string; rate?: number }>(
      '/fashion/currency/convert',
      { params: { amount_inr, target } },
    ),
};

export const healthcareApi = {
  records: () => api.get<MedicalRecord[]>('/healthcare/records'),
  uploadRecord: async (params: {
    uri: string;
    fileName: string;
    mimeType: string;
    title: string;
    recordType: string;
  }) => {
    const form = new FormData();
    form.append('title', params.title);
    form.append('record_type', params.recordType);
    form.append('file', {
      uri: params.uri,
      name: params.fileName,
      type: params.mimeType || 'application/octet-stream',
    } as unknown as Blob);
    return api.post<MedicalRecord>('/healthcare/records', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};

export const assistantApi = {
  prompts: () => api.get<{ prompts: string[] }>('/assistant/prompts'),
  conversations: () => api.get<ConversationSummary[]>('/assistant/conversations'),
  messages: (conversationId: string) =>
    api.get<ChatMessage[]>(`/assistant/conversations/${conversationId}/messages`),
  sendChat: async (
    message: string,
    conversationId?: string | null,
  ): Promise<{ reply: string; conversationId?: string }> => {
    const token = await getAccessToken();
    const res = await fetch(`${API_BASE}/assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Chat request failed (${res.status})`);
    }
    const raw = await res.text();
    let reply = '';
    let resolvedConvId = conversationId ?? undefined;
    for (const line of raw.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const evt = JSON.parse(line.slice(6));
        if (evt.delta) reply += String(evt.delta);
        if (evt.conversation_id) resolvedConvId = String(evt.conversation_id);
      } catch {
        // skip non-JSON SSE lines
      }
    }
    return { reply: reply.trim(), conversationId: resolvedConvId };
  },
};
