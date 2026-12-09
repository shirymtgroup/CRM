import { useI18n } from '@/shared/i18n/index.ts';
import { Dialog } from '@/shared/ui/index.ts';
import { NAV_ITEMS } from './navigation.ts';

function Keys({ combo }: { combo: string }) {
  return (
    <span dir="ltr" className="flex gap-1">
      {combo.split(' ').map((key) => <kbd key={key} className="min-w-6 rounded border border-line-strong bg-sunken px-1.5 text-center font-mono text-xs">{key}</kbd>)}
    </span>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const rows: [combo: string, label: string][] = [
    ['Ctrl K', t('shortcuts.palette')],
    ['/', t('shortcuts.palette')],
    ['?', t('shortcuts.help')],
    ...NAV_ITEMS.flatMap((item): [string, string][] => (item.hotkey ? [[item.hotkey, t(item.key)]] : [])),
  ];
  return (
    <Dialog open={open} onClose={onClose} title={t('shortcuts.title')} description={t('shortcuts.note')}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 text-sm">
        {rows.map(([combo, label]) => (
          <div key={combo} className="contents">
            <dt><Keys combo={combo} /></dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
