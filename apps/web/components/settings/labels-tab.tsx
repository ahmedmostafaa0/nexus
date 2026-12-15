'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/store';
import type { Label } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function LabelsTab() {
  const { current } = useWorkspace();
  const qc = useQueryClient();
  const workspaceId = current?.id;
  const [name, setName] = useState('');
  const [color, setColor] = useState('#6366f1');
  const labels = useQuery<Label[]>({
    queryKey: ['labels', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api<Label[]>(`/workspaces/${workspaceId}/labels`),
  });
  const create = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/labels`, { method: 'POST', body: JSON.stringify({ name: name.trim(), color }) }),
    onSuccess: () => { setName(''); qc.invalidateQueries({ queryKey: ['labels', workspaceId] }); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/workspaces/${workspaceId}/labels/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['labels', workspaceId] }),
  });
  if (!workspaceId) return null;
  return (
    <Card>
      <CardHeader><CardTitle>Labels</CardTitle><CardDescription>Workspace-wide tags for filtering tasks. Managers and above can manage labels.</CardDescription></CardHeader>
      <CardContent>
        <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Label name" className="max-w-xs flex-1" aria-label="Label name" />
          <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-14 p-1" aria-label="Label color" />
          <Button type="submit" disabled={create.isPending}><Plus className="size-3.5" /> Add label</Button>
        </form>
        {create.isError && <p className="mb-3 text-sm text-destructive">{(create.error as Error).message}</p>}
        <div className="flex flex-wrap gap-2">
          {(labels.data ?? []).map((l) => (
            <span key={l.id} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium" style={{ borderColor: `${l.color}55`, backgroundColor: `${l.color}1f`, color: l.color }}>
              {l.name}
              <button aria-label={`Delete label ${l.name}`} onClick={() => remove.mutate(l.id)}><Trash2 className="size-3 text-destructive" /></button>
            </span>
          ))}
          {labels.data?.length === 0 && <p className="text-sm text-muted-foreground">No labels yet.</p>}
        </div>
      </CardContent>
    </Card>
  );
}
