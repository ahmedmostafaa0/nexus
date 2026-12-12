'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Mail } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { AuthShell, FormError } from '@/components/auth-shell';

export default function OnboardingPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && !user) {
    return (
      <AuthShell title="Let’s get you set up" subtitle="Create an account first.">
        <Link href="/register"><Button className="w-full">Create account</Button></Link>
      </AuthShell>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (!name.trim()) { setError('Workspace name is required'); return; }
    setBusy(true);
    try {
      await api('/workspaces', { method: 'POST', body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined }) });
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workspace');
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Create your workspace" subtitle="A workspace holds your projects, team and settings. You can create more later.">
      <form onSubmit={submit} className="space-y-4">
        <FormError message={error} />
        <div className="space-y-1.5">
          <Label htmlFor="ws-name"><Building2 className="mr-1 inline size-3.5" /> Workspace name</Label>
          <Input id="ws-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Studio" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws-desc">What is it for? <span className="text-muted-foreground">(optional)</span></Label>
          <Input id="ws-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Product team shipping web + mobile" />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Creating…' : 'Create workspace'}</Button>
      </form>
      <div className="mt-6 space-y-2.5 text-sm text-muted-foreground">
        <p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> You’re the owner — full control, changeable later.</p>
        <p className="flex gap-2"><Mail className="mt-0.5 size-4 shrink-0 text-primary" /> Invite teammates from Settings → Members once you’re in.</p>
      </div>
    </AuthShell>
  );
}
