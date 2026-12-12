'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '@/lib/api';
import type { AppNotification, Paginated } from '@/lib/types';
import { PageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton } from '@/components/empty-state';
import { cn, timeAgo } from '@/lib/utils';

const TYPE_LABEL: Record<string, string> = {
  TASK_ASSIGNED: 'Assignment', TASK_UPDATED: 'Task update', COMMENT: 'Comment',
  MENTION: 'Mention', DUE_DATE: 'Deadline', INVITATION: 'Invitation', WORKSPACE: 'Workspace', SYSTEM: 'System',
};

export default function InboxPage() {
  const qc = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<AppNotification> & { unreadCount: number }>({
    queryKey: ['notifications', unreadOnly, page],
    queryFn: () => api<Paginated<AppNotification> & { unreadCount: number }>(`/notifications?page=${page}&limit=20${unreadOnly ? '&unreadOnly=true' : ''}`),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['notifications-count'] }); },
  });
  const markAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['notifications-count'] }); },
  });

  const items = data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Inbox"
        description={data ? `${data.unreadCount} unread notification${data.unreadCount === 1 ? '' : 's'}` : 'Assignments, mentions and deadlines.'}
        actions={data && data.unreadCount > 0 ? (
          <Button variant="outline" size="sm" onClick={() => markAll.mutate()} disabled={markAll.isPending}>
            <CheckCheck className="size-3.5" /> Mark all read
          </Button>
        ) : undefined}
      />

      <div className="mb-4 flex items-center gap-2">
        <Button size="sm" variant={!unreadOnly ? 'default' : 'outline'} onClick={() => { setUnreadOnly(false); setPage(1); }}>All</Button>
        <Button size="sm" variant={unreadOnly ? 'default' : 'outline'} onClick={() => { setUnreadOnly(true); setPage(1); }}>
          Unread{data ? ` (${data.unreadCount})` : ''}
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : isError ? (
        <ErrorState message={error instanceof Error ? error.message : 'Could not load notifications'} onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Bell className="size-5" />} title={unreadOnly ? 'Inbox zero' : 'No notifications yet'} description="Assignments, mentions, comments and deadline reminders will appear here in real time." />
      ) : (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y">
              {items.map((n) => (
                <li key={n.id} className={cn('flex gap-3 px-4 py-3.5', !n.readAt && 'bg-primary/[0.04]')}>
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{n.body}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {TYPE_LABEL[n.type] ?? n.type} · {timeAgo(n.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {n.link && (
                      <Link
                        href={n.link} onClick={() => !n.readAt && markRead.mutate(n.id)}
                        className="rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
                      >
                        View
                      </Link>
                    )}
                    {!n.readAt && (
                      <Button size="sm" variant="ghost" onClick={() => markRead.mutate(n.id)}>Mark read</Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          {data && data.meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
              <span>Page {data.meta.page} of {data.meta.totalPages} · {data.meta.total} notifications</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page >= data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
