// The signed-in app: the frame around the current screen, wired to the signed-in person and to live updates.

import { Suspense, useMemo } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuth } from '@/features/auth/index.ts';
import { useRealtimeInvalidation } from '@/shared/supabase/index.ts';
import { Skeleton } from '@/shared/ui/index.ts';
import { AppFrame } from './AppFrame.tsx';

export function AppShell() {
  const { profile, signOut } = useAuth();
  const account = useMemo(() => ({ person: profile?.display_name ?? null, onSignOut: () => { void signOut(); } }), [profile, signOut]);
  useRealtimeInvalidation();
  return (
    <AppFrame account={account}>
      {/* Screens are code-split: the frame stays put while a screen's code loads. */}
      <Suspense fallback={<div className="space-y-4"><Skeleton className="h-7 w-64" /><Skeleton className="h-56 rounded-card" /></div>}>
        <Outlet />
      </Suspense>
    </AppFrame>
  );
}
