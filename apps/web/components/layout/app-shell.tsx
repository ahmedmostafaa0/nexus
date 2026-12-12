'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Bell, CheckSquare, ChevronDown, FolderKanban, Inbox, LayoutDashboard,
  LogOut, Menu, Plus, Search, Settings, X,
} from 'lucide-react';
import { useAuth, useWorkspace } from '@/lib/store';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { CommandMenu } from './command-menu';
import { TaskDetail } from '@/components/tasks/task-detail';
import { useLabels } from '@/components/tasks/task-form';
import { ProjectForm } from '@/components/projects/project-form';
import type { Member } from '@/lib/types';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/projects', label: 'Projects', icon: FolderKanban },
  { href: '/my-tasks', label: 'My Tasks', icon: CheckSquare },
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { workspaces, current, setCurrentId } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);

  const notifications = useQuery<{ unreadCount: number }>({
    queryKey: ['notifications-count'],
    enabled: !!user,
    refetchInterval: 30_000,
    queryFn: () => api<{ unreadCount: number }>('/notifications?limit=1'),
  });

  const members = useQuery<Member[]>({
    queryKey: ['members', current?.id],
    enabled: !!current,
    queryFn: () => api<Member[]>(`/workspaces/${current!.id}/members`),
  });
  const labels = useLabels(current?.id);

  // Task deep-links: /projects/:id?task=<id> handled by project page; also support global ?task=
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('task');
    if (t) setOpenTaskId(t);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const unread = notifications.data?.unreadCount ?? 0;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/10 px-4 py-4">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">N</span>
          <span className="text-[15px] font-semibold tracking-tight">Nexus</span>
        </Link>
        {/* Workspace switcher */}
        <div className="relative mt-4">
          <button
            onClick={() => setWsMenuOpen((v) => !v)}
            className="flex w-full items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-left text-sm hover:bg-white/10"
            aria-haspopup="listbox" aria-expanded={wsMenuOpen}
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-white" style={{ backgroundColor: current?.color ?? '#6366f1' }}>
              {current?.name?.charAt(0) ?? '?'}
            </span>
            <span className="flex-1 truncate font-medium">{current?.name ?? 'Select workspace'}</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </button>
          {wsMenuOpen && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border bg-card text-foreground shadow-pop" role="listbox">
              {workspaces.map((w) => (
                <button
                  key={w.id} role="option" aria-selected={w.id === current?.id}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                  onClick={() => { setCurrentId(w.id); setWsMenuOpen(false); setMobileOpen(false); }}
                >
                  <span className="flex size-5 items-center justify-center rounded text-[10px] font-bold text-white" style={{ backgroundColor: w.color ?? '#6366f1' }}>{w.name.charAt(0)}</span>
                  <span className="flex-1 truncate">{w.name}</span>
                  <span className="text-[10px] uppercase text-muted-foreground">{w.role}</span>
                </button>
              ))}
              <button className="flex w-full items-center gap-2 border-t px-3 py-2 text-left text-sm text-primary hover:bg-accent"
                onClick={() => { setWsMenuOpen(false); router.push('/settings?tab=workspace'); }}>
                <Plus className="size-3.5" /> New workspace
              </button>
            </div>
          )}
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Primary">
        {NAV.map((item) => {
          const active = pathname === item.href || (item.href === '/projects' && pathname.startsWith('/projects'));
          return (
            <Link
              key={item.href} href={item.href} onClick={() => setMobileOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                active ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white',
              )}
            >
              <item.icon className="size-4" />
              {item.label}
              {item.href === '/inbox' && unread > 0 && (
                <span className="ml-auto rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{unread}</span>
              )}
            </Link>
          );
        })}
        <div className="pt-4">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/40">Workspace</p>
          <button onClick={() => { setNewProjectOpen(true); setMobileOpen(false); }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white">
            <Plus className="size-4" /> New project
          </button>
        </div>
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="relative">
          <button onClick={() => setUserMenuOpen((v) => !v)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-white/5" aria-haspopup="menu" aria-expanded={userMenuOpen}>
            <Avatar name={user?.name ?? '?'} url={user?.avatarUrl} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-white">{user?.name}</span>
              <span className="block truncate text-xs text-white/50">{user?.email}</span>
            </span>
            <ChevronDown className="size-3.5 text-white/50" />
          </button>
          {userMenuOpen && (
            <div className="absolute bottom-full left-0 right-0 z-20 mb-1 rounded-lg border bg-card text-foreground shadow-pop" role="menu">
              <button className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-accent" onClick={() => { setUserMenuOpen(false); router.push('/settings?tab=profile'); }}>
                <Settings className="size-3.5" /> Profile settings
              </button>
              <button className="flex w-full items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-accent" onClick={() => { void logout(); }}>
                <LogOut className="size-3.5" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 bg-sidebar text-sidebar-foreground lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 bg-sidebar text-sidebar-foreground shadow-pop">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </Button>
          <button
            onClick={() => setSearchOpen(true)}
            className="hidden h-9 max-w-sm flex-1 items-center gap-2 rounded-md border bg-muted/50 px-3 text-sm text-muted-foreground hover:bg-muted sm:flex"
            aria-label="Open search"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Search Nexus…</span>
            <kbd className="rounded border bg-background px-1.5 py-0.5 text-[10px]">⌘K</kbd>
          </button>
          <div className="flex-1 sm:hidden" />
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="icon" className="sm:hidden" onClick={() => setSearchOpen(true)} aria-label="Search"><Search className="size-4" /></Button>
            <Link href="/inbox" aria-label={`Inbox, ${unread} unread`} className="relative inline-flex size-9 items-center justify-center rounded-md hover:bg-accent">
              <Bell className="size-4" />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-destructive" />}
            </Link>
            <ThemeToggle />
            <Button size="sm" className="ml-1 hidden sm:inline-flex" onClick={() => setNewProjectOpen(true)}>
              <Plus className="size-3.5" /> New project
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>

      {searchOpen && current && (
        <CommandMenu workspaceId={current.id} onClose={() => setSearchOpen(false)} onOpenTask={(id) => setOpenTaskId(id)} />
      )}
      {openTaskId && current && (
        <TaskDetail workspaceId={current.id} taskId={openTaskId} members={members.data ?? []} labels={labels.data ?? []} onClose={() => setOpenTaskId(null)} />
      )}
      {newProjectOpen && current && (
        <ProjectForm open={newProjectOpen} onClose={() => setNewProjectOpen(false)} workspaceId={current.id} />
      )}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function XIcon() { return <X className="size-4" />; }
