'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive, CalendarClock, CheckSquare, Copy, FileDown, Link2, MessageSquare,
  Paperclip, Plus, RotateCcw, Send, Square, Trash2, X,
} from 'lucide-react';
import { api, apiUpload, downloadFile } from '@/lib/api';
import type { Label, Member, Task, TaskPriority, TaskStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { PriorityBadge, StatusBadge, LabelBadge } from '@/components/ui/badge';
import { Avatar, AvatarStack } from '@/components/ui/avatar';
import { ConfirmDialog } from '@/components/ui/dialog';
import { formatDate, isOverdue } from '@/lib/utils';
import { TaskForm } from './task-form';

const STATUSES: TaskStatus[] = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export function TaskDetail({
  workspaceId, taskId, members, labels, onClose,
}: {
  workspaceId: string; taskId: string | null; members: Member[]; labels: Label[]; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [comment, setComment] = useState('');
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [selectedLabels, setSelectedLabels] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: task, isLoading } = useQuery<Task>({
    queryKey: ['task', taskId],
    enabled: !!taskId,
    queryFn: () => api<Task>(`/tasks/${taskId}?workspaceId=${workspaceId}`),
  });

  // Reset the label-picker selection when a different task is opened
  // (React's "adjust state during render" pattern — no effect needed).
  const [labelsTaskId, setLabelsTaskId] = useState<string | null>(null);
  if (task && labelsTaskId !== task.id) {
    setLabelsTaskId(task.id);
    setSelectedLabels((task.labels ?? []).map((l) => l.id));
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['task', taskId] });
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['activity'] });
    // Project header/list progress counts derive from the project queries.
    qc.invalidateQueries({ queryKey: ['projects'] });
    if (task?.projectId) qc.invalidateQueries({ queryKey: ['project', task.projectId] });
  };

  const setStatus = useMutation({
    mutationFn: (status: TaskStatus) => api(`/workspaces/${workspaceId}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: invalidate,
  });
  const setPriority = useMutation({
    mutationFn: (priority: TaskPriority) => api(`/workspaces/${workspaceId}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ priority }) }),
    onSuccess: invalidate,
  });
  const addComment = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/tasks/${taskId}/comments`, { method: 'POST', body: JSON.stringify({ body: comment.trim() }) }),
    onSuccess: () => { setComment(''); invalidate(); },
  });
  const deleteComment = useMutation({
    mutationFn: (commentId: string) => api(`/workspaces/${workspaceId}/tasks/${taskId}/comments/${commentId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
  const addSubtask = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/tasks/${taskId}/subtasks`, { method: 'POST', body: JSON.stringify({ title: subtaskTitle.trim() }) }),
    onSuccess: () => { setSubtaskTitle(''); invalidate(); },
  });
  const toggleSubtask = useMutation({
    mutationFn: (v: { id: string; done: boolean }) => api(`/workspaces/${workspaceId}/tasks/${taskId}/subtasks/${v.id}`, { method: 'PATCH', body: JSON.stringify({ done: v.done }) }),
    onSuccess: invalidate,
  });
  const deleteSubtask = useMutation({
    mutationFn: (id: string) => api(`/workspaces/${workspaceId}/tasks/${taskId}/subtasks/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
  const duplicate = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/tasks/${taskId}/duplicate`, { method: 'POST' }),
    onSuccess: () => { invalidate(); onClose(); },
  });
  const archive = useMutation({
    mutationFn: (restore: boolean) => api(`/workspaces/${workspaceId}/tasks/${taskId}/${restore ? 'restore' : 'archive'}`, { method: 'POST' }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/tasks/${taskId}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tasks'] }); onClose(); },
  });
  const saveLabels = useMutation({
    mutationFn: (ids: string[]) => api(`/workspaces/${workspaceId}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ labelIds: ids }) }),
    onSuccess: invalidate,
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return apiUpload(`/workspaces/${workspaceId}/tasks/${taskId}/attachments`, form);
    },
    onSuccess: invalidate,
  });
  const deleteFile = useMutation({
    mutationFn: (fileId: string) => api(`/workspaces/${workspaceId}/files/${fileId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });

  if (!taskId) return null;

  const overdue = task ? isOverdue(task.dueDate, task.status) : false;
  const subtasks = task?.subtasks ?? [];
  const doneSubs = subtasks.filter((s) => s.done).length;

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={task?.title ?? 'Task details'}>
        <button aria-label="Close task details" className="absolute inset-0 bg-black/40" onClick={onClose} />
        <aside className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto bg-card shadow-pop">
          {isLoading && !task ? (
            <div className="p-6 space-y-3" aria-busy="true">
              <div className="h-5 w-2/3 rounded bg-muted animate-pulse" />
              <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
              <div className="h-24 rounded bg-muted animate-pulse" />
            </div>
          ) : task ? (
            <>
              <div className="sticky top-0 z-10 border-b bg-card/95 backdrop-blur px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityBadge priority={task.priority} />
                    <StatusBadge status={task.status} />
                    {task.archivedAt && <span className="rounded-full border px-2 py-0.5 text-[11px]">Archived</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" title="Duplicate task" onClick={() => duplicate.mutate()}><Copy className="size-4" /></Button>
                    {task.archivedAt ? (
                      <Button variant="ghost" size="icon" title="Restore task" onClick={() => archive.mutate(true)}><RotateCcw className="size-4" /></Button>
                    ) : (
                      <Button variant="ghost" size="icon" title="Archive task" onClick={() => archive.mutate(false)}><Archive className="size-4" /></Button>
                    )}
                    <Button variant="ghost" size="icon" title="Delete task" onClick={() => setConfirmDelete(true)}><Trash2 className="size-4 text-destructive" /></Button>
                    <Button variant="ghost" size="icon" title="Close" onClick={onClose}><X className="size-4" /></Button>
                  </div>
                </div>
                <h2 className="mt-2 text-xl font-semibold tracking-tight">{task.title}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarClock className="size-3.5" />
                  {task.dueDate ? <>Due {formatDate(task.dueDate)}{overdue && <span className="font-medium text-destructive">· overdue</span>}</> : 'No due date'}
                </p>
              </div>

              <div className="flex-1 space-y-6 px-5 py-5">
                {/* Meta controls */}
                <section className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground" htmlFor="td-status">Status</label>
                    <Select id="td-status" value={task.status} onChange={(e) => setStatus.mutate(e.target.value as TaskStatus)}>
                      {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground" htmlFor="td-priority">Priority</label>
                    <Select id="td-priority" value={task.priority} onChange={(e) => setPriority.mutate(e.target.value as TaskPriority)}>
                      {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </Select>
                  </div>
                </section>

                <section>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Assignees</h3>
                    <button className="text-xs font-medium text-primary hover:underline" onClick={() => setEditing(true)}>Edit task</button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <AvatarStack users={task.assignees ?? []} />
                    {(task.assignees ?? []).length === 0 && <span className="text-sm text-muted-foreground">Unassigned</span>}
                  </div>
                </section>

                {task.description && (
                  <section>
                    <h3 className="text-sm font-semibold">Description</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{task.description}</p>
                  </section>
                )}

                <section>
                  <h3 className="text-sm font-semibold">Labels</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(task.labels ?? []).map((l) => <LabelBadge key={l.id} name={l.name} color={l.color} />)}
                    {labels.length === 0 && <span className="text-sm text-muted-foreground">No labels in this workspace yet</span>}
                  </div>
                  {labels.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {labels.map((l) => {
                        const active = (selectedLabels ?? []).includes(l.id);
                        return (
                          <button
                            key={l.id} type="button"
                            onClick={() => {
                              const next = active ? (selectedLabels ?? []).filter((x) => x !== l.id) : [...(selectedLabels ?? []), l.id];
                              setSelectedLabels(next);
                            }}
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${active ? 'ring-2 ring-primary/40' : 'opacity-70 hover:opacity-100'}`}
                            style={{ borderColor: `${l.color}55`, backgroundColor: `${l.color}1f`, color: l.color }}
                          >
                            {l.name}
                          </button>
                        );
                      })}
                      <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => saveLabels.mutate(selectedLabels ?? [])}>
                        Save labels
                      </Button>
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                    <CheckSquare className="size-4" /> Subtasks
                    <span className="text-xs font-normal text-muted-foreground">{doneSubs}/{subtasks.length} done</span>
                  </h3>
                  <div className="mt-2 space-y-1">
                    {subtasks.map((s) => (
                      <div key={s.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60">
                        <button aria-label={s.done ? 'Mark subtask not done' : 'Mark subtask done'} onClick={() => toggleSubtask.mutate({ id: s.id, done: !s.done })}>
                          {s.done ? <CheckSquare className="size-4 text-emerald-500" /> : <Square className="size-4 text-muted-foreground" />}
                        </button>
                        <span className={`flex-1 text-sm ${s.done ? 'text-muted-foreground line-through' : ''}`}>{s.title}</span>
                        <button aria-label="Delete subtask" className="opacity-0 group-hover:opacity-100" onClick={() => deleteSubtask.mutate(s.id)}>
                          <Trash2 className="size-3.5 text-destructive" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (subtaskTitle.trim()) addSubtask.mutate(); }}>
                    <Input value={subtaskTitle} onChange={(e) => setSubtaskTitle(e.target.value)} placeholder="Add a subtask…" aria-label="New subtask title" />
                    <Button type="submit" size="sm" variant="outline"><Plus className="size-3.5" /> Add</Button>
                  </form>
                </section>

                {(task.dependencies ?? []).length > 0 && (
                  <section>
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Link2 className="size-4" /> Blocked by</h3>
                    <ul className="mt-2 space-y-1">
                      {task.dependencies!.map((d) => (
                        <li key={d.dependsOn.id} className="text-sm">
                          <span className="font-medium">{d.dependsOn.title}</span>{' '}
                          <span className="text-muted-foreground">({d.dependsOn.status.replace('_', ' ').toLowerCase()})</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Paperclip className="size-4" /> Attachments</h3>
                  <div className="mt-2 space-y-1.5">
                    {(task.attachments ?? []).map((f) => (
                      <div key={f.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                        <Paperclip className="size-3.5 text-muted-foreground" />
                        <span className="flex-1 truncate">{f.filename}</span>
                        <span className="text-xs text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                        <button aria-label={`Download ${f.filename}`} onClick={() => downloadFile(workspaceId, f.id, f.filename)}><FileDown className="size-4" /></button>
                        <button aria-label={`Delete ${f.filename}`} onClick={() => deleteFile.mutate(f.id)}><Trash2 className="size-3.5 text-destructive" /></button>
                      </div>
                    ))}
                    {(task.attachments ?? []).length === 0 && <p className="text-sm text-muted-foreground">No attachments yet.</p>}
                  </div>
                  <input ref={fileRef} type="file" className="hidden" accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ''; }} />
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => fileRef.current?.click()} disabled={upload.isPending}>
                    <Paperclip className="size-3.5" /> {upload.isPending ? 'Uploading…' : 'Attach file'}
                  </Button>
                  {(upload.isError) && <p className="mt-1 text-xs text-destructive">{(upload.error as Error).message}</p>}
                </section>

                <section>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold"><MessageSquare className="size-4" /> Comments</h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Tip: mention a teammate by name (e.g. “@Alex”) to notify them.</p>
                  <div className="mt-3 space-y-4">
                    {(task.comments ?? []).map((c) => (
                      <div key={c.id} className="flex gap-2.5">
                        <Avatar name={c.author.name} url={c.author.avatarUrl} size="sm" />
                        <div className="flex-1">
                          <p className="text-xs"><span className="font-semibold">{c.author.name}</span> <span className="text-muted-foreground">· {formatDate(c.createdAt)}</span></p>
                          <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed">{c.body}</p>
                          <button className="mt-1 text-[11px] text-muted-foreground hover:text-destructive" onClick={() => deleteComment.mutate(c.id)}>Delete</button>
                        </div>
                      </div>
                    ))}
                    {(task.comments ?? []).length === 0 && <p className="text-sm text-muted-foreground">No comments yet. Start the discussion.</p>}
                  </div>
                  <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) addComment.mutate(); }}>
                    <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment…" rows={2} aria-label="Write a comment" />
                    <Button type="submit" size="icon" disabled={!comment.trim() || addComment.isPending} aria-label="Post comment"><Send className="size-4" /></Button>
                  </form>
                </section>

                {(task.activities ?? []).length > 0 && (
                  <section>
                    <h3 className="text-sm font-semibold">Activity</h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                      {(task.activities ?? []).map((a) => (
                        <li key={a.id}><span className="font-medium text-foreground">{a.actor.name}</span> {a.action.replace('task.', '').replace('.', ' ')} · {formatDate(a.createdAt)}</li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </>
          ) : (
            <div className="p-6"><p className="text-sm text-muted-foreground">Task not found or you no longer have access.</p>
              <Button variant="outline" className="mt-3" onClick={onClose}>Close</Button></div>
          )}
        </aside>
      </div>

      {editing && task && (
        <TaskForm
          open={editing} onClose={() => setEditing(false)} workspaceId={workspaceId} projectId={task.projectId}
          members={members} labels={labels}
          initial={{ id: task.id, title: task.title, description: task.description ?? undefined, status: task.status, priority: task.priority, dueDate: task.dueDate, assigneeIds: (task.assignees ?? []).map((a) => a.id) }}
        />
      )}
      <ConfirmDialog
        open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={() => remove.mutate()}
        title="Delete this task?" description="This permanently deletes the task, its comments and attachments. This cannot be undone."
        loading={remove.isPending}
      />
    </>
  );
}
