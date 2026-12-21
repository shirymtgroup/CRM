// The people of a company, in the rail of the company page: who they are, how to reach them, whether their role was
// checked, and the actions on each (edit, "role checked today", delete). "+" adds a person in a side panel. People an
// agent suggested are a small group of their own under the list, each confirmed or set aside with a reason.

import { useState } from 'react';
import { Check, Ellipsis, Mail, Pencil, Phone, Plus, ShieldCheck, Trash2, UserRound, UserX, X } from 'lucide-react';
import { DEPARTMENTS, DISMISS_REASONS } from '@ymt/domain';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { DAY_MS } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { AgentMark, Avatar, Badge, Button, CountBadge, IconButton, Menu, Section, SidePanel, buttonClasses, useConfirm, usePrompt, useToast } from '@/shared/ui/index.ts';
import { checkContactRole, confirmContact, deleteContact, dismissContact, type Contact, type DismissReason } from '../api.ts';
import { CONTACT_LIMITS, ContactForm } from './ContactForm.tsx';
import { OptOutDialog } from './OptOutDialog.tsx';

/** A role check older than this is due again. */
export const ROLE_CHECK_FRESH_DAYS = 30;
const INVALIDATES = [['contacts'], ['companies'], ['leads']] as const;
const ICON_LINK = buttonClasses({ variant: 'ghost', size: 'sm' });

/** A role check older than the fresh period is due again. */
function isDue(verifiedAt: string | null, now: number = Date.now()): boolean {
  return verifiedAt !== null && now - new Date(verifiedAt).getTime() > ROLE_CHECK_FRESH_DAYS * DAY_MS;
}

function RoleBadge({ contact }: { contact: Contact }) {
  const { t } = useI18n();
  const format = useFormat();
  if (contact.opted_out_at) return <Badge tone="danger">{t('outreach.optOut.mark', { date: format.date(contact.opted_out_at) })}</Badge>;
  if (!contact.verified) return <Badge tone="signal">{t('contacts.roleUnchecked')}</Badge>;
  if (isDue(contact.verified_at)) return <Badge tone="signal">{t('contacts.roleStale')}</Badge>;
  return <Badge tone="success">{contact.verified_at ? t('contacts.roleCheckedOn', { date: format.date(contact.verified_at) }) : t('contacts.roleChecked')}</Badge>;
}

/** People an agent suggested, each confirmed or dismissed with a reason. Also shown on Review and the lead page. */
export function SuggestedPeople({ people }: { people: readonly Contact[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const accept = useAction(confirmContact, { invalidates: INVALIDATES });
  const dismiss = useAction(dismissContact, { invalidates: INVALIDATES });

  async function confirmPerson(person: Contact) {
    const saved = await accept.run(person);
    if (saved === 'duplicate') toast({ tone: 'error', title: t('contacts.confirmDuplicate', { name: person.full_name }) });
    else toast(saved ? { tone: 'success', title: t('contacts.confirmedToast', { name: person.full_name }) } : { tone: 'error', title: t('contacts.saveFailed') });
  }

  async function dismissPerson(person: Contact, reason: DismissReason) {
    const saved = await dismiss.run(person.id, reason);
    toast(saved ? { tone: 'success', title: t('contacts.dismissedToast', { name: person.full_name }) } : { tone: 'error', title: t('contacts.saveFailed') });
  }

  return (
    <div className="mt-3">
      <h4 className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-muted">
        {t('contacts.suggested')}
        <CountBadge tone="quiet" count={people.length} label={t('contacts.suggestedCount', { count: people.length })} />
      </h4>
      <ul aria-label={t('contacts.suggested')} className="divide-y divide-line rounded-card border border-agent-line bg-agent-soft">
        {people.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2.5 text-sm">
            <Avatar name={person.full_name} size={32} />
            <div className="min-w-0 flex-1" title={person.source_quote ?? undefined}>
              <div className="truncate font-semibold text-fg"><bdi>{person.full_name}</bdi></div>
              {person.job_title && <div className="truncate text-xs text-subtle"><bdi>{person.job_title}</bdi></div>}
            </div>
            {person.via_agent && <AgentMark>{t('contacts.byAgent')}</AgentMark>}
            <div className="flex w-full items-center gap-2 ps-[42px]">
              <Button size="sm" variant="secondary" icon={Check} loading={accept.busy} aria-label={t('contacts.confirmNamed', { name: person.full_name })}
                onClick={() => { void confirmPerson(person); }}>
                {t('contacts.confirm')}
              </Button>
              <Menu
                label={t('contacts.dismissNamed', { name: person.full_name })}
                trigger={(props) => (
                  <button type="button" {...props} aria-label={t('contacts.dismissNamed', { name: person.full_name })} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
                    <X aria-hidden="true" size={14} />{t('contacts.dismiss')}
                  </button>
                )}
                items={DISMISS_REASONS.map((reason) => ({
                  key: reason, label: t(`contacts.dismissReason.${reason}` satisfies StringKey), onSelect: () => { void dismissPerson(person, reason); },
                }))}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface PeopleSectionProps {
  companyId: number;
  /** Every person of the company: the confirmed ones are listed, the suggested ones are a group of their own. */
  contacts: readonly Contact[];
}

export function PeopleSection({ companyId, contacts: everyone }: PeopleSectionProps) {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const prompt = usePrompt();
  const contacts = everyone.filter((contact) => contact.status === 'confirmed');
  const suggested = everyone.filter((contact) => contact.status === 'suggested');
  const departmentLabel = (value: string | null) => {
    if (value === null) return null;
    const known = DEPARTMENTS.find((item) => item === value);
    return known ? t(`department.${known}` satisfies StringKey) : value;
  };
  const [panel, setPanel] = useState<{ contact?: Contact } | null>(null);
  const [optingOut, setOptingOut] = useState<Contact | null>(null);
  const check = useAction(checkContactRole, { invalidates: INVALIDATES });
  const remove = useAction(async (id: number) => { await deleteContact(id); return true; }, { invalidates: INVALIDATES });

  async function checkRole(contact: Contact) {
    const source = await prompt({
      title: t('contacts.checkRoleTitle', { name: contact.full_name }),
      body: t('contacts.checkRoleBody'),
      label: t('contacts.field.verifiedSource'),
      confirmLabel: t('contacts.checkRoleConfirm'),
      invalidReason: t('contacts.sourceRequired'),
    });
    if (source === null) return;
    const trimmed = source.trim();
    if (trimmed === '') {
      toast({ tone: 'error', title: t('contacts.sourceRequired') });
      return;
    }
    if (trimmed.length > CONTACT_LIMITS.verified_source) {
      toast({ tone: 'error', title: t('contacts.tooLong', { field: t('contacts.field.verifiedSource'), max: CONTACT_LIMITS.verified_source }) });
      return;
    }
    const saved = await check.run(contact.id, trimmed);
    toast(saved ? { tone: 'success', title: t('contacts.roleCheckedToday', { name: contact.full_name }) } : { tone: 'error', title: t('contacts.saveFailed') });
  }

  async function removeContact(contact: Contact) {
    const sure = await confirm({
      title: t('contacts.deleteTitle', { name: contact.full_name }), body: t('contacts.deleteBody'), confirmLabel: t('contacts.delete'), tone: 'danger',
    });
    if (!sure) return;
    const done = await remove.run(contact.id);
    toast(done ? { tone: 'success', title: t('contacts.deleted') } : { tone: 'error', title: t('contacts.saveFailed') });
  }

  return (
    <Section
      title={t('contacts.title')}
      badge={<CountBadge tone="quiet" count={contacts.length} label={t('contacts.count', { count: contacts.length })} />}
      actions={<IconButton icon={Plus} size="sm" label={t('contacts.add')} onClick={() => setPanel({})} />}
    >
      {contacts.length === 0 ? (
        <p className="text-sm text-subtle">{t('contacts.empty')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {contacts.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2.5 text-sm">
              <Avatar name={contact.full_name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-fg"><bdi>{contact.full_name}</bdi></div>
                <div className="truncate text-xs text-subtle"><bdi>{contact.job_title ?? departmentLabel(contact.department)}</bdi></div>
              </div>
              {contact.email && <a href={`mailto:${contact.email}`} aria-label={t('contacts.mailTo', { name: contact.full_name })} title={contact.email} className={ICON_LINK}><Mail aria-hidden="true" size={14} /></a>}
              {contact.phone && <a href={`tel:${contact.phone}`} aria-label={t('contacts.call', { name: contact.full_name })} title={contact.phone} className={ICON_LINK}><Phone aria-hidden="true" size={14} /></a>}
              {contact.linkedin_url && <a href={contact.linkedin_url} target="_blank" rel="noreferrer" aria-label={t('contacts.linkedinOf', { name: contact.full_name })} className={ICON_LINK}><UserRound aria-hidden="true" size={14} /></a>}
              <Menu
                label={t('contacts.actionsFor', { name: contact.full_name })}
                align="end"
                trigger={(props) => (
                  <button type="button" {...props} aria-label={t('contacts.actionsFor', { name: contact.full_name })} className={ICON_LINK}>
                    <Ellipsis aria-hidden="true" size={14} />
                  </button>
                )}
                items={[
                  { key: 'edit', label: t('contacts.edit'), icon: Pencil, onSelect: () => setPanel({ contact }) },
                  { key: 'check', label: t('contacts.checkRole'), icon: ShieldCheck, onSelect: () => { void checkRole(contact); } },
                  ...(contact.opted_out_at ? [] : [{ key: 'optOut', label: t('outreach.optOut.action'), icon: UserX, onSelect: () => setOptingOut(contact) }]),
                  { key: 'delete', label: t('contacts.delete'), icon: Trash2, danger: true, onSelect: () => { void removeContact(contact); } },
                ]}
              />
              <div className="flex w-full flex-wrap items-center gap-2 ps-[42px]">
                <RoleBadge contact={contact} />
                {contact.verified_source && <span className="min-w-0 truncate text-xs text-subtle" title={contact.verified_source}><bdi>{contact.verified_source}</bdi></span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {suggested.length > 0 && <SuggestedPeople people={suggested} />}
      <OptOutDialog contact={optingOut} onClose={() => setOptingOut(null)} />
      <SidePanel open={panel !== null} onClose={() => setPanel(null)} title={panel?.contact ? t('contacts.editTitle', { name: panel.contact.full_name }) : t('contacts.addTitle')}>
        {panel && <ContactForm key={panel.contact?.id ?? 'new'} companyId={companyId} contact={panel.contact} onDone={() => setPanel(null)} />}
      </SidePanel>
    </Section>
  );
}
