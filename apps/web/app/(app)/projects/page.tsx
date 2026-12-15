'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, FolderKanban, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/store';
import { usePersistentBoolean } from '@/lib/use-preference';
import type { Project } from '@/lib/types';
import { PageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PriorityBadge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/empty-state';
import { ProjectForm } from '@/components/projects/project-form';
import { formatDate } from '@/lib/utils';

export default function ProjectsPage() {
  const { current } = useWorkspace();
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  // User preference (not ephemeral view state): persisted so opening an
  // archived project and coming back — or refreshing — keeps it enabled.
  // Only an explicit toggle changes it.
  const [showArchived, setShowArchived] = usePersistentBoolean('nexus.projects.showArchived');
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: projects, isLoading, isError, error, refetch } = useQuery<Project[]>({
    queryKey: ['projects', current?.id, showArchived],
    enabled: !!current,
    queryFn: () => api<Project[]>(`/workspaces/${current!.id}/projects?archived=${showArchived}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['projects'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const onActionError = (err: unknown) => {
    setPendingDelete(null);
    setActionError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
  };
  const archiveProject = useMutation({
    mutationFn: (p: Project) => api(`/workspaces/${current!.id}/projects/${p.id}/archive`, { method: 'POST' }),
    onSuccess: invalidate,
    onError: onActionError,
  });
  const restoreProject = useMutation({
    mutationFn: (p: Project) => api(`/workspaces/${current!.id}/projects/${p.id}/restore`, { method: 'POST' }),
    onSuccess: invalidate,
    onError: onActionError,
  });
  const deleteProject = useMutation({
    mutationFn: (p: Project) => api(`/workspaces/${current!.id}/projects/${p.id}`, { method: 'DELETE' }),
    onSuccess: () => { setPendingDelete(null); invalidate(); },
    onError: onActionError,
  });

  if (!current) return null;
  const filtered = (projects ?? []).filter((p) => !query || p.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div>
      <PageHeader
        title="Projects"
        description="All projects in this workspace."
        actions={<Button onClick={() => setCreateOpen(true)}><Plus className="size-4" /> New project</Button>}
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter projects…" className="pl-9" aria-label="Filter projects" />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4 rounded accent-primary" />
          Show archived
        </label>
      </div>

      {actionError && (
        <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="font-medium hover:underline">Dismiss</button>
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : isError ? (
        <ErrorState message={error instanceof Error ? error.message : 'Could not load projects'} onRetry={() => refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-5" />}
          title={query ? 'No projects match your filter' : showArchived ? 'No archived projects' : 'No projects yet'}
          description={query ? 'Try a different search term.' : showArchived ? 'Archived projects will appear here.' : 'Create your first project, add tasks, and invite your team to collaborate.'}
          action={!query && !showArchived && <Button onClick={() => setCreateOpen(true)}><Plus className="size-4" /> New project</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <div key={p.id} className="group flex flex-col rounded-xl border bg-card p-5 shadow-card transition-shadow hover:shadow-pop">
              <Link href={`/projects/${p.id}`} className="flex flex-1 flex-col" aria-label={`Open project ${p.name}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex size-10 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ backgroundColor: p.color }}>
                    {p.key}
                  </span>
                  <PriorityBadge priority={p.priority} />
                </div>
                <h3 className="mt-3 truncate font-semibold group-hover:text-primary">{p.name}</h3>
                <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted-foreground">{p.description || 'No description yet.'}</p>
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{p.taskCounts?.done ?? 0}/{p.taskCounts?.total ?? 0} tasks done</span>
                    <span>{p.progress ?? 0}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${p.progress ?? 0}%`, backgroundColor: p.color }} />
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  {p.status.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
                  {p.deadline ? ` · due ${formatDate(p.deadline)}` : ''}
                  {p.archivedAt ? ' · archived' : ''}
                </p>
              </Link>
              <div className="mt-4 flex items-center gap-2 border-t pt-3">
                {p.archivedAt ? (
                  <Button variant="outline" size="sm" disabled={restoreProject.isPending} onClick={() => restoreProject.mutate(p)}>
                    <RotateCcw className="size-3.5" /> Unarchive
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled={archiveProject.isPending} onClick={() => archiveProject.mutate(p)}>
                    <Archive className="size-3.5" /> Archive
                  </Button>
                )}
                <Button
                  variant="ghost" size="sm"
                  className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setPendingDelete(p)} aria-label={`Delete project ${p.name}`}
                >
                  <Trash2 className="size-3.5" /> Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {createOpen && <ProjectForm open={createOpen} onClose={() => setCreateOpen(false)} workspaceId={current.id} />}
      <ConfirmDialog
        open={!!pendingDelete} onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && deleteProject.mutate(pendingDelete)}
        title="Delete this project permanently?"
        description={`"${pendingDelete?.name ?? ''}" and all of its tasks, comments, and files will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete project" loading={deleteProject.isPending}
      />
    </div>
  );
}
