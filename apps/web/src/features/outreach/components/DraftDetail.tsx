// The open draft: to whom, on which lead and company, who wrote it (by a person or by that person's agent); the
// message as it will go (channel, language, address, subject, text, with the opt-out sentence and the advertisement
// mark highlighted); an edited draft can show the text as first written. Beside it the checks before approval,
// each failing one in red with what to do, so the reason is known before anyone clicks.

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { AgentMark, Avatar, Badge, Button, CheckList, Notice, Section, StatusBadge, statusTone } from '@/shared/ui/index.ts';
import type { QueueDraft } from '../api.ts';
import { blockerText, draftChecks, uncheckedBlockers } from '../blockers.ts';
import { channelLabel, draftStatusLabel, kindLabel, kindTone, languageLabel } from '../labels.ts';

const MARK = 'פרסומת';

/** The text with the opt-out sentence (green) and the advertisement mark (amber) picked out. */
export function MessageText({ text, optOut, dir }: { text: string; optOut: string | null; dir: 'rtl' | 'ltr' | 'auto' }) {
  const { t } = useI18n();
  const parts: ReactNode[] = [];
  const marks = [optOut, MARK].filter((part): part is string => part !== null && part !== '');
  let rest = text;
  let key = 0;
  while (rest !== '') {
    const hits = marks.map((mark) => ({ mark, at: rest.indexOf(mark) })).filter((hit) => hit.at >= 0).sort((a, b) => a.at - b.at);
    const hit = hits[0];
    if (!hit) {
      parts.push(rest);
      break;
    }
    if (hit.at > 0) parts.push(rest.slice(0, hit.at));
    parts.push(hit.mark === MARK
      ? <mark key={key++} title={t('outreach.markTitle')} className="rounded-xs bg-signal-soft px-0.5 text-signal-fg">{hit.mark}</mark>
      : <mark key={key++} title={t('outreach.optOutTitle')} className="rounded-xs bg-success-soft px-0.5 text-fg">{hit.mark}</mark>);
    rest = rest.slice(hit.at + hit.mark.length);
  }
  return <p dir={dir} className="whitespace-pre-wrap break-words text-md leading-[26px] text-fg">{parts}</p>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-3 border-b border-line py-2 text-sm last:border-b-0">
      <span className="text-subtle">{label}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** The address the draft goes to, on its channel. */
export function recipientOf(draft: Pick<QueueDraft, 'channel' | 'recipient_email' | 'recipient_phone' | 'recipient_linkedin'>): string | null {
  if (draft.channel === 'email') return draft.recipient_email;
  if (draft.channel === 'whatsapp') return draft.recipient_phone;
  if (draft.channel === 'linkedin') return draft.recipient_linkedin;
  return null;
}

interface DraftDetailProps {
  draft: QueueDraft;
  position: number;
  total: number;
  /** The opt-out sentence of the draft's language as the settings say it now, to highlight it. */
  optOut: string | null;
  /** Names of people by id, for who approved and sent. */
  names: ReadonlyMap<string, string>;
}

export function DraftDetail({ draft, position, total, optOut, names }: DraftDetailProps) {
  const { t } = useI18n();
  const format = useFormat();
  const [showOriginal, setShowOriginal] = useState(false);
  const dir = draft.language === 'he' ? 'rtl' : draft.language === 'en' ? 'ltr' : 'auto';
  const writer = draft.created_by_name ?? t('outreach.someone');
  const address = recipientOf(draft);
  const checks = draftChecks(draft);
  const others = uncheckedBlockers(checks, draft.blockers);
  const waiting = draft.status === 'pending' || draft.status === 'approved';
  const nameOf = (id: string | null) => (id === null ? t('outreach.someone') : names.get(id) ?? t('outreach.someone'));

  return (
    <div className="flex flex-col gap-5 px-3 pb-24 pt-4 md:px-6 md:pb-6 md:pt-5">
      <div className="flex items-start gap-3">
        <Avatar name={draft.contact_name ?? '?'} size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-fg"><bdi>{draft.contact_name ?? t('outreach.noContact')}</bdi></h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {draft.contact_job_title && <bdi>{draft.contact_job_title}</bdi>}
            {draft.company_id !== null && (
              <Link to={`/companies/${draft.company_id}`} className="font-medium text-link hover:underline"><bdi>{draft.company_name}</bdi></Link>
            )}
            {draft.lead_id !== null && (
              <Link to={`/leads/${draft.lead_id}`} className="max-w-full truncate text-link hover:underline">
                <bdi>{t('outreach.leadLink', { lead: draft.lead_title ?? `#${draft.lead_id}` })}</bdi>
              </Link>
            )}
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-subtle">
            <Badge tone={kindTone(draft.kind)}>{kindLabel(t, draft.kind)}</Badge>
            <StatusBadge tone={statusTone('draft', draft.status)}>{draftStatusLabel(t, draft.status)}</StatusBadge>
            {draft.via_agent
              ? <AgentMark>{t('outreach.byAgent', { name: writer })}</AgentMark>
              : <span>{t('outreach.byPerson', { name: writer })}</span>}
            <span>{format.dateTime(draft.created_at)}</span>
          </p>
        </div>
        <span className="tabular shrink-0 text-xs text-subtle">{position} / {total}</span>
      </div>

      <div className="grid gap-5 wide:grid-cols-[minmax(0,1fr)_250px]">
        <div className="min-w-0">
          <div className="rounded-card border border-line px-4">
            <Row label={t('outreach.field.channel')}>
              <span className="flex flex-wrap items-center gap-2">
                <b className="font-medium">{channelLabel(t, draft.channel)}</b>
                <Badge>{languageLabel(t, draft.language)}</Badge>
              </span>
            </Row>
            <Row label={t('outreach.field.to')}>
              {address ? <bdi dir="ltr" className="break-all">{address}</bdi> : <span className="text-danger-fg">{t('outreach.noAddress')}</span>}
              {draft.recipient_country && <span className="ms-2 text-xs text-subtle"><bdi>{draft.recipient_country}</bdi></span>}
            </Row>
            {draft.channel === 'email' && (
              <Row label={t('outreach.field.subject')}>
                {draft.subject ? <MessageText text={draft.subject} optOut={null} dir={dir} /> : <span className="text-subtle">—</span>}
              </Row>
            )}
            <div className="py-3">
              <MessageText text={showOriginal ? draft.original_content ?? draft.content : draft.content} optOut={optOut} dir={dir} />
            </div>
          </div>
          {draft.edited && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-subtle">
              <Badge>{t('outreach.edited')}</Badge>
              <Button variant="ghost" size="sm" offlineOk aria-pressed={showOriginal} onClick={() => setShowOriginal(!showOriginal)}>
                {showOriginal ? t('outreach.showCurrent') : t('outreach.showOriginal')}
              </Button>
              {showOriginal && <span>{t('outreach.originalShown')}</span>}
            </div>
          )}
          {draft.review_note && (
            <Notice className="mt-3" tone={draft.status === 'rejected' ? 'neutral' : 'info'}>
              <span className="font-medium text-fg">{t('outreach.reviewNote')}</span> <bdi>{draft.review_note}</bdi>
            </Notice>
          )}
          {waiting && <Notice className="mt-3" icon={Info}>{t('outreach.nothingSent')}</Notice>}
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          {waiting && (
            <Section title={draft.status === 'pending' ? t('outreach.checks.approve') : t('outreach.checks.send')}>
              <CheckList
                label={draft.status === 'pending' ? t('outreach.checks.approve') : t('outreach.checks.send')}
                passedLabel={t('outreach.check.passed')}
                failedLabel={t('outreach.check.failed')}
                items={[
                  ...checks.map((check) => {
                    const failing = check.codes.filter((code) => draft.blockers.includes(code));
                    return { key: check.key, label: t(check.label), passed: failing.length === 0,
                      detail: failing.length === 0 ? undefined : failing.map((code) => blockerText(t, code)).join(' ') };
                  }),
                  ...others.map((code) => ({ key: code, label: blockerText(t, code), passed: false })),
                ]}
              />
            </Section>
          )}
          {draft.status === 'approved' && draft.reviewed_at && (
            <p className="text-xs text-subtle">{t('outreach.approvedBy', { name: nameOf(draft.reviewed_by), when: format.dateTime(draft.reviewed_at) })}</p>
          )}
          {draft.status === 'sent' && draft.sent_at && (
            <p className="text-sm text-muted">{t('outreach.sentBy', { name: nameOf(draft.sent_by), when: format.dateTime(draft.sent_at) })}</p>
          )}
          {draft.status === 'rejected' && draft.reviewed_at && (
            <p className="text-sm text-muted">{t('outreach.rejectedBy', { name: nameOf(draft.reviewed_by), when: format.dateTime(draft.reviewed_at) })}</p>
          )}
        </aside>
      </div>
    </div>
  );
}
