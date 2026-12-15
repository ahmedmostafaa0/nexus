'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useWorkspace } from '@/lib/store';
import { PageHeader } from '@/components/layout/app-shell';
import { Skeleton } from '@/components/empty-state';
import { cn } from '@/lib/utils';
import { ProfileTab } from '@/components/settings/profile-tab';
import { WorkspaceTab } from '@/components/settings/workspace-tab';
import { MembersTab } from '@/components/settings/members-tab';
import { LabelsTab } from '@/components/settings/labels-tab';
import { BillingTab } from '@/components/settings/billing-tab';
import { PreferencesTab } from '@/components/settings/preferences-tab';

type Tab = 'profile' | 'workspace' | 'members' | 'labels' | 'billing' | 'preferences';

function SettingsInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { current } = useWorkspace();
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
          {tab === 'workspace' && current && <WorkspaceTab key={current.id} />}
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
