// Whether a company is a company or an investment fund: the mark beside its name, and the choice above a report.
// The companies board, the lead flow and the reports all take them from here.

import { COMPANY_KINDS, type CompanyKind } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { Badge, SegmentedControl } from '@/shared/ui/index.ts';

/** "Fund" beside the name of a fund; nothing beside a company, which most are. */
export function FundBadge({ kind }: { kind: string }) {
  const { t } = useI18n();
  return kind === 'fund' ? <Badge tone="info">{t('companies.kind.fund')}</Badge> : null;
}

const PLURAL = { company: 'companies.kind.companies', fund: 'companies.kind.funds' } as const;

/** All, companies or funds; null is all. */
export function CompanyKindControl({ value, onChange }: { value: CompanyKind | null; onChange: (kind: CompanyKind | null) => void }) {
  const { t } = useI18n();
  return (
    <SegmentedControl<CompanyKind | 'all'> label={t('companies.kind.label')} value={value ?? 'all'} onChange={(next) => onChange(next === 'all' ? null : next)}
      options={[{ key: 'all', label: t('companies.kind.all') }, ...COMPANY_KINDS.map((kind) => ({ key: kind, label: t(PLURAL[kind]) }))]} />
  );
}
