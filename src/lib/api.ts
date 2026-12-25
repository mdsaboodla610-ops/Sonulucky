const AUTH_TOKEN_KEY = 'sonulucky_auth_token_v1';
const AUTH_USER_KEY = 'sonulucky_auth_user_v1';

function readStoredToken(): string | null {
  try {
    const val = localStorage.getItem(AUTH_TOKEN_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

let memoryToken: string | null = readStoredToken();
let memoryVaultToken: string | null = null;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  if (!memoryToken) {
    memoryToken = readStoredToken();
  }
  return memoryToken;
}

export function setCachedAuthUser<T>(user: T | null): void {
  try {
    if (user) {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(AUTH_USER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedAuthUser<T>(): T | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearPersistentSession(): void {
  setAuthToken(null);
  setCachedAuthUser(null);
  memoryVaultToken = null;
}

export function setVaultToken(token: string | null): void {
  memoryVaultToken = token;
}

export function getVaultToken(): string | null {
  return memoryVaultToken;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { includeVaultToken?: boolean } = {}
): Promise<T> {
  const { includeVaultToken, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (!(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const activeToken = getAuthToken();
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }
  if (includeVaultToken && memoryVaultToken) {
    headers.set('x-vault-token', memoryVaultToken);
  }

  const response = await fetch(url, {
    ...rest,
    headers,
    credentials: 'include',
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (
      response.status === 401 &&
      !url.startsWith('/api/auth/phone') &&
      !url.startsWith('/api/auth/gmail') &&
      !url.startsWith('/api/auth/me')
    ) {
      clearPersistentSession();
      window.dispatchEvent(new CustomEvent('connect:session-expired'));
    }
    throw new ApiError(data?.error || `Request failed (${response.status})`, response.status);
  }
  return data as T;
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadMediaBlob(
  blob: Blob,
  mimeType?: string
): Promise<{ id: string; url: string; mimeType: string; size: number }> {
  const dataBase64 = await fileToBase64(blob);
  return apiFetch('/api/media/upload', {
    method: 'POST',
    body: JSON.stringify({
      mimeType: mimeType || blob.type || 'application/octet-stream',
      dataBase64,
    }),
  });
}
