// The signed-in app: the frame around the current screen, wired to the signed-in person, to live updates and to the
// numbers on the navigation badges.

import { Suspense, useMemo } from 'react';
import { Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/index.ts';
import { toSummarizeCountQuery } from '@/features/meetings/index.ts';
import { myWaitingQuery } from '@/features/outreach/index.ts';
import { reviewCountQuery } from '@/features/review/index.ts';
import { useRealtimeInvalidation } from '@/shared/supabase/index.ts';
import { Skeleton } from '@/shared/ui/index.ts';
import { AppFrame } from './AppFrame.tsx';
import { NOTHING_WAITING, NavCountsContext } from './useNavCounts.ts';

export function AppShell() {
  const { profile, signOut } = useAuth();
  const account = useMemo(() => ({ person: profile?.display_name ?? null, onSignOut: () => { void signOut(); } }), [profile, signOut]);
  useRealtimeInvalidation();
  const review = useQuery({ ...reviewCountQuery(profile?.id ?? ''), enabled: profile !== null });
  const meetings = useQuery({ ...toSummarizeCountQuery(profile?.id ?? ''), enabled: profile !== null });
  const outreach = useQuery({ ...myWaitingQuery(profile?.id ?? ''), enabled: profile !== null });
  const outreachCount = outreach.data ? outreach.data.approve + outreach.data.send : 0;
  const counts = useMemo(() => ({ ...NOTHING_WAITING, review: review.data ?? 0, meetings: meetings.data ?? 0, outreach: outreachCount }),
    [review.data, meetings.data, outreachCount]);
  return (
    <NavCountsContext value={counts}>
      <AppFrame account={account}>
        {/* Screens are code-split: the frame stays put while a screen's code loads. */}
        <Suspense fallback={<div className="space-y-4"><Skeleton className="h-7 w-64" /><Skeleton className="h-56 rounded-card" /></div>}>
          <Outlet />
        </Suspense>
      </AppFrame>
    </NavCountsContext>
  );
}
