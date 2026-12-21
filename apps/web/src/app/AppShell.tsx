// The signed-in app: the frame around the current screen, wired to the signed-in person, to live updates and to the
// numbers on the navigation badges.

import { Suspense, useMemo } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/index.ts';
import { leadFlowBoardQuery, needsYou } from '@/features/flow/index.ts';
import { toSummarizeCountQuery } from '@/features/meetings/index.ts';
import { myWaitingQuery } from '@/features/outreach/index.ts';
import { reviewCountQuery } from '@/features/review/index.ts';
import { dueNow, openTasksQuery } from '@/features/tasks/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import { useRealtimeInvalidation } from '@/shared/supabase/index.ts';
import { Skeleton } from '@/shared/ui/index.ts';
import { AppFrame } from './AppFrame.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { NavCountsContext, type NavCounts } from './useNavCounts.ts';

/** How much waits for the person behind each destination. Until a number is read, and when reading fails, it is zero. */
function useWaitingCounts(profileId: string | null): NavCounts {
  const userId = profileId ?? '';
  const enabled = profileId !== null;
  const { data: review = 0 } = useQuery({ ...reviewCountQuery(userId), enabled });
  const { data: flow = 0 } = useQuery({
    ...leadFlowBoardQuery({ owner: 'me', userId }), enabled, select: (cards) => cards.filter((card) => card.flow.step !== 'review' && needsYou(card)).length,
  });
  const { data: drafts = { approve: 0, send: 0 } } = useQuery({ ...myWaitingQuery(userId), enabled });
  const outreach = drafts.approve + drafts.send;
  const { data: meetings = 0 } = useQuery({ ...toSummarizeCountQuery(userId), enabled });
  const { data: tasks = 0 } = useQuery({ ...openTasksQuery({ assigneeId: userId }), enabled, select: (list) => dueNow(list, todayUtc()) });
  return useMemo(() => ({ review, flow, outreach, meetings, tasks }), [review, flow, outreach, meetings, tasks]);
}

export function AppShell() {
  const { profile, signOut } = useAuth();
  const { pathname } = useLocation();
  const account = useMemo(() => ({ id: profile?.id ?? null, person: profile?.display_name ?? null, onSignOut: () => { void signOut(); } }), [profile, signOut]);
  useRealtimeInvalidation();
  const counts = useWaitingCounts(profile?.id ?? null);
  return (
    <NavCountsContext value={counts}>
      <AppFrame account={account}>
        {/* Screens are code-split: the frame stays put while a screen's code loads. A screen that fails to load or to
            draw shows its own message inside the frame; moving to another address starts afresh. */}
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-7 w-64" /><Skeleton className="h-56 rounded-card" /></div>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </AppFrame>
    </NavCountsContext>
  );
}
