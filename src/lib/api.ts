import {
  createDemoChatWebSocket,
  handleDemoApiFetch,
  isDemoSandboxActive,
} from './demoSandbox';

let inMemoryToken: string | null = null;
let dynamicTokenProvider: (() => Promise<string | null>) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setTokenProvider(provider: (() => Promise<string | null>) | null): void {
  dynamicTokenProvider = provider;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  if (
    isDemoSandboxActive() &&
    !url.startsWith('/api/auth/config') &&
    !url.startsWith('/api/supabase/recheck')
  ) {
    return handleDemoApiFetch<T>(url, options);
  }

  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let token = inMemoryToken;
  if (dynamicTokenProvider) {
    const fresh = await dynamicTokenProvider().catch(() => null);
    if (fresh) {
      token = fresh;
      inMemoryToken = fresh;
    }
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export async function createChatWebSocketAsync(): Promise<WebSocket> {
  if (isDemoSandboxActive()) {
    return createDemoChatWebSocket();
  }
  if (dynamicTokenProvider) {
    const fresh = await dynamicTokenProvider().catch(() => null);
    if (fresh) {
      inMemoryToken = fresh;
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const tokenParam = inMemoryToken ? `?token=${encodeURIComponent(inMemoryToken)}` : '';
  return new WebSocket(`${protocol}//${window.location.host}/ws${tokenParam}`);
}

export function createChatWebSocket(): WebSocket {
  if (isDemoSandboxActive()) {
    return createDemoChatWebSocket();
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const tokenParam = inMemoryToken ? `?token=${encodeURIComponent(inMemoryToken)}` : '';
  return new WebSocket(`${protocol}//${window.location.host}/ws${tokenParam}`);
}
