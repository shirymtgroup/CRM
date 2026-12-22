// Saves single fields of a company for the fields that are edited in place: its title and its details.

import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useToast } from '@/shared/ui/index.ts';
import { updateCompany } from '../api.ts';
import { COMPANY_LIMITS, type CompanyInput } from '../types.ts';

export function useCompanyEdit(companyId: number) {
  const { t } = useI18n();
  const toast = useToast();
  const update = useAction(updateCompany, { invalidates: [['companies']] });

  /** A refused save is thrown, so that the field puts the old value back. */
  async function save(changes: Partial<CompanyInput>) {
    if (!(await update.run(companyId, changes))) throw new Error(t('companies.saveFailed'));
  }

  return {
    save,
    /** Saves a field that every company has. */
    saveRequired: (field: 'name' | 'industry' | 'country', label: string) => async (next: string | null) => {
      if (next === null) throw new Error(t('companies.fieldRequired', { field: label }));
      if (next.length > COMPANY_LIMITS[field]) throw new Error(t('companies.tooLong', { field: label, max: COMPANY_LIMITS[field] }));
      await save({ [field]: next });
    },
    onError: (message: string) => { toast({ tone: 'error', title: message }); },
  };
}
