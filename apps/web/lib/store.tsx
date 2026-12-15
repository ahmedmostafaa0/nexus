'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { api, getAccessToken, loadTokens, setTokens } from './api';
import type { User, Workspace } from './types';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    const { accessToken } = loadTokens();
    if (!accessToken) { setLoading(false); return; }
    api<User>('/me').then(setUser).catch(() => setTokens(null, null)).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api<{ user: User; accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
    setTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const data = await api<{ user: User; accessToken: string; refreshToken: string }>('/auth/register', {
      method: 'POST', body: JSON.stringify({ name, email, password }),
    });
    setTokens(data.accessToken, data.refreshToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const { refreshToken } = loadTokens();
    try { await api('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }); } catch { /* noop */ }
    setTokens(null, null);
    setUser(null);
    qc.clear();
    router.push('/login');
  }, [router, qc]);

  const refreshUser = useCallback(async () => {
    try { setUser(await api<User>('/me')); } catch { /* keep stale */ }
  }, []);

  const value = useMemo(() => ({ user, loading, login, register, logout, refreshUser }), [user, loading, login, register, logout, refreshUser]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

interface WorkspaceState {
  workspaces: Workspace[];
  current: Workspace | null;
  setCurrentId: (id: string) => void;
  isLoading: boolean;
  refetch: () => void;
}

const WorkspaceCtx = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [currentId, setCurrentIdState] = useState<string | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    try { setCurrentIdState(localStorage.getItem('nexus.workspaceId')); } catch { /* noop */ }
  }, []);

  const query = useQuery<Workspace[]>({
    queryKey: ['workspaces'],
    enabled: !!user,
    queryFn: () => api<Workspace[]>('/workspaces'),
  });

  const workspaces = useMemo(() => query.data ?? [], [query.data]);
  const current = workspaces.find((w) => w.id === currentId) ?? workspaces[0] ?? null;

  useEffect(() => {
    if (current && current.id !== currentId) {
      setCurrentIdState(current.id);
      try { localStorage.setItem('nexus.workspaceId', current.id); } catch { /* noop */ }
    }
  }, [current, currentId]);

  // Realtime: join current workspace room, invalidate queries on events.
  // Depend on ids (not the re-derived objects) so the socket reconnects only
  // when the workspace/user identity actually changes.
  const currentWorkspaceId = current?.id ?? null;
  const currentUserId = user?.id ?? null;
  useEffect(() => {
    if (!currentWorkspaceId || !currentUserId) return;
    const token = getAccessToken();
    if (!token) return;
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000';
    const socket: Socket = io(socketUrl, { auth: { token }, transports: ['websocket', 'polling'] });
    const join = () => { socket.emit('workspace:join', { workspaceId: currentWorkspaceId }, () => undefined); };
    socket.on('connect', join);
    const invalidate = () => {
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
    };
    socket.on('task:created', invalidate);
    socket.on('task:updated', invalidate);
    socket.on('task:deleted', invalidate);
    socket.on('comment:created', invalidate);
    socket.on('comment:deleted', invalidate);
    socket.on('project:created', invalidate);
    socket.on('project:updated', invalidate);
    socket.on('project:deleted', invalidate);
    socket.on('notification:new', invalidate);
    return () => { socket.disconnect(); };
  }, [currentWorkspaceId, currentUserId, qc]);

  const setCurrentId = useCallback((id: string) => {
    setCurrentIdState(id);
    try { localStorage.setItem('nexus.workspaceId', id); } catch { /* noop */ }
  }, []);

  const refetchWorkspaces = query.refetch;
  const value = useMemo<WorkspaceState>(() => ({
    workspaces, current, setCurrentId, isLoading: query.isLoading,
    refetch: () => { void refetchWorkspaces(); },
  }), [workspaces, current, setCurrentId, query.isLoading, refetchWorkspaces]);

  return <WorkspaceCtx.Provider value={value}>{children}</WorkspaceCtx.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceCtx);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
