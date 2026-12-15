'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, FolderKanban, ListTodo } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth, useWorkspace } from '@/lib/store';
import type { Task } from '@/lib/types';
import { PageHeader } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { PriorityBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, Skeleton } from '@/components/empty-state';
import { formatDate, isOverdue } from '@/lib/utils';

interface Dashboard {
  stats: { totalProjects: number; activeProjects: number; completedTasks: number; overdueTasks: number; myOpenTasks: number };
  byStatus: { status: string; count: number }[];
  upcomingDeadlines: Task[];
  workload: { user: { id: string; name: string; avatarUrl?: string | null }; openTasks: number }[];
  recentActivity: {
    id: string; action: string; createdAt: string;
    actor: { id: string; name: string; avatarUrl?: string | null };
  }[];
  completionTrend: { date: string; completed: number }[];
}

const STATUS_LABEL: Record<string, string> = {
  BACKLOG: 'Backlog', TODO: 'To do', IN_PROGRESS: 'In progress', IN_REVIEW: 'In review', DONE: 'Done',
};

function BarChart({ data }: { data: { date: string; completed: number }[] }) {
  const peak = data.reduce((m, d) => Math.max(m, d.completed), 0);
  const max = Math.max(1, peak); // scale floor only — not the reported peak
  return (
    <div className="flex h-32 items-end gap-1" role="img" aria-label={`Task completions over the last 14 days, peak ${peak} in a day`}>
      {data.map((d) => (
        <div key={d.date} className="group relative flex flex-1 flex-col items-center justify-end" title={`${d.date}: ${d.completed} completed`}>
          <div
            className="w-full rounded-t-sm bg-primary/80 transition-all group-hover:bg-primary"
            style={{ height: `${Math.max(4, (d.completed / max) * 100)}%` }}
          />
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { current } = useWorkspace();
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useQuery<Dashboard>({
    queryKey: ['dashboard', current?.id],
    enabled: !!current,
    queryFn: () => api<Dashboard>(`/workspaces/${current!.id}/dashboard`),
  });

  if (!current) return null;
  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (isError) return <ErrorState message={error instanceof Error ? error.message : 'Could not load dashboard'} onRetry={() => refetch()} />;
  if (!data) return null;

  const statCards = [
    { label: 'Active projects', value: data.stats.activeProjects, sub: `of ${data.stats.totalProjects} total`, icon: FolderKanban },
    { label: 'My open tasks', value: data.stats.myOpenTasks, sub: 'assigned to you', icon: ListTodo },
    { label: 'Overdue tasks', value: data.stats.overdueTasks, sub: 'need attention', icon: AlertTriangle, danger: data.stats.overdueTasks > 0 },
    { label: 'Completed tasks', value: data.stats.completedTasks, sub: 'all time, this workspace', icon: CheckCircle2 },
  ];

  return (
    <div>
      <PageHeader
        title={`Good to see you, ${user?.name?.split(' ')[0] ?? 'there'}`}
        description={`${current.name} — here’s what needs attention right now.`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-start justify-between pt-5">
              <div>
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className={`mt-1 text-3xl font-semibold tracking-tight ${s.danger ? 'text-destructive' : ''}`}>{s.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{s.sub}</p>
              </div>
              <span className={`flex size-9 items-center justify-center rounded-lg ${s.danger ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'}`}>
                <s.icon className="size-5" />
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Completion trend</CardTitle>
            <CardDescription>Tasks completed per day, last 14 days.</CardDescription>
          </CardHeader>
          <CardContent>
            <BarChart data={data.completionTrend} />
            <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
              <span>{data.completionTrend[0]?.date}</span>
              <span>{data.completionTrend[data.completionTrend.length - 1]?.date}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tasks by status</CardTitle>
            <CardDescription>Where work currently sits.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.byStatus.length === 0 && <p className="text-sm text-muted-foreground">No tasks yet.</p>}
            {data.byStatus.map((b) => (
              <div key={b.status} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0 text-muted-foreground">{STATUS_LABEL[b.status] ?? b.status}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, b.count * 8)}%` }} />
                </span>
                <span className="w-6 text-right font-medium">{b.count}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Upcoming deadlines</CardTitle>
              <CardDescription>Next tasks with due dates in this workspace.</CardDescription>
            </div>
            <Link href="/my-tasks" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">My tasks <ArrowRight className="size-3.5" /></Link>
          </CardHeader>
          <CardContent>
            {data.upcomingDeadlines.length === 0 ? (
              <EmptyState icon={<Clock className="size-5" />} title="Nothing upcoming" description="No open tasks have due dates ahead. Add due dates to tasks to plan your week here." />
            ) : (
              <ul className="divide-y">
                {data.upcomingDeadlines.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <Link href={`/projects/${t.projectId}?task=${t.id}`} className="block truncate text-sm font-medium hover:text-primary">{t.title}</Link>
                      <p className={`text-xs ${isOverdue(t.dueDate, t.status) ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
                        {isOverdue(t.dueDate, t.status) ? 'Overdue · ' : ''}Due {formatDate(t.dueDate)}
                      </p>
                    </div>
                    <PriorityBadge priority={t.priority} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Team workload</CardTitle>
              <CardDescription>Open tasks per person.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.workload.length === 0 && <p className="text-sm text-muted-foreground">No open assignments.</p>}
              {data.workload.map((w) => (
                <div key={w.user.id} className="flex items-center gap-2.5 text-sm">
                  <Avatar name={w.user.name} url={w.user.avatarUrl} size="sm" />
                  <span className="flex-1 truncate">{w.user.name}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{w.openTasks} open</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Latest changes in this workspace.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentActivity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity yet. Create a project to get started.</p>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {data.recentActivity.slice(0, 8).map((a) => (
                    <li key={a.id} className="flex items-center gap-2.5">
                      <Avatar name={a.actor.name} url={a.actor.avatarUrl} size="xs" />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{a.actor.name}</span>{' '}
                        <span className="text-muted-foreground">{a.action.replace('task.', '').replace('.', ' ')}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
