// Ctrl/⌘+K command palette: jump to a screen or run a quick action. Searching companies, contacts and deals is added
// with the screens that hold them. ARIA combobox + listbox with aria-activedescendant.

import { useId, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Languages, Search, SunMoon, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Dialog, useTheme } from '@/shared/ui/index.ts';
import { NAV_ITEMS } from './navigation.ts';

interface Command {
  id: string;
  icon: LucideIcon;
  label: string;
  hint: string;
  run: () => void;
}

function useCommands(): Command[] {
  const { t, language, setLanguage } = useI18n();
  const { resolved, choose } = useTheme();
  const navigate = useNavigate();
  return [
    ...NAV_ITEMS.map((item) => ({ id: `nav-${item.to}`, icon: item.icon, label: t(item.key), hint: t('palette.screen'), run: () => { void navigate(item.to); } })),
    {
      id: 'theme', icon: SunMoon, label: resolved === 'dark' ? t('theme.switchLight') : t('theme.switchDark'), hint: t('palette.action'),
      run: () => choose(resolved === 'dark' ? 'light' : 'dark'),
    },
    // Named in the language it switches to, so a person who cannot read the current one finds it.
    {
      id: 'language', icon: Languages, label: language === 'he' ? 'Switch to English' : 'מעבר לעברית', hint: t('palette.action'),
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
      <div className="relative">
        <Search aria-hidden="true" size={18} className="absolute start-3 top-1/2 -translate-y-1/2 text-subtle" />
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
          className="min-h-12 w-full rounded-[10px] border border-line-strong bg-surface ps-10 pe-3 text-base"
        />
      </div>
      <ul id={listId} role="listbox" aria-label={t('palette.results')} className="mt-3 max-h-[50dvh] overflow-y-auto">
        {items.map((item, index) => {
          const Icon = item.icon;
          const selected = index === activeIndex;
          return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keyboard drives the list from the combobox input (aria-activedescendant)
            <li
              key={item.id}
              id={`${listId}-${item.id}`}
              role="option"
              aria-selected={selected}
              onMouseMove={() => setActive(index)}
              onClick={() => execute(item)}
              className={`flex cursor-pointer items-center gap-3 rounded-[6px] px-3 py-2.5 text-sm ${selected ? 'bg-info-soft' : ''}`}
            >
              <Icon aria-hidden="true" size={18} className="shrink-0 text-subtle" />
              <span dir="auto" className="flex-1 truncate align-parent font-medium">{item.label}</span>
              <span className="truncate text-[13px] text-subtle">{item.hint}</span>
              {selected && <CornerDownLeft aria-hidden="true" size={14} className="text-subtle rtl:-scale-x-100" />}
            </li>
          );
        })}
        {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{t('palette.none')}</li>}
      </ul>
    </>
  );
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={t('palette.title')} width="max-w-xl">
      <PaletteBody onClose={onClose} />
    </Dialog>
  );
}
