'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext, DragOverlay, PointerSensor, closestCorners, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Archive, CalendarDays, GanttChartSquare, KanbanSquare, LayoutList, Pencil, Plus, RotateCcw, Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/store';
import type { Label, Member, Paginated, Project, Task, TaskPriority, TaskStatus } from '@/lib/types';
import { PageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/empty-state';
import { PriorityBadge, StatusBadge } from '@/components/ui/badge';
import { AvatarStack } from '@/components/ui/avatar';
import { ProjectForm } from '@/components/projects/project-form';
import { TaskCard } from '@/components/tasks/task-card';
import { TaskDetail } from '@/components/tasks/task-detail';
import { TaskForm, useLabels } from '@/components/tasks/task-form';
import { cn, formatDate, isOverdue } from '@/lib/utils';

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'BACKLOG', label: 'Backlog' },
  { status: 'TODO', label: 'To do' },
  { status: 'IN_PROGRESS', label: 'In progress' },
  { status: 'IN_REVIEW', label: 'In review' },
  { status: 'DONE', label: 'Done' },
];

type View = 'board' | 'list' | 'calendar' | 'timeline';

function useProjectData(workspaceId?: string, projectId?: string) {
  const project = useQuery<Project>({
    queryKey: ['project', projectId],
    enabled: !!workspaceId && !!projectId,
    queryFn: () => api<Project>(`/workspaces/${workspaceId}/projects/${projectId}`),
  });
  const tasks = useQuery<Paginated<Task>>({
    queryKey: ['tasks', workspaceId, projectId],
    enabled: !!workspaceId && !!projectId,
    queryFn: () => api<Paginated<Task>>(`/workspaces/${workspaceId}/projects/${projectId}/tasks?limit=100`),
  });
  const members = useQuery<Member[]>({
    queryKey: ['members', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api<Member[]>(`/workspaces/${workspaceId}/members`),
  });
  const labels = useLabels(workspaceId);
  return { project: project.data, projectQuery: project, tasks: tasks.data?.data ?? [], tasksQuery: tasks, members: members.data ?? [], labels: labels.data ?? [] };
}

function applyFilters(tasks: Task[], f: { search: string; assigneeId: string; priority: string; labelId: string }) {
  return tasks.filter((t) =>
    (!f.search || t.title.toLowerCase().includes(f.search.toLowerCase())) &&
    (!f.assigneeId || (t.assignees ?? []).some((a) => a.id === f.assigneeId)) &&
    (!f.priority || t.priority === (f.priority as TaskPriority)) &&
    (!f.labelId || (t.labels ?? []).some((l) => l.id === f.labelId)),
  );
}

function BoardColumn({ col, colTasks, onOpen }: { col: { status: TaskStatus; label: string }; colTasks: Task[]; onOpen: (id: string) => void }) {
  // Register the whole column as a droppable so empty columns accept drops.
  const { setNodeRef, isOver } = useDroppable({ id: col.status });
  return (
    <section className={cn('w-72 shrink-0 rounded-xl bg-muted/50 p-2.5', isOver && 'ring-2 ring-primary/40')} aria-label={`${col.label} column`}>
      <h3 className="flex items-center gap-2 px-1.5 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span className={cn('size-2 rounded-full', col.status === 'DONE' ? 'bg-emerald-500' : col.status === 'IN_PROGRESS' ? 'bg-sky-500' : 'bg-primary/60')} />
        {col.label}
        <span className="ml-auto rounded-full bg-background px-1.5 py-0.5 text-[10px]">{colTasks.length}</span>
      </h3>
      <SortableContext items={colTasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="min-h-10 space-y-2">
          {colTasks.map((t) => <TaskCard key={t.id} task={t} onOpen={onOpen} />)}
          {colTasks.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted-foreground">Drop tasks here</p>}
        </div>
      </SortableContext>
    </section>
  );
}

function BoardView({ tasks, onOpen, onMove }: { tasks: Task[]; onOpen: (id: string) => void; onMove: (id: string, status: TaskStatus, position: number) => void }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeTask = tasks.find((t) => t.id === activeId) ?? null;

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const taskId = String(e.active.id);
    const over = e.over;
    if (!over) return;
    const overId = String(over.id);
    const destStatus = (COLUMNS.find((c) => c.status === overId)?.status
      ?? tasks.find((t) => t.id === overId)?.status) as TaskStatus | undefined;
    if (!destStatus) return;
    const columnTasks = tasks.filter((t) => t.status === destStatus && t.id !== taskId).sort((a, b) => a.position - b.position);
    let position: number;
    const targetIdx = columnTasks.findIndex((t) => t.id === overId);
    if (targetIdx === -1) position = (columnTasks[columnTasks.length - 1]?.position ?? 0) + 1000;
    else if (targetIdx === 0) position = columnTasks[0].position - 1000;
    else position = (columnTasks[targetIdx - 1].position + columnTasks[targetIdx].position) / 2;
    onMove(taskId, destStatus, position);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {COLUMNS.map((col) => {
          const colTasks = tasks.filter((t) => t.status === col.status).sort((a, b) => a.position - b.position);
          return <BoardColumn key={col.status} col={col} colTasks={colTasks} onOpen={onOpen} />;
        })}
      </div>
      <DragOverlay>{activeTask ? <div className="w-72"><TaskCard task={activeTask} onOpen={() => undefined} draggable={false} /></div> : null}</DragOverlay>
    </DndContext>
  );
}

function ListView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  if (tasks.length === 0) return <EmptyState title="No tasks match" description="Try clearing filters, or create a task to get started." />;
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Task</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3 font-medium">Priority</th>
              <th scope="col" className="px-4 py-3 font-medium">Assignee</th>
              <th scope="col" className="px-4 py-3 font-medium">Due</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {tasks.map((t) => (
              <tr key={t.id} className="hover:bg-muted/40">
                <td className="px-4 py-3">
                  <button onClick={() => onOpen(t.id)} className="font-medium hover:text-primary">{t.title}</button>
                </td>
                <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                <td className="px-4 py-3"><PriorityBadge priority={t.priority} /></td>
                <td className="px-4 py-3"><AvatarStack users={t.assignees ?? []} /></td>
                <td className={cn('px-4 py-3 text-muted-foreground', isOverdue(t.dueDate, t.status) && 'font-medium text-destructive')}>
                  {t.dueDate ? formatDate(t.dueDate) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function CalendarView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday start
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(startOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const byDay = (day: number) => {
    const key = new Date(year, month, day).toDateString();
    return tasks.filter((t) => t.dueDate && new Date(t.dueDate).toDateString() === key);
  };
  const today = now.getDate();
  return (
    <div>
      <p className="mb-3 text-sm font-medium">{now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
      <div className="grid grid-cols-7 gap-1.5">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <p key={d} className="px-1 pb-1 text-center text-[11px] font-medium uppercase text-muted-foreground">{d}</p>
        ))}
        {cells.map((day, i) => (
          <div key={i} className={cn('min-h-24 rounded-lg border bg-card p-1.5', day === today && 'ring-2 ring-primary/50')}>
            {day && (
              <>
                <p className={cn('text-xs font-medium', day === today ? 'text-primary' : 'text-muted-foreground')}>{day}</p>
                <div className="mt-1 space-y-1">
                  {byDay(day).slice(0, 3).map((t) => (
                    <button key={t.id} onClick={() => onOpen(t.id)} title={t.title}
                      className={cn('block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium',
                        t.priority === 'URGENT' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' : 'bg-primary/10 text-primary')}>
                      {t.title}
                    </button>
                  ))}
                  {byDay(day).length > 3 && <p className="px-1 text-[10px] text-muted-foreground">+{byDay(day).length - 3} more</p>}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Tasks without due dates don’t appear here — open a task to set one.</p>
    </div>
  );
}

function TimelineView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const dated = tasks.filter((t) => t.startDate || t.dueDate);
  if (dated.length === 0) {
    return <EmptyState icon={<GanttChartSquare className="size-5" />} title="No dated tasks yet" description="Set start and due dates on tasks to see them planned on the timeline." />;
  }
  const min = Math.min(...dated.map((t) => new Date(t.startDate ?? t.dueDate!).getTime()));
  const max = Math.max(...dated.map((t) => new Date(t.dueDate ?? t.startDate!).getTime()), Date.now());
  const span = Math.max(1, max - min);
  const sorted = [...dated].sort((a, b) => new Date(a.startDate ?? a.dueDate!).getTime() - new Date(b.startDate ?? b.dueDate!).getTime());
  return (
    <Card>
      <ul className="divide-y">
        {sorted.map((t) => {
          const start = new Date(t.startDate ?? t.dueDate!).getTime();
          const end = new Date(t.dueDate ?? t.startDate!).getTime();
          const left = ((start - min) / span) * 100;
          const width = Math.max(3, ((end - start) / span) * 100);
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <button onClick={() => onOpen(t.id)} className="w-48 shrink-0 truncate text-left text-sm font-medium hover:text-primary">{t.title}</button>
              <div className="relative h-6 flex-1 rounded bg-muted/60">
                <span
                  className={cn('absolute top-1 h-4 rounded-full', t.status === 'DONE' ? 'bg-emerald-500' : 'bg-primary')}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  title={`${formatDate(t.startDate ?? t.dueDate)} – ${formatDate(t.dueDate ?? t.startDate)}`}
                />
              </div>
              <span className="hidden w-44 shrink-0 text-right text-xs text-muted-foreground sm:block">
                {formatDate(t.startDate ?? t.dueDate)} → {formatDate(t.dueDate ?? t.startDate)}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
function ProjectPageInner() {
  const params = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { current } = useWorkspace();
  const workspaceId = current?.id;
  const projectId = params.projectId;
  const { project, projectQuery, tasks, tasksQuery, members, labels } = useProjectData(workspaceId, projectId);

  const [view, setView] = useState<View>((searchParams.get('view') as View) || 'board');
  const [filters, setFilters] = useState({ search: '', assigneeId: '', priority: '', labelId: '' });
  const [openTaskId, setOpenTaskId] = useState<string | null>(searchParams.get('task'));
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const t = searchParams.get('task');
    if (t) setOpenTaskId(t);
  }, [searchParams]);

  const move = useMutation({
    mutationFn: (v: { id: string; status: TaskStatus; position: number }) =>
      api(`/workspaces/${workspaceId}/tasks/${v.id}/move`, { method: 'POST', body: JSON.stringify({ status: v.status, position: v.position }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tasks'] }); qc.invalidateQueries({ queryKey: ['project', projectId] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); },
  });
  const onActionError = (err: unknown) => {
    setConfirmArchive(false);
    setConfirmDelete(false);
    setActionError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
  };
  const invalidateProjectQueries = () => {
    qc.invalidateQueries({ queryKey: ['projects'] });
    qc.invalidateQueries({ queryKey: ['project', projectId] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const archiveProject = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/projects/${projectId}/archive`, { method: 'POST' }),
    onSuccess: () => { setConfirmArchive(false); invalidateProjectQueries(); },
    onError: onActionError,
  });
  const restoreProject = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/projects/${projectId}/restore`, { method: 'POST' }),
    onSuccess: invalidateProjectQueries,
    onError: onActionError,
  });
  const deleteProject = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/projects/${projectId}`, { method: 'DELETE' }),
    onSuccess: () => { invalidateProjectQueries(); router.push('/projects'); },
    onError: onActionError,
  });

  const shown = useMemo(() => applyFilters(tasks, filters), [tasks, filters]);

  if (!workspaceId || !projectId) return null;
  if (projectQuery.isLoading) {
    return <div className="space-y-3" aria-busy="true"><Skeleton className="h-9 w-72" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (projectQuery.isError || !project) {
    return <ErrorState message="Could not load this project. It may have been deleted, or you may not have access." onRetry={() => { void projectQuery.refetch(); void tasksQuery.refetch(); }} />;
  }

  const viewTabs: { id: View; label: string; icon: typeof KanbanSquare }[] = [
    { id: 'board', label: 'Board', icon: KanbanSquare },
    { id: 'list', label: 'List', icon: LayoutList },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'timeline', label: 'Timeline', icon: GanttChartSquare },
  ];

  return (
    <div>
      <PageHeader
        title={project.name}
        description={`${project.key} · ${project.taskCounts?.done ?? 0}/${project.taskCounts?.total ?? 0} done (${project.progress ?? 0}%)${project.deadline ? ` · due ${formatDate(project.deadline)}` : ''}`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setProjectFormOpen(true)}><Pencil className="size-3.5" /> Edit</Button>
            {project.archivedAt ? (
              <Button variant="outline" size="sm" disabled={restoreProject.isPending} onClick={() => restoreProject.mutate()}>
                <RotateCcw className="size-3.5" /> Unarchive
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setConfirmArchive(true)}><Archive className="size-3.5" /> Archive</Button>
            )}
            <Button
              variant="ghost" size="sm"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="size-3.5" /> Delete
            </Button>
            <Button size="sm" onClick={() => setTaskFormOpen(true)}><Plus className="size-3.5" /> New task</Button>
          </>
        }
      />
      {project.archivedAt && (
        <p className="mb-4 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
          <Archive className="size-3" /> Archived — hidden from the active projects list
        </p>
      )}
      {actionError && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="font-medium hover:underline">Dismiss</button>
        </div>
      )}
      {project.description && <p className="-mt-1 mb-5 max-w-2xl text-sm text-muted-foreground">{project.description}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border bg-muted/50 p-0.5" role="tablist" aria-label="Project views">
          {viewTabs.map((v) => (
            <button
              key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}
              className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors', view === v.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              <v.icon className="size-3.5" /> {v.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Search tasks…" className="w-44" aria-label="Search tasks in project" />
          <Select value={filters.assigneeId} onChange={(e) => setFilters({ ...filters, assigneeId: e.target.value })} className="w-40" aria-label="Filter by assignee">
            <option value="">All assignees</option>
            {members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
          </Select>
          <Select value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} className="w-36" aria-label="Filter by priority">
            <option value="">Any priority</option>
            {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
          </Select>
          <Select value={filters.labelId} onChange={(e) => setFilters({ ...filters, labelId: e.target.value })} className="w-36" aria-label="Filter by label">
            <option value="">Any label</option>
            {labels.map((l: Label) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </div>
      </div>

      {(tasksQuery.isLoading || tasksQuery.isError) ? (
        tasksQuery.isError ? <ErrorState message="Could not load tasks." onRetry={() => tasksQuery.refetch()} /> : <Skeleton className="h-64 w-full" />
      ) : view === 'board' ? (
        <BoardView tasks={shown} onOpen={setOpenTaskId} onMove={(id, status, position) => move.mutate({ id, status, position })} />
      ) : view === 'list' ? (
        <ListView tasks={shown} onOpen={setOpenTaskId} />
      ) : view === 'calendar' ? (
        <CalendarView tasks={shown} onOpen={setOpenTaskId} />
      ) : (
        <TimelineView tasks={shown} onOpen={setOpenTaskId} />
      )}

      {taskFormOpen && (
        <TaskForm open={taskFormOpen} onClose={() => setTaskFormOpen(false)} workspaceId={workspaceId} projectId={projectId} members={members} labels={labels} />
      )}
      {projectFormOpen && (
        <ProjectForm open={projectFormOpen} onClose={() => setProjectFormOpen(false)} workspaceId={workspaceId} initial={project} />
      )}
      <TaskDetail workspaceId={workspaceId} taskId={openTaskId} members={members} labels={labels} onClose={() => setOpenTaskId(null)} />
      <ConfirmDialog
        open={confirmArchive} onClose={() => setConfirmArchive(false)} onConfirm={() => archiveProject.mutate()}
        title="Archive this project?" description="Archived projects disappear from the active list but keep all their data. You can restore them later." confirmLabel="Archive project" loading={archiveProject.isPending}
      />
      <ConfirmDialog
        open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={() => deleteProject.mutate()}
        title="Delete this project permanently?"
        description={`"${project.name}" and all of its tasks, comments, and files will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete project" loading={deleteProject.isPending}
      />
    </div>
  );
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <ProjectPageInner />
    </Suspense>
  );
}
