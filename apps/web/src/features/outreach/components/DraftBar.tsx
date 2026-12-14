// The bar under the open draft, by its status. Pending: Approve (disabled with the reason while something blocks),
// Edit, Reject. Approved: copy the text and the subject, open the person's mail, LinkedIn profile or WhatsApp with the
// message, then "Mark as sent". Sent and rejected drafts: a read-only line.

import { CheckCheck, CircleSlash, Copy, ExternalLink, Pencil, Send, ThumbsUp } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Button, DecisionBar, Kbd, buttonClasses, useToast } from '@/shared/ui/index.ts';
import type { QueueDraft } from '../api.ts';
import { firstBlocker } from '../blockers.ts';
import { channelLabel } from '../labels.ts';
import { linkedinHref, mailtoHref, whatsappHref } from '../text.ts';

export type DraftDecision = 'approve' | 'edit' | 'reject' | 'send';

/** Where the approved message opens: the person's mail, the LinkedIn profile, or WhatsApp; null when the address is missing. */
export function channelHref(draft: QueueDraft): string | null {
  if (draft.channel === 'email' && draft.recipient_email) return mailtoHref(draft.recipient_email, draft.subject, draft.content);
  if (draft.channel === 'whatsapp' && draft.recipient_phone) return whatsappHref(draft.recipient_phone, draft.content);
  if (draft.channel === 'linkedin' && draft.recipient_linkedin) return linkedinHref(draft.recipient_linkedin);
  return null;
}

interface DraftBarProps {
  draft: QueueDraft;
  busy: boolean;
  onDecide: (decision: DraftDecision) => void;
  names: ReadonlyMap<string, string>;
}

export function DraftBar({ draft, busy, onDecide, names }: DraftBarProps) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const blocked = firstBlocker(t, draft.blockers);

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ tone: 'success', title: done });
    } catch {
      toast({ tone: 'error', title: t('outreach.copyFailed') });
    }
  }

  if (draft.status === 'sent' || draft.status === 'rejected') {
    const who = (id: string | null) => (id === null ? t('outreach.someone') : names.get(id) ?? t('outreach.someone'));
    const Icon = draft.status === 'sent' ? CheckCheck : CircleSlash;
    return (
      <div className="sticky bottom-0 mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line bg-sunken px-6 py-3 text-sm text-muted max-md:px-3">
        <Icon aria-hidden="true" size={16} className={`shrink-0 ${draft.status === 'sent' ? 'text-success-fg' : 'text-danger-fg'}`} />
        <b className="font-semibold text-fg">
          {draft.status === 'sent'
            ? t('outreach.sentBy', { name: who(draft.sent_by), when: format.dateTime(draft.sent_at) })
            : t('outreach.rejectedBy', { name: who(draft.reviewed_by), when: format.dateTime(draft.reviewed_at) })}
        </b>
        {draft.status === 'rejected' && draft.review_note && <bdi className="min-w-0">{draft.review_note}</bdi>}
      </div>
    );
  }

  if (draft.status === 'approved') {
    const href = channelHref(draft);
    const openLabel = t(draft.channel === 'linkedin' ? 'outreach.open.linkedin' : draft.channel === 'whatsapp' ? 'outreach.open.whatsapp' : 'outreach.open.email');
    return (
      <DecisionBar label={t('outreach.bar.send')} hint={<><Kbd keys="S" />{t('outreach.hint.send')}</>}>
        <Button variant="success" icon={Send} kbd="S" loading={busy} disabled={blocked !== null} disabledReason={blocked ?? undefined} onClick={() => onDecide('send')}>
          {t('outreach.markSent')}
        </Button>
        {href && (
          <a href={href} target={href.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer" className={buttonClasses({ variant: 'secondary' })}>
            <ExternalLink aria-hidden="true" size={16} />{openLabel}
          </a>
        )}
        <Button variant="secondary" icon={Copy} offlineOk onClick={() => { void copy(draft.content, t('outreach.copiedText')); }}>{t('outreach.copyText')}</Button>
        {draft.channel === 'email' && draft.subject && (
          <Button variant="ghost" icon={Copy} offlineOk onClick={() => { void copy(draft.subject ?? '', t('outreach.copiedSubject')); }}>{t('outreach.copySubject')}</Button>
        )}
        <span className="sr-only">{t('outreach.sendOn', { channel: channelLabel(t, draft.channel) })}</span>
      </DecisionBar>
    );
  }

  return (
    <DecisionBar label={t('outreach.bar.approve')} hint={<><Kbd keys="J" /><Kbd keys="K" />{t('outreach.hint.approve')}</>}>
      <Button variant="success" icon={ThumbsUp} kbd="A" loading={busy} disabled={blocked !== null} disabledReason={blocked ?? undefined} onClick={() => onDecide('approve')}>
        {t('outreach.approve')}
      </Button>
      <Button variant="secondary" icon={Pencil} kbd="E" disabled={busy} onClick={() => onDecide('edit')}>{t('outreach.editDraft')}</Button>
      <Button variant="danger" icon={CircleSlash} kbd="R" disabled={busy} onClick={() => onDecide('reject')}>{t('outreach.reject.action')}</Button>
    </DecisionBar>
  );
}
