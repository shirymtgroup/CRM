// The "?" dialog: every shortcut in three columns – go to a screen, in a list, on a record.

import { useI18n } from '@/shared/i18n/index.ts';
import { Dialog, Kbd } from '@/shared/ui/index.ts';
import { NAV_ITEMS } from './navigation.ts';

type Row = readonly [keys: string, label: string];

function Column({ title, rows }: { title: string; rows: readonly Row[] }) {
  return (
    <section>
      <h3 className="label-caps mb-2 text-2xs font-semibold text-subtle">{title}</h3>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([keys, label]) => (
          <div key={keys} className="contents">
            <dt><Kbd keys={keys} /></dt>
            <dd className="m-0 text-fg">{label}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const goTo: Row[] = [
    ['Ctrl K', t('shortcuts.palette')],
    ['/', t('shortcuts.palette')],
    ['?', t('shortcuts.help')],
    ['[', t('shortcuts.sidebar')],
    ...NAV_ITEMS.map((item): Row => [item.hotkey.toUpperCase(), t(item.key)]),
  ];
  const inList: Row[] = [
    ['J', t('shortcuts.move')],
    ['K', t('shortcuts.move')],
    ['Enter', t('shortcuts.open')],
    ['Space', t('shortcuts.quickView')],
    ['N', t('shortcuts.new')],
    ['Esc', t('shortcuts.close')],
  ];
  const onRecord: Row[] = [
    ['C', t('shortcuts.composer')],
    ['E', t('shortcuts.edit')],
    ['1 – 4', t('shortcuts.tabs')],
    ['Ctrl Enter', t('shortcuts.save')],
  ];
  return (
    <Dialog open={open} onClose={onClose} title={t('shortcuts.title')} description={t('shortcuts.note')} width="max-w-[720px]">
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 pb-2 sm:grid-cols-3">
        <Column title={t('shortcuts.goTo')} rows={goTo} />
        <Column title={t('shortcuts.inList')} rows={inList} />
        <Column title={t('shortcuts.onRecord')} rows={onRecord} />
      </div>
    </Dialog>
  );
}
