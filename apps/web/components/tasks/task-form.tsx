'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Label, Member, TaskPriority, TaskStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input, Label as FieldLabel, Select, Textarea } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';

const STATUSES: TaskStatus[] = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export function TaskForm({
  open, onClose, workspaceId, projectId, members, labels, initial,
}: {
  open: boolean; onClose: () => void; workspaceId: string; projectId?: string;
  members: Member[]; labels: Label[];
  initial?: { id?: string; title?: string; description?: string; status?: TaskStatus; priority?: TaskPriority; dueDate?: string | null; assigneeIds?: string[] } | null;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [status, setStatus] = useState<TaskStatus>(initial?.status ?? 'TODO');
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? 'MEDIUM');
  const [dueDate, setDueDate] = useState(initial?.dueDate ? initial.dueDate.slice(0, 10) : '');
  const [assignees, setAssignees] = useState<string[]>(initial?.assigneeIds ?? []);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        title: title.trim(), description: description.trim() || undefined,
        status, priority, dueDate: dueDate || undefined, assigneeIds: assignees,
      };
      if (initial?.id) {
        return api(`/workspaces/${workspaceId}/tasks/${initial.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      }
      return api(`/workspaces/${workspaceId}/projects/${projectId}/tasks`, { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      // Project header (progress counts) reads ['project', id] — keep it fresh.
      if (projectId) qc.invalidateQueries({ queryKey: ['project', projectId] });
      if (initial?.id) qc.invalidateQueries({ queryKey: ['task', initial.id] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not save task'),
  });

  const toggleAssignee = (id: string) =>
    setAssignees((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Dialog open={open} onClose={onClose} title={initial?.id ? 'Edit task' : 'New task'} description="Give the task a clear title and owner.">
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); setError(''); if (!title.trim()) { setError('Title is required'); return; } save.mutate(); }}
      >
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-title">Title</FieldLabel>
          <Input id="task-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Design the new onboarding flow" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-desc">Description</FieldLabel>
          <Textarea id="task-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add context, links, or acceptance criteria…" rows={4} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <FieldLabel>Status</FieldLabel>
            <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <FieldLabel>Priority</FieldLabel>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="task-due">Due date</FieldLabel>
          <Input id="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        {members.length > 0 && (
          <div className="space-y-1.5">
            <FieldLabel>Assignees</FieldLabel>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => (
                <button
                  key={m.userId} type="button" onClick={() => toggleAssignee(m.userId)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${assignees.includes(m.userId) ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-accent'}`}
                >
                  {m.user.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {labels.length > 0 && <p className="text-xs text-muted-foreground">Labels can be added from the task details.</p>}
        {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : initial?.id ? 'Save changes' : 'Create task'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function useLabels(workspaceId: string | undefined) {
  return useQuery<Label[]>({
    queryKey: ['labels', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api<Label[]>(`/workspaces/${workspaceId}/labels`),
  });
}
