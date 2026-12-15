'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useWorkspace } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, FormSuccess } from '@/components/auth-shell';
import { cn } from '@/lib/utils';


interface Plan { tier: string; name: string; priceMonthly: number; limits: { maxMembers: number; maxProjects: number; maxStorageBytes: number; features: string[] } }

export function BillingTab() {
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
