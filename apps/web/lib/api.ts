'use client';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

let accessToken: string | null = null;
let refreshToken: string | null = null;

export function setTokens(at: string | null, rt: string | null) {
  accessToken = at;
  refreshToken = rt;
  try {
    if (at) localStorage.setItem('nexus.accessToken', at); else localStorage.removeItem('nexus.accessToken');
    if (rt) localStorage.setItem('nexus.refreshToken', rt); else localStorage.removeItem('nexus.refreshToken');
  } catch { /* storage unavailable */ }
}

export function loadTokens() {
  try {
    accessToken = localStorage.getItem('nexus.accessToken');
    refreshToken = localStorage.getItem('nexus.refreshToken');
  } catch { /* ignore */ }
  return { accessToken, refreshToken };
}

export function getAccessToken() {
  if (!accessToken) loadTokens();
  return accessToken;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function rawFetch(path: string, init: RequestInit): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

async function tryRefresh(): Promise<boolean> {
  loadTokens();
  if (!refreshToken) return false;
  try {
    const res = await rawFetch('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    if (!res.ok) return false;
    const data = await res.json();
    setTokens(data.accessToken, data.refreshToken);
    return true;
  } catch { return false; }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const doFetch = (t: string | null) => rawFetch(path, {
    ...init,
    headers: { ...(init.headers ?? {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
  });
  let res = await doFetch(token);
  if (res.status === 401 && token) {
    if (await tryRefresh()) {
      res = await doFetch(getAccessToken());
    }
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (Array.isArray(body.message)) message = body.message.join(', ');
      else if (typeof body.message === 'string') message = body.message;
    } catch { /* keep default */ }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export async function apiUpload<T = unknown>(path: string, form: FormData): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) {
    let message = `Upload failed (${res.status})`;
    try { const b = await res.json(); if (b.message) message = b.message; } catch { /* noop */ }
    throw new ApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export function downloadUrl(workspaceId: string, fileId: string) {
  return `${API_URL}/workspaces/${workspaceId}/files/${fileId}/download`;
}

/** Download with Authorization header (fetch → blob), since plain <a href> can't send it. */
export async function downloadFile(workspaceId: string, fileId: string, filename: string) {
  const token = getAccessToken();
  const res = await fetch(downloadUrl(workspaceId, fileId), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, 'Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
