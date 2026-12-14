'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, LogOut, Mail, Plus, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth, useWorkspace } from '@/lib/store';
import type { Label, Member, Role, User } from '@/lib/types';
import { PageHeader } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label as FieldLabel, Select } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { FormError, FormSuccess } from '@/components/auth-shell';
import { ErrorState, Skeleton } from '@/components/empty-state';
import { cn } from '@/lib/utils';

type Tab = 'profile' | 'workspace' | 'members' | 'labels' | 'billing' | 'preferences';
type InvitationView = { id: string; email: string; role: Role; acceptedAt?: string | null; expiresAt: string; createdAt: string };

const ROLES: Role[] = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'];
const ROLE_BLURB: Record<Role, string> = {
  OWNER: 'Full control, including billing and deletion.',
  ADMIN: 'Manages members, settings and billing.',
  MANAGER: 'Creates projects, invites members.',
  MEMBER: 'Creates and edits tasks, comments.',
  VIEWER: 'Read-only access.',
};

function ProfileTab() {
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

function WorkspaceTab() {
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

  useEffect(() => {
    if (current) { setName(current.name); setDescription(current.description ?? ''); setColor(current.color ?? '#6366f1'); }
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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

function MembersTab() {
  const { current } = useWorkspace();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('MEMBER');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const workspaceId = current?.id;

  const members = useQuery<Member[]>({
    queryKey: ['members', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api<Member[]>(`/workspaces/${workspaceId}/members`),
  });
  const invitations = useQuery<InvitationView[]>({
    queryKey: ['invitations', workspaceId],
    enabled: !!workspaceId && !!current && ['OWNER', 'ADMIN', 'MANAGER'].includes(current.role),
    queryFn: () => api<InvitationView[]>(`/workspaces/${workspaceId}/invitations`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['members', workspaceId] });
    qc.invalidateQueries({ queryKey: ['invitations', workspaceId] });
    qc.invalidateQueries({ queryKey: ['workspaces'] });
  };
  const invite = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/invitations`, { method: 'POST', body: JSON.stringify({ email: email.trim(), role }) }),
    onSuccess: (data) => {
      const token = (data as { devToken?: string })?.devToken;
      setEmail('');
      setNotice(token
        ? `Invitation created. In local dev the acceptance link is: /invitations/accept?token=${token} (also emailed if SMTP is configured).`
        : 'Invitation sent.');
      invalidate();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not send invitation'),
  });
  const changeRole = useMutation({
    mutationFn: (v: { userId: string; role: Role }) => api(`/workspaces/${workspaceId}/members/${v.userId}`, { method: 'PATCH', body: JSON.stringify({ role: v.role }) }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not update role'),
  });
  const removeMember = useMutation({
    mutationFn: (userId: string) => api(`/workspaces/${workspaceId}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: () => { setRemoveTarget(null); invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not remove member'),
  });
  const cancelInvitation = useMutation({
    mutationFn: (id: string) => api(`/workspaces/${workspaceId}/invitations/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
  const leave = useMutation({
    mutationFn: () => api(`/workspaces/${workspaceId}/members/${user!.id}/leave`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['workspaces'] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not leave workspace'),
  });

  if (!workspaceId || !current) return null;
  const canManage = ['OWNER', 'ADMIN'].includes(current.role);
  const canInvite = ['OWNER', 'ADMIN', 'MANAGER'].includes(current.role);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Invite a teammate</CardTitle><CardDescription>They’ll receive an email invitation (logged to the API console when SMTP isn’t configured).</CardDescription></CardHeader>
        <CardContent>
          <FormError message={error} />
          {notice && <div className="mb-3"><FormSuccess message={notice} /></div>}
          {canInvite ? (
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setError(''); setNotice(''); if (email.trim()) invite.mutate(); }}>
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" className="max-w-xs flex-1" aria-label="Invitation email" />
              <Select value={role} onChange={(e) => setRole(e.target.value as Role)} className="w-36" aria-label="Invitation role">
                {ROLES.filter((r) => r !== 'OWNER').map((r) => <option key={r} value={r}>{r}</option>)}
              </Select>
              <Button type="submit" disabled={invite.isPending}><Mail className="size-3.5" /> {invite.isPending ? 'Inviting…' : 'Send invitation'}</Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Your role ({current.role}) can’t invite members. Ask a manager, admin or the owner.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Members ({members.data?.length ?? 0})</CardTitle><CardDescription>Roles are enforced by the API on every request.</CardDescription></CardHeader>
        <CardContent>
          {members.isLoading ? <Skeleton className="h-32 w-full" /> : members.isError ? (
            <ErrorState message="Could not load members." onRetry={() => members.refetch()} />
          ) : (
            <ul className="divide-y">
              {(members.data ?? []).map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar name={m.user.name} url={m.user.avatarUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.user.name}{m.userId === user?.id ? ' (you)' : ''}</p>
                    <p className="truncate text-xs text-muted-foreground">{m.user.email}</p>
                  </div>
                  <span className="hidden text-xs text-muted-foreground md:block" title={ROLE_BLURB[m.role]}>{ROLE_BLURB[m.role]}</span>
                  {canManage && m.role !== 'OWNER' ? (
                    <Select value={m.role} onChange={(e) => changeRole.mutate({ userId: m.userId, role: e.target.value as Role })} className="w-32" aria-label={`Role for ${m.user.name}`}>
                      {ROLES.filter((r) => r !== 'OWNER').map((r) => <option key={r} value={r}>{r}</option>)}
                    </Select>
                  ) : (
                    <span className="rounded-full border px-2.5 py-1 text-xs font-medium">{m.role}</span>
                  )}
                  {canManage && m.userId !== user?.id && m.role !== 'OWNER' && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setRemoveTarget(m)}><Trash2 className="size-3.5" /> Remove</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 border-t pt-4">
            <Button variant="outline" size="sm" onClick={() => leave.mutate()} disabled={leave.isPending}>
              <LogOut className="size-3.5" /> Leave workspace
            </Button>
            {current.role === 'OWNER' && <p className="mt-1.5 text-xs text-muted-foreground">Owners must delete the workspace or transfer ownership first (Settings → Workspace).</p>}
          </div>
        </CardContent>
      </Card>

      {invitations.data && invitations.data.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Pending invitations</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {invitations.data.filter((i) => !i.acceptedAt).map((inv) => (
                <li key={inv.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <UserRound className="size-4 text-muted-foreground" />
                  <span className="flex-1 truncate">{inv.email} <span className="text-muted-foreground">· {inv.role} · expires {new Date(inv.expiresAt).toLocaleDateString()}</span></span>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => cancelInvitation.mutate(inv.id)}>Cancel</Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog open={!!removeTarget} onClose={() => setRemoveTarget(null)} onConfirm={() => removeTarget && removeMember.mutate(removeTarget.userId)}
        title="Remove member?" description={`${removeTarget?.user.name} will lose access to this workspace immediately. Their task assignments will be cleared.`} loading={removeMember.isPending} />
    </div>
  );
}

function LabelsTab() {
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

interface Plan { tier: string; name: string; priceMonthly: number; limits: { maxMembers: number; maxProjects: number; maxStorageBytes: number; features: string[] } }

function BillingTab() {
  const { current } = useWorkspace();
  const qc = useQueryClient();
  const workspaceId = current?.id;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const plans = useQuery<Plan[]>({ queryKey: ['plans'], queryFn: () => api<Plan[]>('/billing/plans') });
  const sub = useQuery<{ plan: string; status: string } | null>({
    queryKey: ['subscription', workspaceId],
    enabled: !!workspaceId,
    queryFn: () => api(`/workspaces/${workspaceId}/billing`),
  });

  const params = useSearchParams();
  const billingParam = params.get('billing');

  const checkout = useMutation({
    mutationFn: async (tier: string) => {
      const data = await api<{ url: string; mode: string }>(`/workspaces/${workspaceId}/billing/checkout`, { method: 'POST', body: JSON.stringify({ tier }) });
      return data;
    },
    onSuccess: async (data, tier) => {
      if (data.mode === 'stripe' && data.url) { window.location.href = data.url; return; }
      // Test stub: complete immediately so the demo flow finishes.
      await api(`/workspaces/${workspaceId}/billing/complete-stub`, { method: 'POST', body: JSON.stringify({ tier }) });
      setNotice(`Plan updated to ${tier} (test mode — no charge made).`);
      qc.invalidateQueries({ queryKey: ['subscription', workspaceId] });
      qc.invalidateQueries({ queryKey: ['workspaces'] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Checkout failed'),
  });

  const portal = useMutation({
    mutationFn: () => api<{ url: string }>(`/workspaces/${workspaceId}/billing/portal`, { method: 'POST' }),
    onSuccess: (d) => { window.location.href = d.url; },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not open the subscription portal'),
  });

  if (!workspaceId) return null;
  const canManageBilling = !!current && ['OWNER', 'ADMIN'].includes(current.role);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><CreditCard className="size-4" /> Current plan</CardTitle>
          <CardDescription>
            {sub.isLoading ? 'Loading…' : <>You’re on <span className="font-medium text-foreground">{sub.data?.plan ?? 'FREE'}</span> ({sub.data?.status ?? 'active'}). {!canManageBilling && 'Only owners and admins can change plans.'}</>}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <FormError message={error} />{notice && <FormSuccess message={notice} />}
          {billingParam === 'success' && <FormSuccess message="Payment completed — Stripe is confirming your subscription; your plan updates here within seconds (refresh if it has not appeared yet)." />}
          {billingParam === 'cancelled' && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">Checkout was cancelled — no charge was made and your plan is unchanged.</p>}
          {canManageBilling && sub.data?.plan && sub.data.plan !== 'FREE' && (
            <Button variant="outline" onClick={() => portal.mutate()} disabled={portal.isPending}>
              {portal.isPending ? 'Opening…' : 'Manage subscription'}
            </Button>
          )}
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        {(plans.data ?? []).map((p) => (
          <Card key={p.tier} className={cn(sub.data?.plan === p.tier && 'ring-2 ring-primary')}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
              <CardDescription>
                <span className="text-2xl font-semibold text-foreground">${p.priceMonthly}</span> / member / month ·{' '}
                {p.limits.maxMembers === -1 ? 'Unlimited members' : `Up to ${p.limits.maxMembers} members`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li>{p.limits.maxProjects === -1 ? 'Unlimited projects' : `Up to ${p.limits.maxProjects} active projects`}</li>
                {p.limits.features.map((f) => <li key={f} className="flex items-center gap-1.5"><Check className="size-3.5 text-emerald-500" /> {f}</li>)}
              </ul>
              <Button className="mt-4 w-full" variant={sub.data?.plan === p.tier ? 'secondary' : 'default'}
                disabled={!canManageBilling || p.tier === 'FREE' || checkout.isPending}
                onClick={() => checkout.mutate(p.tier)}>
                {sub.data?.plan === p.tier ? 'Current plan' : p.tier === 'FREE' ? 'Free tier' : `Upgrade to ${p.name}`}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5" /> Payments run through Stripe in test mode when configured; entitlements are always enforced server-side.
      </p>
    </div>
  );
}

function PreferencesTab() {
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

function SettingsInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'profile');

  useEffect(() => {
    const t = params.get('tab') as Tab | null;
    if (t && ['profile', 'workspace', 'members', 'labels', 'billing', 'preferences'].includes(t)) setTab(t);
  }, [params]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'profile', label: 'Profile' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'members', label: 'Members' },
    { id: 'labels', label: 'Labels' },
    { id: 'billing', label: 'Billing' },
    { id: 'preferences', label: 'Notifications' },
  ];

  return (
    <div>
      <PageHeader title="Settings" description="Account, workspace, team and plan preferences." />
      <div className="flex gap-5">
        <nav className="hidden w-44 shrink-0 md:block" aria-label="Settings sections">
          <ul className="space-y-1">
            {tabs.map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => { setTab(t.id); router.replace(`/settings?tab=${t.id}`); }}
                  aria-current={tab === t.id ? 'page' : undefined}
                  className={cn('w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors', tab === t.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          <div className="mb-4 flex gap-1 overflow-x-auto md:hidden" role="tablist" aria-label="Settings sections">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id}
                onClick={() => { setTab(t.id); router.replace(`/settings?tab=${t.id}`); }}
                className={cn('whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium', tab === t.id ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground')}>
                {t.label}
              </button>
            ))}
          </div>
          {tab === 'profile' && <ProfileTab />}
          {tab === 'workspace' && <WorkspaceTab />}
          {tab === 'members' && <MembersTab />}
          {tab === 'labels' && <LabelsTab />}
          {tab === 'billing' && <BillingTab />}
          {tab === 'preferences' && <PreferencesTab />}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <SettingsInner />
    </Suspense>
  );
}
