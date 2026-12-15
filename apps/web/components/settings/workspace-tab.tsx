'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label as FieldLabel } from '@/components/ui/input';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { FormError, FormSuccess } from '@/components/auth-shell';

export function WorkspaceTab() {
  const { current, refetch } = useWorkspace();
  const qc = useQueryClient();
  const router = useRouter();
  const [name, setName] = useState(current?.name ?? '');
  const [description, setDescription] = useState(current?.description ?? '');
  const [color, setColor] = useState(current?.color ?? '#6366f1');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');

  // Form state initializes from `current` on mount; the settings page keys
  // this tab by workspace id, so switching workspaces remounts it fresh.

  const save = useMutation({
    mutationFn: () => api(`/workspaces/${current!.id}`, { method: 'PATCH', body: JSON.stringify({ name, description: description || undefined, color }) }),
    onSuccess: () => { setSaved('Workspace updated.'); refetch(); qc.invalidateQueries({ queryKey: ['workspaces'] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not update workspace'),
  });
  const createWs = useMutation({
    mutationFn: () => api('/workspaces', { method: 'POST', body: JSON.stringify({ name: newWsName.trim() }) }),
    onSuccess: async () => { setNewWsOpen(false); setNewWsName(''); await qc.invalidateQueries({ queryKey: ['workspaces'] }); refetch(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create workspace'),
  });
  const remove = useMutation({
    mutationFn: () => api(`/workspaces/${current!.id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['workspaces'] }); router.push('/onboarding'); },
  });

  if (!current) return null;
  const canEdit = ['OWNER', 'ADMIN'].includes(current.role);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Workspace settings</CardTitle><CardDescription>Your role: <span className="font-medium text-foreground">{current.role}</span> · slug <code className="rounded bg-muted px-1 font-mono text-xs">{current.slug}</code></CardDescription></CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(''); setSaved(''); save.mutate(); }}>
            <FormError message={error} />{saved && <FormSuccess message={saved} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><FieldLabel htmlFor="ws-name">Name</FieldLabel>
                <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} required /></div>
              <div className="space-y-1.5"><FieldLabel htmlFor="ws-color">Accent color</FieldLabel>
                <Input id="ws-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} disabled={!canEdit} className="h-9 p-1" /></div>
            </div>
            <div className="space-y-1.5"><FieldLabel htmlFor="ws-desc">Description</FieldLabel>
              <Input id="ws-desc" value={description} onChange={(e) => setDescription(e.target.value)} disabled={!canEdit} placeholder="What does this workspace do?" /></div>
            {!canEdit && <p className="text-xs text-muted-foreground">Only owners and admins can edit workspace settings.</p>}
            <div className="flex gap-2">
              <Button type="submit" disabled={!canEdit || save.isPending}>{save.isPending ? 'Saving…' : 'Save settings'}</Button>
              <Button type="button" variant="outline" onClick={() => setNewWsOpen(true)}><Plus className="size-3.5" /> New workspace</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {current.role === 'OWNER' && (
        <Card className="border-destructive/40">
          <CardHeader><CardTitle className="text-destructive">Danger zone</CardTitle><CardDescription>Deleting a workspace permanently removes its projects, tasks and files.</CardDescription></CardHeader>
          <CardContent>
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}><Trash2 className="size-3.5" /> Delete workspace</Button>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={() => remove.mutate()}
        title="Delete this workspace?" description={`“${current.name}” and everything in it will be permanently deleted.`} loading={remove.isPending} />
      <Dialog open={newWsOpen} onClose={() => setNewWsOpen(false)} title="New workspace" description="You’ll be its owner.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (newWsName.trim()) createWs.mutate(); }}>
          <div className="space-y-1.5"><FieldLabel htmlFor="nws">Name</FieldLabel>
            <Input id="nws" autoFocus value={newWsName} onChange={(e) => setNewWsName(e.target.value)} placeholder="e.g. Side Projects" /></div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setNewWsOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createWs.isPending}>{createWs.isPending ? 'Creating…' : 'Create workspace'}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
