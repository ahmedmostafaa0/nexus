'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Mail, Trash2, UserRound } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth, useWorkspace } from '@/lib/store';
import type { Member, Role } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { ConfirmDialog } from '@/components/ui/dialog';
import { FormError, FormSuccess } from '@/components/auth-shell';
import { ErrorState, Skeleton } from '@/components/empty-state';

type InvitationView = { id: string; email: string; role: Role; acceptedAt?: string | null; expiresAt: string; createdAt: string };

const ROLES: Role[] = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'];
const ROLE_BLURB: Record<Role, string> = {
  OWNER: 'Full control, including billing and deletion.',
  ADMIN: 'Manages members, settings and billing.',
  MANAGER: 'Creates projects, invites members.',
  MEMBER: 'Creates and edits tasks, comments.',
  VIEWER: 'Read-only access.',
};

export function MembersTab() {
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
