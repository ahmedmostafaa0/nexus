'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { AuthShell, FormError, FormSuccess } from '@/components/auth-shell';

function AcceptInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    setError(''); setBusy(true);
    try {
      await api('/invitations/accept', { method: 'POST', body: JSON.stringify({ token: params.get('token') ?? '' }) });
      setDone(true);
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      setTimeout(() => router.push('/dashboard'), 900);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept invitation');
    } finally { setBusy(false); }
  };

  if (!user) {
    return (
      <p className="text-sm leading-relaxed text-muted-foreground">
        You’re invited to join a workspace. <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link> with the invited email address first, then return to this link.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <FormError message={error} />
      {done && <FormSuccess message="Welcome aboard! Taking you to the workspace…" />}
      <p className="text-sm text-muted-foreground">Signed in as <span className="font-medium text-foreground">{user.email}</span>. Accepting adds you to the workspace with the role you were invited with.</p>
      <Button className="w-full" onClick={accept} disabled={busy || done}>{busy ? 'Accepting…' : 'Accept invitation'}</Button>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <AuthShell title="You’ve been invited" subtitle="Join your team’s workspace on Nexus.">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}><AcceptInner /></Suspense>
    </AuthShell>
  );
}
