// The way from a meeting on a card to its preparation: finds it, or starts one, and goes there.

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { ButtonLink, EmptyState, ErrorBox, PageBody, PageHeader, SkeletonRows } from '@/shared/ui/index.ts';
import { openMeetingPrep } from '../api.ts';

export function CallForMeetingPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const meetingId = Number(useParams().id);
  const open = useAction(async (id: number) => ({ prepId: Number.isInteger(id) ? await openMeetingPrep(id) : null }), { invalidates: [['call_preps', 'list']] });
  const asked = useRef<number | null>(null);
  const [missing, setMissing] = useState(false);

  async function go() {
    const answer = await open.run(meetingId);
    if (answer === undefined) return;
    if (answer.prepId === null) setMissing(true);
    else void navigate(`/calls/${answer.prepId}`, { replace: true });
  }
  // Once for each meeting: opening may start a preparation, and two would be one too many.
  useEffect(() => {
    if (asked.current === meetingId) return;
    asked.current = meetingId;
    void go();
  });

  return (
    <>
      <PageHeader title={t('nav.calls')} breadcrumb={[{ label: t('nav.calls'), to: '/calls' }]} />
      <PageBody>
        {open.error ? <ErrorBox message={open.error} onRetry={() => { void go(); }} />
          : missing ? <EmptyState icon={CalendarClock} title={t('meetings.notFound')} action={<ButtonLink to="/calls">{t('calls.back')}</ButtonLink>}>{t('meetings.notFoundHint')}</EmptyState>
            : <SkeletonRows rows={6} />}
      </PageBody>
    </>
  );
}
