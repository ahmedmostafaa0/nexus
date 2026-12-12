'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CheckSquare } from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/store';
import type { Member, Paginated, Project, Task } from '@/lib/types';
import { PageHeader } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { StatusBadge, PriorityBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, Skeleton } from '@/components/empty-state';
import { TaskDetail } from '@/components/tasks/task-detail';
import { useLabels } from '@/components/tasks/task-form';
import { cn, isOverdue, formatDate } from '@/lib/utils';

type Tab = 'assigned' | 'created' | 'overdue' | 'done';

export default function MyTasksPage() {
  const { current } = useWorkspace();
  const [tab, setTab] = useState<Tab>('assigned');
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const workspaceId = current?.id;

  const tasks = useQuery<Paginated<Task>>({
    queryKey: ['my-tasks', workspaceId, tab],
    enabled: !!workspaceId,
    queryFn: () => {
      if (tab === 'created') return api<Paginated<Task>>(`/workspaces/${workspaceId}/tasks?createdByMe=true&limit=100`);
      const base = `/workspaces/${workspaceId}/tasks?mine=true&limit=100`;
      if (tab === 'overdue') return api<Paginated<Task>>(`${base}&overdue=true`);
      if (tab === 'done') return api<Paginated<Task>>(`${base}&status=DONE`);
      return api<Paginated<Task>>(base);
    },
  });
  const projects = useQuery<Project[]>({
    queryKey: ['projects', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api<Project[]>(`/workspaces/${workspaceId}/projects`),
  });
  const members = useQuery<Member[]>({
    queryKey: ['members', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api<Member[]>(`/workspaces/${workspaceId}/members`),
  });
  const labels = useLabels(workspaceId);

  const projectName = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.name])), [projects.data]);
  const visible = useMemo(() => {
    const all = tasks.data?.data ?? [];
    if (tab === 'assigned') return all.filter((t) => t.status !== 'DONE');
    return all;
  }, [tasks.data, tab]);

  if (!workspaceId) return null;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'assigned', label: 'Assigned to me' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'done', label: 'Completed' },
    { id: 'created', label: 'Created by me' },
  ];

  return (
    <div>
      <PageHeader title="My Tasks" description="Everything assigned to you across this workspace’s projects." />

      <div className="mb-4 flex rounded-lg border bg-muted/50 p-0.5 w-fit" role="tablist" aria-label="Task groups">
        {tabs.map((t) => (
          <button
            key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors', tab === t.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tasks.isLoading ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
      ) : tasks.isError ? (
        <ErrorState message={tasks.error instanceof Error ? tasks.error.message : 'Could not load your tasks'} onRetry={() => tasks.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState icon={<CheckSquare className="size-5" />} title="All clear" description="No tasks in this group. When someone assigns work to you, it will show up here." />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y">
            {visible.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/40">
                <button onClick={() => setOpenTaskId(t.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-medium">{t.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {projectName.get(t.projectId) ?? 'Unknown project'}
                    {t.dueDate && <span className={isOverdue(t.dueDate, t.status) ? ' font-medium text-destructive' : ''}> · due {formatDate(t.dueDate)}</span>}
                  </span>
                </button>
                <StatusBadge status={t.status} />
                <PriorityBadge priority={t.priority} />
                <Link href={`/projects/${t.projectId}`} className="text-xs font-medium text-primary hover:underline">Open project</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        Showing {visible.length} task{visible.length === 1 ? '' : 's'}. Use the project board to update status by dragging.
      </p>

      <TaskDetail workspaceId={workspaceId} taskId={openTaskId} members={members.data ?? []} labels={labels.data ?? []} onClose={() => setOpenTaskId(null)} />
    </div>
  );
}
