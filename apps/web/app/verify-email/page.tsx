'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { AuthShell, FormError, FormSuccess } from '@/components/auth-shell';
import { useAuth } from '@/lib/store';

function VerifyInner() {
  const params = useSearchParams();
  const { user, refreshUser } = useAuth();
  const [status, setStatus] = useState<'idle' | 'verifying' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [resent, setResent] = useState('');

  useEffect(() => {
    const token = params.get('token');
    if (!token) return;
    setStatus('verifying');
    api('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) })
      .then(async () => { setStatus('done'); await refreshUser(); })
      .catch((e) => { setStatus('error'); setError(e instanceof Error ? e.message : 'Verification failed'); });
  }, [params, refreshUser]);

  const resend = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
      setResent('Verification email sent. In local dev, check the API console for the link.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not resend'); }
  };

  return (
    <div className="space-y-4">
      <FormError message={error} />
      {resent && <FormSuccess message={resent} />}
      {status === 'verifying' && <p className="text-sm text-muted-foreground">Verifying your email…</p>}
      {status === 'done' && <FormSuccess message="Email verified — you’re all set." />}
      <form onSubmit={resend} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="email">Didn’t get it? Resend to</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </div>
        <Button type="submit" variant="outline" className="w-full">Resend verification email</Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        <Link href="/dashboard" className="font-medium text-primary hover:underline">Continue to Nexus →</Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthShell title="Verify your email" subtitle="We sent a link to your inbox when you registered.">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}><VerifyInner /></Suspense>
    </AuthShell>
  );
}
