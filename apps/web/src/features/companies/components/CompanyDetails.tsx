// The company's details in the rail. Every row a person may change is edited in place: click, change, Enter.

import { EXPORT_PROOFS, normalizeDomain } from '@ymt/domain';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Badge, InlineEdit, PropertyList, Section, SourceLink, sourceHost, useToast, type PropertyItem } from '@/shared/ui/index.ts';
import { updateCompany } from '../api.ts';
import { exportProofLabel, originLabel, parseRange, rangeText, sizeBandLabel, sizeBandOf } from '../labels.ts';
import type { CompanyDetail, CompanyInput } from '../types.ts';
import { COMPANY_LIMITS } from './NewCompanyDialog.tsx';

const withScheme = (website: string) => (/^[a-z]+:\/\//i.test(website) ? website : `https://${website}`);

export function CompanyDetails({ company }: { company: CompanyDetail }) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const update = useAction(updateCompany, { invalidates: [['companies']] });
  const onError = (message: string) => { toast({ tone: 'error', title: message }); };

  /** Saves one field; a refused save is thrown so that the field puts the old value back. */
  async function save(changes: Partial<CompanyInput>) {
    const saved = await update.run(company.id, changes);
    if (!saved) throw new Error(t('companies.saveFailed'));
  }

  function required(field: 'name' | 'industry' | 'country', label: string) {
    return async (next: string | null) => {
      if (next === null) throw new Error(t('companies.fieldRequired', { field: label }));
      if (next.length > COMPANY_LIMITS[field]) throw new Error(t('companies.tooLong', { field: label, max: COMPANY_LIMITS[field] }));
      await save({ [field]: next });
    };
  }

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
  const common = { placeholder: t('companies.add'), onError };
  const edit = (label: string) => t('companies.editField', { field: label });
  const labels = {
    name: t('companies.field.name'), industry: t('companies.field.industry'), country: t('companies.field.country'), website: t('companies.field.website'),
    employees: t('companies.field.employees'), revenue: t('companies.field.revenue'), registry: t('companies.field.registry'),
    exportProof: t('companies.field.exportProof'), email: t('companies.field.generalEmail'), phone: t('companies.field.generalPhone'),
    notes: t('companies.field.notes'), kind: t('companies.field.kind'), otherNames: t('companies.field.otherNames'),
  };

  const items: PropertyItem[] = [
    { key: 'name', label: labels.name, value: <InlineEdit {...common} label={edit(labels.name)} value={company.name} onSave={required('name', labels.name)} /> },
    // The link to the site sits beside the edit button, not inside it: a link inside a button cannot be reached.
    { key: 'website', label: labels.website, value: (
      <div className="flex min-w-0 items-center gap-2">
        <InlineEdit {...common} label={edit(labels.website)} type="url" value={company.website}
          display={(value) => <bdi dir="ltr">{sourceHost(withScheme(value))}</bdi>}
          onSave={async (next) => {
            if (next !== null && normalizeDomain(next) === null) throw new Error(t('companies.websiteInvalid'));
            await save({ website: next });
          }} />
        {company.website && <SourceLink href={withScheme(company.website)} className="shrink-0">{t('companies.openWebsite')}</SourceLink>}
      </div>
    ) },
    { key: 'industry', label: labels.industry, value: <InlineEdit {...common} label={edit(labels.industry)} value={company.industry} onSave={required('industry', labels.industry)} /> },
    { key: 'country', label: labels.country, value: <InlineEdit {...common} label={edit(labels.country)} value={company.country} onSave={required('country', labels.country)} /> },
    { key: 'employees', label: labels.employees, value: (
      <InlineEdit {...common} label={edit(labels.employees)} value={employees}
        display={() => <bdi>{rangeText(company.employees_min, company.employees_max, format.number)}{band && ` · ${sizeBandLabel(t, band)}`}</bdi>}
        onSave={range('employees')} />
    ) },
    { key: 'revenue', label: labels.revenue, value: (
      <InlineEdit {...common} label={edit(labels.revenue)} value={revenue}
        display={() => <bdi>{rangeText(company.revenue_usd_min, company.revenue_usd_max, format.usd)}</bdi>} onSave={range('revenue_usd')} />
    ) },
    { key: 'registry', label: labels.registry, value: <InlineEdit {...common} label={edit(labels.registry)} value={company.registry_number} onSave={(next) => save({ registry_number: next })} /> },
    { key: 'otherNames', label: labels.otherNames, value: (
      <InlineEdit {...common} label={edit(labels.otherNames)} value={company.other_names.length === 0 ? null : company.other_names.join(', ')}
        onSave={async (next) => {
          const names = [...new Set((next ?? '').split(',').map((name) => name.trim()).filter((name) => name !== ''))];
          if (names.some((name) => name.length > COMPANY_LIMITS.name)) throw new Error(t('companies.tooLong', { field: labels.otherNames, max: COMPANY_LIMITS.name }));
          await save({ other_names: names });
        }} />
    ) },
    { key: 'exportProof', label: labels.exportProof, value: (
      <InlineEdit {...common} label={edit(labels.exportProof)} type="select" value={company.export_proof}
        options={EXPORT_PROOFS.map((value) => ({ value, label: exportProofLabel(t, value) }))}
        display={(value) => <Badge tone={value === 'proven' ? 'success' : 'neutral'}>{exportProofLabel(t, value)}</Badge>}
        onSave={(next) => save({ export_proof: next })} />
    ) },
    { key: 'kind', label: labels.kind, value: (
      <InlineEdit {...common} label={edit(labels.kind)} type="select" value={company.is_client ? 'client' : 'prospect'}
        options={[{ value: 'prospect', label: t('companies.prospect') }, { value: 'client', label: t('companies.client') }]}
        onSave={async (next) => {
          if (next === null) throw new Error(t('companies.fieldRequired', { field: labels.kind }));
          await save({ is_client: next === 'client' });
        }} />
    ) },
    { key: 'email', label: labels.email, value: <InlineEdit {...common} label={edit(labels.email)} type="email" value={company.general_email} onSave={(next) => save({ general_email: next })} /> },
    { key: 'phone', label: labels.phone, value: <InlineEdit {...common} label={edit(labels.phone)} value={company.general_phone} onSave={(next) => save({ general_phone: next })} /> },
    { key: 'notes', label: labels.notes, value: (
      <InlineEdit {...common} label={edit(labels.notes)} type="textarea" value={company.notes}
        display={(value) => <span dir="auto" className="whitespace-pre-wrap font-normal">{value}</span>}
        onSave={async (next) => {
          if ((next?.length ?? 0) > COMPANY_LIMITS.notes) throw new Error(t('companies.tooLong', { field: labels.notes, max: COMPANY_LIMITS.notes }));
          await save({ notes: next });
        }} />
    ) },
    { key: 'origin', label: t('companies.field.origin'), value: originLabel(t, company.origin) },
  ];

  return <Section title={t('companies.details')}><PropertyList items={items} /></Section>;
}
