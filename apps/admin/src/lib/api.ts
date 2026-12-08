// The one HTTP client for the Zolo API (apps/api), admin portal edition. Every call goes through request().
//
// Auth: the access token lives in memory only. The refresh token is an HttpOnly cookie (zp_admin_rt) the API
// sets for the `X-Client: admin` client, separate from the shop's cookie. The API refuses non-staff sign-in here.

const API_BASE = (import.meta.env.VITE_API_BASE_URL?.trim() || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken: string | null = null;
let nativeRefreshToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let signedOutListener: (() => void) | null = null;

// A non-secret hint that this device signed in before. Without it there is no refresh cookie to
// trade, so visitors who never signed in skip the refresh call (and its 401) on every page load.
const SESSION_HINT = 'zp-admin-has-session';
const hasSessionHint = () => localStorage.getItem(SESSION_HINT) === '1';

export const session = {
  set(tokens: { accessToken: string; refreshToken?: string }) {
    accessToken = tokens.accessToken;
    if (tokens.refreshToken) nativeRefreshToken = tokens.refreshToken;
    localStorage.setItem(SESSION_HINT, '1');
  },
  clear() {
    accessToken = null;
    nativeRefreshToken = null;
    localStorage.removeItem(SESSION_HINT);
  },
  /** Called when a refresh fails mid-session, so the app can show the signed-out state. */
  onSignedOut(fn: () => void) {
    signedOutListener = fn;
  },
  nativeRefreshToken: () => nativeRefreshToken,
};

const clientHeaders = (): Record<string, string> => ({ 'X-Client': 'admin' });

/** Trades the refresh credential for a new access token. Concurrent callers share one attempt. */
export function refreshSession(): Promise<boolean> {
  if (!hasSessionHint() && !nativeRefreshToken) return Promise.resolve(false);
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...clientHeaders() },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        session.clear();
        return false;
      }
      session.set(await res.json());
      return true;
    } catch {
      return false; // offline: keep whatever we have
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

export async function request<T>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...clientHeaders(), ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK', "You're offline or the server can't be reached. Check your connection and try again.");
  }

  // Expired access token: refresh once, then replay the request.
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request<T>(path, options, true);
    signedOutListener?.();
  }

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(res.status, err?.code ?? 'HTTP_ERROR', err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return body as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>(path, { method: 'POST', body: body ?? {}, headers }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

/** A human message for any thrown value. */
export const errorMessage = (error: unknown) => {
  if (error instanceof ApiError && error.code === 'VALIDATION_FAILED') {
    // "business.gstin: Enter a valid GSTIN" → "Enter a valid GSTIN"
    return error.message.replace(/^[\w.[\]]+:\s*/, '');
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
};
