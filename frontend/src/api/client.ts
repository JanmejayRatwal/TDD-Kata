import { getApiBaseUrl } from '../config/env';
import type { FastAPIValidationErrorItem } from './types';

export const ACCESS_TOKEN_STORAGE_KEY = 'access_token';

export type ApiErrorDetail = string | FastAPIValidationErrorItem[];

/**
 * Structured HTTP error raised when the FastAPI backend responds with non-2xx status.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: ApiErrorDetail;

  constructor(status: number, detail: ApiErrorDetail, message?: string) {
    super(message ?? formatApiErrorDetail(detail, status));
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export function formatApiErrorDetail(detail: ApiErrorDetail, status?: number): string {
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((item) => item.msg).filter(Boolean).join('; ');
  }
  return status ? `Request failed with status ${status}.` : 'Request failed.';
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
}

export interface ApiRequestOptions extends RequestInit {
  /** Whether to attach the Bearer token from storage if present (defaults to true). */
  auth?: boolean;
}

/**
 * Thin fetch wrapper configured with the backend base URL, JSON headers,
 * Bearer token injection, and FastAPI error normalization.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { auth = true, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (rest.body !== undefined && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (auth && !headers.has('Authorization')) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${getApiBaseUrl()}${normalizedPath}`, {
    ...rest,
    headers,
  });

  if (!response.ok) {
    let detail: ApiErrorDetail = response.statusText || `HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { detail?: ApiErrorDetail };
      if (payload && payload.detail !== undefined) {
        detail = payload.detail;
      }
    } catch {
      // Fall back to HTTP status text when the error body is not JSON.
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
