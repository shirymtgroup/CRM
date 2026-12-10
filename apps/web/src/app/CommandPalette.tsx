// Ctrl/⌘+K command palette: jump to a screen or run a quick action. Searching companies, people and leads is added
// with the screens that hold them. ARIA combobox + listbox with aria-activedescendant.

import { Fragment, useId, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Languages, Search, SunMoon, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Dialog, Kbd, useTheme } from '@/shared/ui/index.ts';
import { NAV_ITEMS } from './navigation.ts';

interface Command {
  id: string;
  icon: LucideIcon;
  label: string;
  /** The heading the command is listed under. */
  group: string;
  /** Its own shortcut, when it has one. */
  keys?: string;
  run: () => void;
}

function useCommands(): Command[] {
  const { t, language, setLanguage } = useI18n();
  const { resolved, choose } = useTheme();
  const navigate = useNavigate();
  return [
    ...NAV_ITEMS.map((item) => ({
      id: `nav-${item.to}`, icon: item.icon, label: t(item.key), group: t('palette.screen'), keys: item.hotkey.toUpperCase(), run: () => { void navigate(item.to); },
    })),
    {
      id: 'theme', icon: SunMoon, label: resolved === 'dark' ? t('theme.switchLight') : t('theme.switchDark'), group: t('palette.action'),
      run: () => choose(resolved === 'dark' ? 'light' : 'dark'),
    },
    // Named in the language it switches to, so a person who cannot read the current one finds it.
    {
      id: 'language', icon: Languages, label: language === 'he' ? 'Switch to English' : 'מעבר לעברית', group: t('palette.action'),
      run: () => setLanguage(language === 'he' ? 'en' : 'he'),
    },
  ];
}

/** Mounted only while the dialog is open, so each opening starts with an empty search. */
function PaletteBody({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const listId = useId();
  const commands = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const needle = query.trim().toLowerCase();
  const items = needle ? commands.filter((command) => command.label.toLowerCase().includes(needle)) : commands;
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));
  const activeItem = items[activeIndex];

  function execute(command: Command) {
    onClose();
    command.run();
  }

  function onKeyDown(event: KeyboardEvent) {
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length > 0) {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + delta + items.length) % items.length);
    }
    if (event.key === 'Enter' && activeItem) {
      event.preventDefault();
      execute(activeItem);
    }
  }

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
      <ul id={listId} role="listbox" aria-label={t('palette.results')} className="max-h-[min(52dvh,420px)] relative overflow-y-auto py-1.5">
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
                aria-label={item.label}
                onMouseMove={() => setActive(index)}
                onClick={() => execute(item)}
                className={`flex h-9 cursor-pointer items-center gap-2.5 px-4 text-sm text-fg ${selected ? 'bg-selected' : ''}`}
              >
                <Icon aria-hidden="true" size={16} className={`shrink-0 ${selected ? 'text-primary' : 'text-subtle'}`} />
                <span dir="auto" className="align-parent min-w-0 flex-1 truncate font-medium">{item.label}</span>
                {item.keys && !selected && <Kbd keys={item.keys} className="max-md:hidden" />}
                {selected && <CornerDownLeft aria-hidden="true" size={14} className="shrink-0 text-subtle rtl:-scale-x-100" />}
              </li>
            </Fragment>
          );
        })}
        {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">{t('palette.none')}</li>}
      </ul>
    </>
  );
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={t('palette.title')} width="max-w-[600px]" placement="top" chrome="none">
      <PaletteBody onClose={onClose} />
    </Dialog>
  );
}
