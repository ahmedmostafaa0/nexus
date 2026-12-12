'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, useWorkspace } from '@/lib/store';
import { AppShell } from '@/components/layout/app-shell';
import { Skeleton } from '@/components/empty-state';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { current, isLoading: wsLoading, workspaces } = useWorkspace();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => {
    // First-run users land on onboarding to create their first workspace.
    if (user && !wsLoading && workspaces.length === 0) router.replace('/onboarding');
  }, [user, wsLoading, workspaces.length, router]);

  if (loading || !user || wsLoading || !current) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6" aria-busy="true">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-2/3" />
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}
