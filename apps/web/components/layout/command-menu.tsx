'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { FolderKanban, Search, UserRound, MessageSquare, ListTodo } from 'lucide-react';
import { api } from '@/lib/api';
import type { Project, Task } from '@/lib/types';
import { Avatar } from '@/components/ui/avatar';

interface SearchResults {
  projects: Project[];
  tasks: Task[];
  members: { id: string; name: string; email: string; avatarUrl?: string | null; role: string }[];
  comments: { id: string; body: string; task: { id: string; title: string; projectId: string } }[];
}

export function CommandMenu({ workspaceId, onClose, onOpenTask }: {
  workspaceId: string; onClose: () => void; onOpenTask: (taskId: string) => void;
}) {
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => { inputRef.current?.focus(); }, []);

  const { data, isFetching } = useQuery<SearchResults>({
    queryKey: ['search', workspaceId, q],
    enabled: q.trim().length >= 2,
    queryFn: () => api<SearchResults>(`/workspaces/${workspaceId}/search?q=${encodeURIComponent(q.trim())}`),
  });

  const items: { kind: string; id: string; label: string; sub?: string; icon: React.ReactNode; action: () => void }[] = [];
  (data?.projects ?? []).forEach((p) => items.push({
    kind: 'Project', id: p.id, label: p.name, sub: p.key, icon: <FolderKanban className="size-4" />,
    action: () => { router.push(`/projects/${p.id}`); onClose(); },
  }));
  (data?.tasks ?? []).forEach((t) => items.push({
    kind: 'Task', id: t.id, label: t.title, sub: t.status.replace('_', ' '), icon: <ListTodo className="size-4" />,
    action: () => { onOpenTask(t.id); onClose(); },
  }));
  (data?.members ?? []).forEach((m) => items.push({
    kind: 'Member', id: m.id, label: m.name, sub: m.email, icon: <UserRound className="size-4" />,
    action: () => { router.push('/settings?tab=members'); onClose(); },
  }));
  (data?.comments ?? []).forEach((c) => items.push({
    kind: 'Comment', id: c.id, label: c.body.slice(0, 70), sub: `on ${c.task.title}`, icon: <MessageSquare className="size-4" />,
    action: () => { onOpenTask(c.task.id); onClose(); },
  }));

  useEffect(() => setSelected(0), [q]);

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Search">
      <button aria-label="Close search" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border bg-card shadow-pop">
        <div className="flex items-center gap-2 border-b px-4">
          <Search className="size-4 text-muted-foreground" />
          <input
            ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => Math.min(s + 1, items.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
              if (e.key === 'Enter' && items[selected]) items[selected].action();
            }}
            placeholder="Search projects, tasks, people, comments…" className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" aria-label="Search Nexus"
          />
          <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">ESC</kbd>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {q.trim().length < 2 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Type at least 2 characters to search this workspace.</p>}
          {q.trim().length >= 2 && isFetching && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Searching…</p>}
          {q.trim().length >= 2 && !isFetching && items.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No results for “{q}”.</p>
          )}
          {items.map((item, i) => (
            <button
              key={`${item.kind}-${item.id}`} onMouseEnter={() => setSelected(i)} onClick={item.action}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === selected ? 'bg-accent' : ''}`}
            >
              <span className="text-muted-foreground">{item.icon}</span>
              <span className="flex-1 truncate">{item.label}</span>
              {item.sub && <span className="truncate text-xs text-muted-foreground">{item.sub}</span>}
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{item.kind}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MemberAvatar({ name, url }: { name: string; url?: string | null }) {
  return <Avatar name={name} url={url} size="sm" />;
}
