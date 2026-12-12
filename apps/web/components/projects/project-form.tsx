'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { Project, ProjectStatus, TaskPriority } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input, Label as FieldLabel, Select, Textarea } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';

const STATUSES: ProjectStatus[] = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED'];
const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6'];

export function ProjectForm({ open, onClose, workspaceId, initial }: {
  open: boolean; onClose: () => void; workspaceId: string; initial?: Project | null;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [status, setStatus] = useState<ProjectStatus>(initial?.status ?? 'ACTIVE');
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? 'MEDIUM');
  const [color, setColor] = useState(initial?.color ?? COLORS[0]);
  const [deadline, setDeadline] = useState(initial?.deadline ? initial.deadline.slice(0, 10) : '');
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: async () => {
      const payload = { name: name.trim(), description: description.trim() || undefined, status, priority, color, deadline: deadline || undefined };
      if (initial?.id) return api<Project>(`/workspaces/${workspaceId}/projects/${initial.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      return api<Project>(`/workspaces/${workspaceId}/projects`, { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: (project) => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
      if (!initial?.id && project?.id) router.push(`/projects/${project.id}`);
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not save project'),
  });

  return (
    <Dialog open={open} onClose={onClose} title={initial?.id ? 'Edit project' : 'New project'} description="Projects group tasks, files and discussions for one initiative.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(''); if (!name.trim()) { setError('Project name is required'); return; } save.mutate(); }}>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="proj-name">Name</FieldLabel>
          <Input id="proj-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mobile App Redesign" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel htmlFor="proj-desc">Description</FieldLabel>
          <Textarea id="proj-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this project about?" rows={3} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <FieldLabel>Status</FieldLabel>
            <Select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <FieldLabel>Priority</FieldLabel>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <FieldLabel htmlFor="proj-deadline">Deadline</FieldLabel>
            <Input id="proj-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Color</FieldLabel>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
                className={`size-7 rounded-full transition-transform ${color === c ? 'scale-110 ring-2 ring-ring ring-offset-2 ring-offset-background' : 'hover:scale-105'}`}
                style={{ backgroundColor: c }} />
            ))}
          </div>
        </div>
        {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : initial?.id ? 'Save changes' : 'Create project'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
