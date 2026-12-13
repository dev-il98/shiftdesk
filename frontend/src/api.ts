import type { User } from './types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// sessionStorage: the token disappears when the tab closes.
let token: string | null = sessionStorage.getItem('token');
let onUnauthorized: () => void = () => {};

export const setToken = (t: string | null) => {
  token = t;
  if (t) sessionStorage.setItem('token', t);
  else sessionStorage.removeItem('token');
};
export const hasToken = () => token !== null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function raw(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    // A 401 on login just means bad credentials; elsewhere it means the session ended.
    if (res.status === 401 && path !== '/auth/login') onUnauthorized();
    throw new ApiError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? res.statusText);
  }
  return res;
}

async function json<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await raw(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  get: <T,>(path: string) => json<T>(path),
  post: <T,>(path: string, body?: unknown) => json<T>(path, 'POST', body ?? {}),
  del: (path: string) => json<void>(path, 'DELETE'),
  login: (email: string, password: string) =>
    json<{ token: string; user: User; timezone: string }>('/auth/login', 'POST', { email, password }),
  me: () => json<{ user: User; timezone: string }>('/auth/me'),
  async downloadCsv(month: string) {
    const res = await raw(`/reports/attendance.csv?month=${month}`);
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `attendance-${month}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  },
};
