// The side panel of the companies board: one company in full, beside the board on a wide screen and over it on a
// narrower one. Status, owner, mandate and approach-again; the next step (text, date, mark done); the confirmed
// contacts with real links; what the company does; notes and history. Every field saves when it is left or changed,
// with the same edits as the board. Escape closes it; the arrows step through the companies the board shows.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp, Mail, Phone, X } from 'lucide-react';
import { COMPANY_KINDS, webAddress } from '@ymt/domain';
import { shortDay, useI18n } from '@/shared/i18n/index.ts';
import { localDay } from '@/shared/lib/days.ts';
import {
  Avatar, Badge, Button, ExternalLink, IconButton, ResizeHandle, Select, TextInput, Textarea, paneWidthStyle, usePaneWidth, useToast,
} from '@/shared/ui/index.ts';
import { FundBadge } from '@/features/leads/components/CompanyKind.tsx';
import { COMPANY_LIMITS } from '../types.ts';
import type { CompanyListRow, MandateOption } from '../types.ts';
import { DateField, MandateCell, NEXT_STEP_MAX, OwnerCell, ReapproachCell, StatusCell, type EditRow } from './cells.tsx';
import { hasSavedNextStep } from './edits.ts';
import { isNextStepOverdue, type BoardPeople } from './model.ts';

const LOST = ['not_interested', 'no_answer', 'not_relevant', 'closed_other'];
/** The database's limits (companies_text_limits, companies.original_disqualification, tasks_text_limits). Description has none. */
const NOTES_MAX = COMPANY_LIMITS.notes;
const DISQUALIFICATION_MAX = 500;

function LinkedIn({ address }: { address: string | null }) {
  const href = webAddress(address);
  return href === null ? null : <ExternalLink href={href}>LinkedIn</ExternalLink>;
}

interface CompanyDrawerProps {
  row: CompanyListRow;
  people: BoardPeople;
  mandates: readonly MandateOption[];
  onEdit: EditRow;
  onClose: () => void;
  /** Steps to the previous (-1) or next (1) company shown on the board; null where there is none. */
  onStep: (step: -1 | 1) => void;
  canStep: { previous: boolean; next: boolean };
  today: string;
}

export function CompanyDrawer({ row, people, mandates, onEdit, onClose, onStep, canStep, today }: CompanyDrawerProps) {
  const { t, language } = useI18n();
  const toast = useToast();
  const panel = useRef<HTMLElement>(null);
  const pane = usePaneWidth({ key: 'company-drawer', min: 360, max: 900 });
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });

  useEffect(() => {
    panel.current?.focus();
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A dialog or a picker above the panel takes Escape first.
      if (document.querySelector('dialog[open]')) return;
      latestClose.current();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const website = webAddress(row.website);
  const save = (changes: Parameters<EditRow>[1]) => { void onEdit(row.id, changes); };
  const lostNote = LOST.includes(row.board_status) ? row.current_lead?.close_note ?? null : null;

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={row.name}
      style={paneWidthStyle('--drawer-w', pane.width)}
      className="flex flex-col bg-raised outline-none wide:sticky wide:top-0 wide:h-full wide:w-[min(var(--drawer-w,430px),60%)] wide:shrink-0 wide:border-s wide:border-line max-wide:fixed max-wide:inset-y-0 max-wide:end-0 max-wide:z-40 max-wide:w-[min(var(--drawer-w,430px),100vw)] max-wide:border-s max-wide:border-line-strong max-wide:shadow-e3"
    >
      <header className="flex shrink-0 items-start gap-2.5 border-b border-line px-4 py-3">
        <Avatar name={row.name} shape="company" size={32} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-fg">
            <span dir="auto" className="truncate">{row.name}</span>
            <FundBadge kind={row.kind} />
            {row.is_client && <Badge tone="success">{t('companies.client')}</Badge>}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 text-xs">
            {website ? <ExternalLink href={website}>{row.website}</ExternalLink> : <span className="text-subtle">{row.website ?? t('companies.drawer.noWebsite')}</span>}
            <Link to={`/companies/${row.id}`} className="text-link underline decoration-primary-line underline-offset-2 hover:decoration-current">
              {t('companies.drawer.openPage')}
            </Link>
          </div>
        </div>
        <IconButton icon={ChevronUp} label={t('companies.drawer.previous')} disabled={!canStep.previous} onClick={() => onStep(-1)} />
        <IconButton icon={ChevronDown} label={t('companies.drawer.next')} disabled={!canStep.next} onClick={() => onStep(1)} />
        <IconButton icon={X} label={t('common.close')} onClick={onClose} />
      </header>

      <div className="relative min-h-0 flex-1 overflow-auto px-4 pb-24 pt-1">
        <DrawerSection title={t('companies.drawer.section.status')}>
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
            <Slot label={t('companies.board.column.status')}><StatusCell row={row} onEdit={onEdit} /></Slot>
            <Slot label={t('companies.board.column.owner')}><OwnerCell row={row} people={people} onEdit={onEdit} /></Slot>
            <Slot label={t('companies.board.column.mandate')}><MandateCell row={row} mandates={mandates} onEdit={onEdit} /></Slot>
            <Slot label={t('companies.board.column.reapproach')}>
              <ReapproachCell row={row} onEdit={onEdit} />
            </Slot>
            <div className="col-span-2 flex flex-col gap-1">
              <span className="text-xs font-medium text-muted">{t('companies.drawer.touches')}</span>
              <span className="text-sm text-fg">
                {row.last_touch_at === null ? row.touches : t('companies.drawer.touchesValue', { count: row.touches, date: shortDay(localDay(row.last_touch_at), language) })}
              </span>
            </div>
          </div>
        </DrawerSection>

        <DrawerSection title={t('companies.drawer.section.nextStep')}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2.5">
            <BlurField
              className="col-span-2"
              label={t('companies.drawer.what')}
              value={row.next_step?.description ?? null}
              max={NEXT_STEP_MAX}
              // Empty text never deletes the task; "Mark done" closes it.
              onSave={(text) => { if (text !== null) save({ kind: 'nextStep', text }); }}
            />
            <div className="flex min-w-0 flex-col gap-1">
              <span aria-hidden="true" className="text-xs font-medium text-muted">{t('companies.drawer.date')}</span>
              <DateField
                value={row.next_step?.due_date ?? null}
                label={t('companies.drawer.date')}
                overdue={isNextStepOverdue(row, today)}
                disabled={!hasSavedNextStep(row)}
                hint={row.next_step === null ? t('companies.board.nextDateNeedsStep') : undefined}
                className="rounded-control border border-line-strong"
                onSave={(date) => save({ kind: 'nextDate', date })}
              />
            </div>
            <Button
              variant="secondary"
              icon={Check}
              disabled={!hasSavedNextStep(row)}
              onClick={() => {
                void onEdit(row.id, { kind: 'nextDone' }).then((outcome) => {
                  if (outcome.failed === 0) toast({ tone: 'success', title: t('companies.drawer.markedDone') });
                });
              }}
            >
              {t('companies.drawer.markDone')}
            </Button>
          </div>
        </DrawerSection>

        <DrawerSection title={t('companies.drawer.section.contacts')}>
          {row.contacts.length === 0
            ? <p className="text-sm text-subtle">{t('companies.drawer.noContacts')}</p>
            : (
              <ul className="flex flex-col gap-2.5">
                {row.contacts.map((contact) => (
                  <li key={contact.id} className="flex items-start gap-2">
                    <Avatar name={contact.full_name} />
                    <div className="min-w-0 flex-1">
                      <p dir="auto" className="truncate text-sm font-medium text-fg">{contact.full_name}</p>
                      {contact.job_title && <p dir="auto" className="truncate text-xs text-subtle">{contact.job_title}</p>}
                      <div className="flex flex-wrap gap-x-3 text-xs">
                        {contact.email && (
                          <a href={`mailto:${contact.email}`} aria-label={t('companies.drawer.email', { name: contact.full_name })} className="inline-flex items-center gap-1 text-link underline decoration-primary-line underline-offset-2">
                            <Mail aria-hidden="true" size={12} /><bdi dir="ltr">{contact.email}</bdi>
                          </a>
                        )}
                        {contact.phone && (
                          <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} aria-label={t('companies.drawer.phone', { name: contact.full_name })} className="inline-flex items-center gap-1 text-link underline decoration-primary-line underline-offset-2">
                            <Phone aria-hidden="true" size={12} /><bdi dir="ltr">{contact.phone}</bdi>
                          </a>
                        )}
                        <LinkedIn address={contact.linkedin_url} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          <Link to={`/companies/${row.id}`} className="mt-2 inline-block text-xs text-link underline decoration-primary-line underline-offset-2">
            {t('companies.drawer.manageContacts')}
          </Link>
        </DrawerSection>

        <DrawerSection title={t('companies.drawer.section.about')}>
          <div className="flex flex-col gap-2.5">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted">
              {t('companies.kind.label')}
              <Select value={row.kind} onChange={(event) => save({ kind: 'fields', changes: { kind: event.target.value } })}>
                {COMPANY_KINDS.map((kind) => <option key={kind} value={kind}>{t(`companies.kind.${kind}`)}</option>)}
              </Select>
            </label>
            <BlurField
              label={t('companies.board.column.segment')}
              value={row.industry === '' ? null : row.industry}
              // The sector is required on a company: an emptied field keeps the old one.
              onSave={(text) => { if (text !== null) save({ kind: 'fields', changes: { industry: text } }); }}
            />
            <BlurField label={t('companies.drawer.description')} value={row.description} multiline onSave={(description) => save({ kind: 'fields', changes: { description } })} />
          </div>
        </DrawerSection>

        <DrawerSection title={t('companies.drawer.section.notes')}>
          <div className="flex flex-col gap-2.5">
            <BlurField label={t('companies.drawer.notes')} value={row.notes} multiline max={NOTES_MAX} onSave={(notes) => save({ kind: 'fields', changes: { notes } })} />
            <BlurField
              label={t('companies.drawer.originalDisqualification')}
              value={row.original_disqualification}
              multiline
              max={DISQUALIFICATION_MAX}
              onSave={(text) => save({ kind: 'fields', changes: { original_disqualification: text } })}
            />
            {lostNote !== null && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted">{t('companies.drawer.closeNote')}</span>
                <p dir="auto" className="whitespace-pre-wrap text-sm text-fg">{lostNote}</p>
              </div>
            )}
          </div>
        </DrawerSection>
      </div>
      <ResizeHandle pane={pane} paneRef={panel} edge="start" className="max-md:hidden" />
    </aside>
  );
}

function DrawerSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-b border-line py-3 last:border-b-0">
      <h3 id={id} className="mb-2 text-xs font-semibold text-subtle label-caps">{title}</h3>
      {children}
    </section>
  );
}

/** A labelled box around a board cell (status, owner, mandate, approach again). */
function Slot({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span aria-hidden="true" className="text-xs font-medium text-muted">{label}</span>
      <div className="overflow-hidden rounded-control border border-line-strong bg-surface">{children}</div>
    </div>
  );
}

interface BlurFieldProps {
  label: string;
  value: string | null;
  /** Empty text is saved as null. Called only when the text changed. */
  onSave: (next: string | null) => void;
  multiline?: boolean;
  /** The most characters the database takes: longer text is not saved, and the field says why. */
  max?: number;
  className?: string;
}

/** A field that saves when it is left (Enter too, on one line); Escape puts back the saved text. */
function BlurField({ label, value, onSave, multiline = false, max, className = '' }: BlurFieldProps) {
  const { t } = useI18n();
  const id = useId();
  const [draft, setDraft] = useState(value ?? '');
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(value);
  // A save elsewhere (the board, a refetch) replaces what the field shows.
  if (shown !== value) {
    setShown(value);
    setDraft(value ?? '');
    setError(null);
  }
  function commit() {
    const next = draft.trim() === '' ? null : draft.trim();
    if (max !== undefined && (next?.length ?? 0) > max) {
      setError(t('companies.tooLong', { field: label, max }));
      return;
    }
    setError(null);
    if (next !== (value ?? null)) onSave(next);
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(value ?? '');
      setError(null);
    } else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commit();
    }
  }
  const common = {
    id, value: draft, onKeyDown, onBlur: commit, invalid: error !== null, 'aria-describedby': error === null ? undefined : `${id}-error`,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
  };
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      {multiline ? <Textarea {...common} rows={3} /> : <TextInput {...common} dir="auto" />}
      {error !== null && <p id={`${id}-error`} className="text-xs font-medium text-danger-fg">{error}</p>}
    </div>
  );
}
