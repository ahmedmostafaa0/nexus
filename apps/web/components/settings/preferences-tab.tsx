'use client';

import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, FormSuccess } from '@/components/auth-shell';

export function PreferencesTab() {
  const { user, refreshUser } = useAuth();
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    try { setPrefs(JSON.parse(user?.notificationPrefs ?? '{}')); } catch { setPrefs({}); }
  }, [user]);

  const save = useMutation({
    mutationFn: () => api('/me/preferences', { method: 'PATCH', body: JSON.stringify({ prefs }) }),
    onSuccess: async () => { setSaved('Preferences saved.'); await refreshUser(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not save preferences'),
  });

  const rows: { key: string; label: string; hint: string }[] = [
    { key: 'TASK_ASSIGNED', label: 'Task assignments', hint: 'In-app + email when someone assigns you a task.' },
    { key: 'MENTION', label: 'Mentions', hint: 'When a comment mentions you by name.' },
    { key: 'COMMENT', label: 'Comments', hint: 'New comments on tasks assigned to you.' },
    { key: 'DUE_DATE', label: 'Deadline reminders', hint: 'Approaching due dates (in-app + email).' },
    { key: 'INVITATION', label: 'Invitations', hint: 'Workspace invitations sent to you.' },
    { key: 'email', label: 'Email delivery', hint: 'Master switch for email copies of the above.' },
  ];

  return (
    <Card>
      <CardHeader><CardTitle>Notifications</CardTitle><CardDescription>Choose what Nexus may notify you about. Changes apply immediately.</CardDescription></CardHeader>
      <CardContent>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); setError(''); setSaved(''); save.mutate(); }}>
          <FormError message={error} />{saved && <FormSuccess message={saved} />}
          {rows.map((r) => (
            <label key={r.key} className="flex items-center gap-3 rounded-lg border px-3.5 py-3 hover:bg-muted/40">
              <input
                type="checkbox" className="size-4 accent-primary"
                checked={prefs[r.key] !== false}
                onChange={(e) => setPrefs({ ...prefs, [r.key]: e.target.checked })}
                aria-label={r.label}
              />
              <span className="flex-1">
                <span className="block text-sm font-medium">{r.label}</span>
                <span className="block text-xs text-muted-foreground">{r.hint}</span>
              </span>
            </label>
          ))}
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save preferences'}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
