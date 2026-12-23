// Adds a company by hand: name, sector and country, then optional details. A company that looks the same (same name or
// same website domain) is shown with a link before saving, so the same company is not entered twice.

import { useId, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { COMPANY_KINDS, companyKindOf, normalizeDomain, webAddress, type CompanyKind } from '@ymt/domain';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, Notice, Select, TextInput, useToast } from '@/shared/ui/index.ts';
import { companyDuplicatesQuery, createCompany } from '../api.ts';
import { parseRange } from '../labels.ts';
import { COMPANY_LIMITS } from '../types.ts';

type Name = 'name' | 'industry' | 'country' | 'website' | 'employees' | 'revenue' | 'registry_number';
const EMPTY: Record<Name, string> = { name: '', industry: '', country: 'Israel', website: '', employees: '', revenue: '', registry_number: '' };
const LABELS: Record<Name, StringKey> = {
  name: 'companies.field.name', industry: 'companies.field.industry', country: 'companies.field.country', website: 'companies.field.website',
  employees: 'companies.field.employees', revenue: 'companies.field.revenue', registry_number: 'companies.field.registry',
};
const REQUIRED: readonly Name[] = ['name', 'industry', 'country'];
const MORE: readonly Name[] = ['employees', 'revenue', 'registry_number'];

interface NewCompanyDialogProps {
  open: boolean;
  onClose: () => void;
  /** The name to start with, e.g. what was searched for and not found. */
  name?: string;
}

export function NewCompanyDialog({ open, onClose, name: startName = '' }: NewCompanyDialogProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const formId = useId();
  const [values, setValues] = useState({ ...EMPTY, name: startName });
  const [kind, setKind] = useState<CompanyKind>('company');
  const [errors, setErrors] = useState<Partial<Record<Name, string>>>({});
  // What the duplicate check last looked for: it runs when the person leaves the name or the website field.
  const [looked, setLooked] = useState({ name: startName, website: '' });
  const duplicates = useQuery({ ...companyDuplicatesQuery(looked), enabled: open && (looked.name.trim().length >= 2 || normalizeDomain(looked.website) !== null) });
  const create = useAction(createCompany, { invalidates: [['companies']] });

  function close() {
    setValues(EMPTY);
    setKind('company');
    setErrors({});
    setLooked({ name: '', website: '' });
    create.clearError();
    onClose();
  }

  function validate(): Partial<Record<Name, string>> {
    const found: Partial<Record<Name, string>> = {};
    for (const name of REQUIRED) if (values[name].trim() === '') found[name] = t('form.required');
    for (const name of ['name', 'industry', 'country'] as const) {
      if (values[name].trim().length > COMPANY_LIMITS[name]) found[name] = t('companies.tooLong', { field: t(LABELS[name]), max: COMPANY_LIMITS[name] });
    }
    if (values.website.trim() !== '' && webAddress(values.website) === null) found.website = t('companies.websiteInvalid');
    for (const name of ['employees', 'revenue'] as const) {
      if (parseRange(values[name]) === undefined) found[name] = t('companies.rangeInvalid');
    }
    return found;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    const first = (Object.keys(LABELS) as Name[]).find((name) => found[name]);
    if (first) {
      document.getElementById(`${formId}-${first}`)?.focus();
      return;
    }
    const employees = parseRange(values.employees);
    const revenue = parseRange(values.revenue);
    const company = await create.run({
      name: values.name.trim(),
      kind,
      industry: values.industry.trim(),
      country: values.country.trim(),
      website: webAddress(values.website),
      employees_min: employees?.min ?? null,
      employees_max: employees?.max ?? null,
      revenue_usd_min: revenue?.min ?? null,
      revenue_usd_max: revenue?.max ?? null,
      registry_number: values.registry_number.trim() === '' ? null : values.registry_number.trim(),
    });
    if (!company) return;
    toast({ tone: 'success', title: t('companies.created') });
    close();
    void navigate(`/companies/${company.id}`);
  }

  const field = (name: Name, type: 'text' | 'url' = 'text') => (
    <FieldLabel key={name} label={t(LABELS[name])} htmlFor={`${formId}-${name}`} required={REQUIRED.includes(name)} requiredLabel={t('form.requiredShort')} error={errors[name]}>
      <TextInput
        id={`${formId}-${name}`}
        type={type}
        dir={type === 'url' || name === 'employees' || name === 'revenue' ? 'ltr' : undefined}
        data-autofocus={name === 'name' ? 'true' : undefined}
        invalid={Boolean(errors[name])}
        aria-required={REQUIRED.includes(name) ? true : undefined}
        aria-describedby={errors[name] ? `${formId}-${name}-hint` : undefined}
        value={values[name]}
        onChange={(event) => {
          setValues((previous) => ({ ...previous, [name]: event.target.value }));
          if (errors[name]) setErrors((previous) => ({ ...previous, [name]: undefined }));
        }}
        onBlur={name === 'name' || name === 'website' ? () => setLooked({ name: values.name, website: values.website }) : undefined}
      />
    </FieldLabel>
  );

  const found = duplicates.data ?? [];
  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('companies.new')}
      footer={(
        <>
          <Button variant="secondary" offlineOk onClick={close}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} loading={create.busy} loadingLabel={t('common.saving')}>{t('companies.create')}</Button>
        </>
      )}
    >
      <form id={formId} noValidate onSubmit={(event) => { void submit(event); }} className="flex flex-col gap-3">
        <ErrorBox message={create.error} />
        {field('name')}
        {found.length > 0 && (
          <Notice tone="signal" icon={TriangleAlert} className="mb-0">
            <p className="font-medium">{t('companies.duplicateFound')}</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {found.map((company) => (
                <li key={company.id}><Link to={`/companies/${company.id}`} className="font-medium underline underline-offset-2" onClick={close}><bdi>{company.name}</bdi></Link></li>
              ))}
            </ul>
          </Notice>
        )}
        <FieldLabel label={t('companies.kind.label')} htmlFor={`${formId}-kind`}>
          <Select id={`${formId}-kind`} value={kind} onChange={(event) => setKind(companyKindOf(event.target.value))}>
            {COMPANY_KINDS.map((value) => <option key={value} value={value}>{t(`companies.kind.${value}`)}</option>)}
          </Select>
        </FieldLabel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {field('industry')}
          {field('country')}
        </div>
        {field('website', 'url')}
        <details className="group rounded-tile border border-line" open={MORE.some((name) => values[name] !== '' || errors[name]) || undefined}>
          <summary className="flex min-h-9 cursor-pointer items-center px-3 text-sm font-medium text-muted hover:text-fg">{t('form.moreDetails')}</summary>
          <div className="grid grid-cols-1 gap-3 border-t border-line p-3 sm:grid-cols-2">{MORE.map((name) => field(name))}</div>
        </details>
      </form>
    </Dialog>
  );
}
