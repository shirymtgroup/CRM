// Ctrl/⌘+K: find a company, a person or an open lead, go to a screen, or start something new. Before anything is
// typed it lists the records the person opened lately. ARIA combobox + listbox with aria-activedescendant.

import { Fragment, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2, CalendarPlus, CornerDownLeft, Languages, ListPlus, LoaderCircle, Plus, Search, SunMoon, Target, User, type LucideIcon,
} from 'lucide-react';
import { SEARCH_MIN_LENGTH, readRecent, recordSearchQuery, type FoundRecord, type RecordKind } from '@/features/search/index.ts';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useDebounced } from '@/shared/lib/useDebounced.ts';
import { Dialog, Kbd, useTheme } from '@/shared/ui/index.ts';
import { NAV_ITEMS } from './navigation.ts';

interface Command {
  id: string;
  icon: LucideIcon;
  label: string;
  /** One quiet line after the label: the company of a lead, a person's job. */
  detail?: string | null;
  /** The heading the command is listed under. */
  group: string;
  /** Its own shortcut, when it has one. */
  keys?: string;
  run: () => void;
}

const RECORD_ICONS: Record<RecordKind, LucideIcon> = { company: Building2, person: User, lead: Target };
const RECORD_GROUPS: Record<RecordKind, StringKey> = { company: 'palette.companies', person: 'palette.people', lead: 'palette.leads' };

/** What the palette always offers: the screens, something new, the theme and the language. */
function useCommands(): Command[] {
  const { t, language, setLanguage } = useI18n();
  const { resolved, choose } = useTheme();
  const navigate = useNavigate();
  const action = t('palette.action');
  const start = (id: string, icon: LucideIcon, label: StringKey, to: string): Command => (
    { id: `new-${id}`, icon, label: t(label), group: action, run: () => { void navigate(to); } });
  return [
    ...NAV_ITEMS.map((item) => ({
      id: `nav-${item.to}`, icon: item.icon, label: t(item.key), group: t('palette.screen'), keys: item.hotkey.toUpperCase(), run: () => { void navigate(item.to); },
    })),
    start('company', Plus, 'palette.new.company', '/companies?new=1'),
    start('task', ListPlus, 'palette.new.task', '/tasks?new=1'),
    start('meeting', CalendarPlus, 'palette.new.meeting', '/meetings?new=1'),
    {
      id: 'theme', icon: SunMoon, label: resolved === 'dark' ? t('theme.switchLight') : t('theme.switchDark'), group: action,
      run: () => choose(resolved === 'dark' ? 'light' : 'dark'),
    },
    // Named in the language it switches to, so a person who cannot read the current one finds it.
    {
      id: 'language', icon: Languages, label: language === 'he' ? 'Switch to English' : 'מעבר לעברית', group: action,
      run: () => setLanguage(language === 'he' ? 'en' : 'he'),
    },
  ];
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  /** The signed-in person's profile id: their recently opened records are listed. Null in Storybook. */
  personId: string | null;
}

/** Mounted only while the dialog is open, so each opening starts with an empty search. */
function PaletteBody({ onClose, personId }: Omit<CommandPaletteProps, 'open'>) {
  const { t } = useI18n();
  const listId = useId();
  const navigate = useNavigate();
  const commands = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const recent = useMemo(() => (personId === null ? [] : readRecent(personId)), [personId]);

  const text = query.trim();
  const needle = text.toLowerCase();
  const settled = useDebounced(text);
  const found = useQuery(recordSearchQuery(settled));
  const searchable = text.length >= SEARCH_MIN_LENGTH;
  // Results of an earlier text are not shown under a newer one.
  const records = searchable && settled === text ? (found.data ?? []) : [];
  const searching = searchable && (settled !== text || found.isFetching) && records.length === 0;

  /** The database was asked for exactly this text and has nothing. */
  const nothing = searchable && settled === text && found.data?.length === 0;

  const recordCommand = (record: FoundRecord, group: string): Command => ({
    id: `${record.kind}-${record.id}`, icon: RECORD_ICONS[record.kind], label: record.title, detail: record.detail, group,
    run: () => { void navigate(record.to); },
  });
  // Commands come first: they are there at once, so the highlighted row does not move when the records arrive.
  const items = needle === ''
    ? [...recent.map((record) => recordCommand(record, t('palette.recent'))), ...commands]
    : [
      ...commands.filter((command) => command.label.toLowerCase().includes(needle)),
      ...records.map((record) => recordCommand(record, t(RECORD_GROUPS[record.kind]))),
      ...(nothing ? [{
        id: 'add-company', icon: Plus, label: t('palette.addCompany', { name: text }), group: t('palette.action'),
        run: () => { void navigate(`/companies?${new URLSearchParams({ new: '1', name: text }).toString()}`); },
      }] : []),
    ];
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));
  const activeItem = items[activeIndex];

  function execute(command: Command) {
    onClose();
    command.run();
  }

  function onKeyDown(event: KeyboardEvent) {
    // Enter that only confirms a word of an input method (Hebrew and Asian keyboards) is not a choice.
    if (event.nativeEvent.isComposing) return;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length > 0) {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = (activeIndex + delta + items.length) % items.length;
      setActive(next);
      document.getElementById(`${listId}-${items[next]?.id ?? ''}`)?.scrollIntoView({ block: 'nearest' });
    }
    if (event.key === 'Enter' && activeItem) {
      event.preventDefault();
      execute(activeItem);
    }
  }

  let status: ReactNode = null;
  if (searchable && found.error && settled === text) status = <span className="text-danger-fg">{t('palette.failed', { reason: found.error.message })}</span>;
  else if (searching) status = <span className="inline-flex items-center gap-2"><LoaderCircle aria-hidden="true" size={14} className="animate-spin" />{t('palette.searching')}</span>;
  else if (nothing) {
    status = <><span className="block font-medium text-fg">{t('palette.noneFor', { text })}</span><span className="mt-1 block">{t('palette.noneHint')}</span></>;
  } else if (items.length === 0) status = t('palette.none');

  return (
    <>
      <div className="flex items-center gap-2.5 border-b border-line px-4 text-subtle">
        <Search aria-hidden="true" size={18} className="shrink-0" />
        <input
          data-autofocus="true"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeItem ? `${listId}-${activeItem.id}` : undefined}
          aria-label={t('palette.placeholder')}
          placeholder={t('palette.placeholder')}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-[52px] min-w-0 flex-1 bg-transparent text-lg text-fg outline-none placeholder:text-subtle"
        />
        <Kbd keys="Esc" />
      </div>
      <ul id={listId} role="listbox" aria-label={t('palette.results')} className="max-h-[min(60dvh,480px)] relative overflow-y-auto py-1.5">
        {items.map((item, index) => {
          const Icon = item.icon;
          const selected = index === activeIndex;
          const startsGroup = item.group !== items[index - 1]?.group;
          return (
            <Fragment key={item.id}>
              {startsGroup && <li role="presentation" className="label-caps px-4 pb-1 pt-2 text-2xs font-semibold text-subtle">{item.group}</li>}
              {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keyboard drives the list from the combobox input (aria-activedescendant) */}
              <li
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={selected}
                onMouseMove={() => setActive(index)}
                onClick={() => execute(item)}
                className={`flex min-h-9 cursor-pointer items-center gap-2.5 px-4 py-1 text-sm text-fg max-md:min-h-11 ${selected ? 'bg-selected' : ''}`}
              >
                <Icon aria-hidden="true" size={16} className={`shrink-0 ${selected ? 'text-primary' : 'text-subtle'}`} />
                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span dir="auto" className="min-w-0 truncate font-medium">{item.label}</span>
                  {item.detail && <span dir="auto" className={`min-w-0 shrink-[2] truncate text-xs ${selected ? 'text-muted' : 'text-subtle'}`}>{item.detail}</span>}
                </span>
                {item.keys && !selected && <Kbd keys={item.keys} className="max-md:hidden" />}
                {selected && <CornerDownLeft aria-hidden="true" size={14} className="shrink-0 text-subtle rtl:-scale-x-100" />}
              </li>
            </Fragment>
          );
        })}
      </ul>
      <div role="status" className={status === null ? 'sr-only' : 'px-4 pb-6 pt-3 text-center text-sm text-muted'}>{status}</div>
    </>
  );
}

export function CommandPalette({ open, onClose, personId }: CommandPaletteProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={t('palette.title')} width="max-w-[640px]" placement="top" chrome="none">
      <PaletteBody onClose={onClose} personId={personId} />
    </Dialog>
  );
}
