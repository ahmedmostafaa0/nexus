'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Mail } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/store';
import type { User } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label as FieldLabel } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { FormError, FormSuccess } from '@/components/auth-shell';

export function ProfileTab() {
  const { user, refreshUser } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    if (user) {
      setName(user.name); setBio(user.bio ?? ''); setTimezone(user.timezone ?? 'UTC'); setAvatarUrl(user.avatarUrl ?? '');
    }
  }, [user]);

  const save = useMutation({
    mutationFn: () => api<User>('/me', { method: 'PATCH', body: JSON.stringify({ name, bio: bio || undefined, timezone, avatarUrl: avatarUrl || undefined }) }),
    onSuccess: async () => { setSaved('Profile saved.'); await refreshUser(); qc.invalidateQueries({ queryKey: ['members'] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not save profile'),
  });

  return (
    <Card>
      <CardHeader><CardTitle>Profile</CardTitle><CardDescription>How you appear across Nexus.</CardDescription></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(''); setSaved(''); save.mutate(); }}>
          <FormError message={error} />{saved && <FormSuccess message={saved} />}
          <div className="flex items-center gap-3">
            <Avatar name={name || user?.name || '?'} url={avatarUrl || undefined} size="lg" />
            <div className="space-y-1.5">
              <FieldLabel htmlFor="avatarUrl">Avatar URL</FieldLabel>
              <Input id="avatarUrl" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://… (optional)" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <FieldLabel htmlFor="pf-name">Full name</FieldLabel>
              <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <FieldLabel htmlFor="pf-tz">Timezone</FieldLabel>
              <Input id="pf-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <FieldLabel htmlFor="pf-bio">Bio</FieldLabel>
            <Input id="pf-bio" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="A line about you (optional)" />
          </div>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Mail className="size-3.5" /> {user?.email}
            {user?.emailVerified
              ? <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><Check className="size-3.5" /> verified</span>
              : <span className="text-amber-600 dark:text-amber-400">not verified — check your inbox for the verification link</span>}
          </p>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
