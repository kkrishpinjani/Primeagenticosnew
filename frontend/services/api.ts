'use client';

import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';

import { useAuthStore } from '@/store/authStore';
import type { TokenPair } from '@/types/auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000/api/v1';

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json' },
});

/**
 * Execution endpoints run real local inference. A single agent turn on a 7B
 * model is ~15-20s on CPU, so a crew of three or a multi-node workflow can
 * exceed five minutes. These paths get their own generous ceiling; everything
 * else keeps the short timeout so genuine outages still surface quickly.
 */
const LONG_RUNNING = /\/(execute|runs?|invoke)\b/;
const LONG_TIMEOUT_MS = 600_000;

/** Bare client for refresh calls — never runs the interceptors below. */
const refreshClient = axios.create({ baseURL: API_BASE_URL, timeout: 15_000 });

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (config.url && LONG_RUNNING.test(config.url)) {
    config.timeout = LONG_TIMEOUT_MS;
  }
  return config;
});

/**
 * Single-flight refresh: concurrent 401s share one refresh request and
 * replay once it resolves, instead of each firing its own.
 */
let refreshInFlight: Promise<string> | null = null;

function runRefresh(refreshToken: string): Promise<string> {
  refreshInFlight ??= refreshClient
    .post<TokenPair>('/auth/refresh', { refreshToken })
    .then(({ data }) => {
      useAuthStore.getState().setSession(data);
      return data.accessToken;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function toApiError(error: AxiosError): ApiError {
  const status = error.response?.status;
  const data = error.response?.data as { detail?: unknown } | undefined;
  const detail = data?.detail;

  let message: string;
  if (typeof detail === 'string') {
    message = detail;
  } else if (Array.isArray(detail) && detail.length > 0) {
    // FastAPI validation errors arrive as a list of {loc, msg, type}.
    message = (detail[0] as { msg?: string }).msg ?? 'Validation failed';
  } else if (error.code === 'ECONNABORTED') {
    message = 'The request timed out. Please try again.';
  } else if (!error.response) {
    message = 'Cannot reach the PrimeAgenticOS API. Is the backend running?';
  } else {
    message = error.message || 'Something went wrong';
  }

  return new ApiError(message, status, detail);
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const isRefreshCall = config?.url?.includes('/auth/refresh');

    if (status === 401 && config && !config._retried && !isRefreshCall) {
      const refreshToken = useAuthStore.getState().refreshToken;

      if (refreshToken) {
        config._retried = true;
        try {
          const accessToken = await runRefresh(refreshToken);
          config.headers.Authorization = `Bearer ${accessToken}`;
          return api.request(config);
        } catch {
          useAuthStore.getState().clearSession();
          if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
            window.location.href = '/login?expired=1';
          }
        }
      } else {
        // No refresh token to try (stale/partial session): clear it and go to
        // login instead of leaving the page stuck on loading placeholders.
        useAuthStore.getState().clearSession();
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
          window.location.href = '/login?expired=1';
        }
      }
    }

    return Promise.reject(toApiError(error));
  },
);

export const get = async <T>(url: string, params?: object): Promise<T> =>
  (await api.get<T>(url, { params })).data;

export const post = async <T>(url: string, body?: unknown): Promise<T> =>
  (await api.post<T>(url, body)).data;

export const put = async <T>(url: string, body?: unknown): Promise<T> =>
  (await api.put<T>(url, body)).data;

export const patch = async <T>(url: string, body?: unknown): Promise<T> =>
  (await api.patch<T>(url, body)).data;

export const remove = async <T>(url: string): Promise<T> =>
  (await api.delete<T>(url)).data;

/**
 * Multipart upload. The Content-Type header is deleted rather than set, so the
 * browser supplies its own with the multipart boundary — setting it by hand
 * produces a body the server cannot parse.
 *
 * Ingestion parses, chunks and embeds inline, so this borrows the long timeout
 * used by the execution endpoints.
 */
export const upload = async <T>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> =>
  (
    await api.post<T>(url, formData, {
      headers: { 'Content-Type': undefined },
      timeout: LONG_TIMEOUT_MS,
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        onProgress(Math.round((event.loaded / event.total) * 100));
      },
    })
  ).data;
