// The company's details in the rail, edited in place: click, change, Enter. Its name, sector and country are in the
// page's title (CompanyPage); what nobody filled in yet is behind one button.

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { COMPANY_KINDS, EXPORT_PROOFS, webAddress } from '@ymt/domain';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { Badge, Button, InlineEdit, PropertyList, Section, SourceLink, sourceHost, type PropertyItem } from '@/shared/ui/index.ts';
import { useCompanyEdit } from '../hooks/useCompanyEdit.ts';
import { exportProofLabel, originLabel, parseRange, rangeText, sizeBandLabel, sizeBandOf } from '../labels.ts';
import { COMPANY_LIMITS, type CompanyDetail } from '../types.ts';


export function CompanyDetails({ company }: { company: CompanyDetail }) {
  const { t } = useI18n();
  const format = useFormat();
  const { save, onError } = useCompanyEdit(company.id);
  const [showEmpty, setShowEmpty] = useState(false);

  function range(field: 'employees' | 'revenue_usd') {
    return async (next: string | null) => {
      const value = parseRange(next);
      if (value === undefined) throw new Error(t('companies.rangeInvalid'));
      await save({ [`${field}_min`]: value.min, [`${field}_max`]: value.max });
    };
  }

  const band = sizeBandOf(company.employees_min, company.employees_max);
  const plain = (value: number) => String(value);
  const employees = rangeText(company.employees_min, company.employees_max, plain);
  const revenue = rangeText(company.revenue_usd_min, company.revenue_usd_max, plain);
  const website = webAddress(company.website);
  const common = { placeholder: t('companies.add'), onError };
  const edit = (label: string) => t('companies.editField', { field: label });
  const labels = {
    website: t('companies.field.website'),
    employees: t('companies.field.employees'), revenue: t('companies.field.revenue'), registry: t('companies.field.registry'),
    exportProof: t('companies.field.exportProof'), email: t('companies.field.generalEmail'), phone: t('companies.field.generalPhone'),
    notes: t('companies.field.notes'), kind: t('companies.field.kind'), companyKind: t('companies.kind.label'), otherNames: t('companies.field.otherNames'),
  };

  const items: (PropertyItem & { empty?: boolean })[] = [
    // The link to the site sits beside the edit button, not inside it: a link inside a button cannot be reached.
    { key: 'website', label: labels.website, empty: !company.website, value: (
      <div className="flex min-w-0 items-center gap-2">
        <InlineEdit {...common} label={edit(labels.website)} type="url" value={company.website}
          display={(value) => <bdi dir="ltr">{sourceHost(webAddress(value) ?? value)}</bdi>}
          onSave={async (next) => {
            const website = webAddress(next);
            if (next !== null && website === null) throw new Error(t('companies.websiteInvalid'));
            await save({ website });
          }} />
        {website && <SourceLink href={website} className="shrink-0">{t('companies.openWebsite')}</SourceLink>}
      </div>
    ) },
    { key: 'employees', label: labels.employees, empty: employees === null, value: (
      <InlineEdit {...common} label={edit(labels.employees)} value={employees}
        display={() => <bdi>{rangeText(company.employees_min, company.employees_max, format.number)}{band && ` · ${sizeBandLabel(t, band)}`}</bdi>}
        onSave={range('employees')} />
    ) },
    { key: 'revenue', label: labels.revenue, empty: revenue === null, value: (
      <InlineEdit {...common} label={edit(labels.revenue)} value={revenue}
        display={() => <bdi>{rangeText(company.revenue_usd_min, company.revenue_usd_max, format.usd)}</bdi>} onSave={range('revenue_usd')} />
    ) },
    { key: 'registry', label: labels.registry, empty: !company.registry_number, value: <InlineEdit {...common} label={edit(labels.registry)} value={company.registry_number} onSave={(next) => save({ registry_number: next })} /> },
    { key: 'otherNames', label: labels.otherNames, empty: company.other_names.length === 0, value: (
      <InlineEdit {...common} label={edit(labels.otherNames)} value={company.other_names.length === 0 ? null : company.other_names.join(', ')}
        onSave={async (next) => {
          const names = [...new Set((next ?? '').split(',').map((name) => name.trim()).filter((name) => name !== ''))];
          if (names.some((name) => name.length > COMPANY_LIMITS.name)) throw new Error(t('companies.tooLong', { field: labels.otherNames, max: COMPANY_LIMITS.name }));
          await save({ other_names: names });
        }} />
    ) },
    { key: 'exportProof', label: labels.exportProof, empty: company.export_proof === null, value: (
      <InlineEdit {...common} label={edit(labels.exportProof)} type="select" value={company.export_proof}
        options={EXPORT_PROOFS.map((value) => ({ value, label: exportProofLabel(t, value) }))}
        display={(value) => <Badge tone={value === 'proven' ? 'success' : 'neutral'}>{exportProofLabel(t, value)}</Badge>}
        onSave={(next) => save({ export_proof: next })} />
    ) },
    { key: 'companyKind', label: labels.companyKind, value: (
      <InlineEdit {...common} label={edit(labels.companyKind)} type="select" required value={company.kind}
        options={COMPANY_KINDS.map((kind) => ({ value: kind, label: t(`companies.kind.${kind}`) }))}
        onSave={(next) => save({ kind: next ?? company.kind })} />
    ) },
    { key: 'kind', label: labels.kind, value: (
      <InlineEdit {...common} label={edit(labels.kind)} type="select" value={company.is_client ? 'client' : 'prospect'}
        options={[{ value: 'prospect', label: t('companies.prospect') }, { value: 'client', label: t('companies.client') }]}
        onSave={async (next) => {
          if (next === null) throw new Error(t('companies.fieldRequired', { field: labels.kind }));
          await save({ is_client: next === 'client' });
        }} />
    ) },
    { key: 'email', label: labels.email, empty: !company.general_email, value: <InlineEdit {...common} label={edit(labels.email)} type="email" value={company.general_email} onSave={(next) => save({ general_email: next })} /> },
    { key: 'phone', label: labels.phone, empty: !company.general_phone, value: <InlineEdit {...common} label={edit(labels.phone)} value={company.general_phone} onSave={(next) => save({ general_phone: next })} /> },
    { key: 'notes', label: labels.notes, empty: !company.notes, value: (
      <InlineEdit {...common} label={edit(labels.notes)} type="textarea" value={company.notes}
        display={(value) => <span dir="auto" className="whitespace-pre-wrap font-normal">{value}</span>}
        onSave={async (next) => {
          if ((next?.length ?? 0) > COMPANY_LIMITS.notes) throw new Error(t('companies.tooLong', { field: labels.notes, max: COMPANY_LIMITS.notes }));
          await save({ notes: next });
        }} />
    ) },
    { key: 'origin', label: t('companies.field.origin'), value: originLabel(t, company.origin) },
  ];

  // What is not known is behind one button, so that the list shows what is.
  const hidden = items.filter((item) => item.empty).length;
  return (
    <Section title={t('companies.details')}>
      <PropertyList items={showEmpty ? items : items.filter((item) => !item.empty)} />
      {hidden > 0 && (
        <Button size="sm" variant="ghost" className="-ms-2 mt-1.5" icon={showEmpty ? undefined : Plus} aria-expanded={showEmpty} onClick={() => setShowEmpty(!showEmpty)}>
          {showEmpty ? t('companies.hideEmpty') : t('companies.showEmpty', { count: hidden })}
        </Button>
      )}
    </Section>
  );
}
