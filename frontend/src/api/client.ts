import type { ApiErrorBody } from './types';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === '1' || import.meta.env.VITE_USE_MOCK === 'true';
export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, body: Partial<ApiErrorBody>) {
    super(body.detail ?? `Request failed (${status})`);
    this.status = status;
    this.code = body.code ?? 'error';
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>;
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  /** Return the raw Response (downloads). */
  raw?: boolean;
  signal?: AbortSignal;
}

export function buildQuery(q?: Query): string {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

type MockHandler = (method: Method, path: string, query: URLSearchParams, body: unknown) => Promise<Response>;
let mockHandler: MockHandler | null = null;
async function getMock(): Promise<MockHandler> {
  if (!mockHandler) mockHandler = (await import('./mock')).handleMockRequest;
  return mockHandler;
}

/** Listeners notified on 401 so the UI can drop admin state. */
const unauthorizedListeners = new Set<() => void>();
export const onUnauthorized = (fn: () => void) => {
  unauthorizedListeners.add(fn);
  return () => unauthorizedListeners.delete(fn);
};

export async function request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
  const qs = buildQuery(opts.query);
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  let res: Response;
  if (USE_MOCK) {
    const handler = await getMock();
    res = await handler(method, path, new URLSearchParams(qs.slice(1)), opts.body);
  } else {
    res = await fetch(`${API_BASE}${path}${qs}`, {
      method,
      credentials: 'include',
      signal: opts.signal,
      headers: opts.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
    });
  }
  if (!res.ok) {
    let body: Partial<ApiErrorBody> = {};
    try {
      const j = await res.json();
      body = typeof j?.detail === 'string' ? j : { detail: JSON.stringify(j?.detail ?? j), code: j?.code };
    } catch {
      /* non-JSON error */
    }
    if (res.status === 401) unauthorizedListeners.forEach((fn) => fn());
    throw new ApiError(res.status, body);
  }
  if (opts.raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const http = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown, query?: Query) => request<T>('POST', path, { body, query }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body }),
  del: <T = void>(path: string) => request<T>('DELETE', path),
};

/** Build a URL for a browser-handled download (export.xlsx, backup). */
export function downloadUrl(path: string, query?: Query): string {
  return `${API_BASE}${path}${buildQuery(query)}`;
}

/** Trigger a file download via fetch (works in mock mode too). */
export async function downloadFile(path: string, filename: string, query?: Query): Promise<void> {
  const res = await request<Response>('GET', path, { query, raw: true });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
