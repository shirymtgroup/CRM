// One earlier (or the current) version of a template, read-only, in a side panel. Versions are never edited.

import type { Offering } from '@/features/leads/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Badge, Button, SidePanel } from '@/shared/ui/index.ts';
import type { TemplateVersion } from '../api.ts';
import { SECTION_KEYS } from '../criteria.ts';
import { CriteriaBlock } from './CriteriaSections.tsx';

interface VersionPanelProps {
  version: TemplateVersion | null;
  current: boolean;
  offerings: readonly Offering[];
  onClose: () => void;
  /** Back to the current version. */
  onCurrent: () => void;
}

export function VersionPanel({ version, current, offerings, onClose, onCurrent }: VersionPanelProps) {
  const { t } = useI18n();
  const format = useFormat();
  return (
    <SidePanel open={version !== null} onClose={onClose} title={version ? t('templates.versionTitle', { version: version.version }) : ''}
      actions={version && !current ? <Button size="sm" variant="secondary" onClick={onCurrent}>{t('templates.showCurrent')}</Button> : undefined}>
      {version && (
        <div className="flex flex-col gap-4">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {current && <Badge tone="info" dot>{t('templates.current')}</Badge>}
            <span dir="auto" className="font-medium text-fg">{version.change_note}</span>
            <span>· {version.creator ?? t('templates.system')} · {format.date(version.created_at)}</span>
          </p>
          {SECTION_KEYS.map((section) => <CriteriaBlock key={section} section={section} criteria={version.criteria} offerings={offerings} />)}
        </div>
      )}
    </SidePanel>
  );
}
