// Makes a lead by hand for a company: the business need (also its title), the target country, the kind of need, the
// deal model and the expected value. It starts open at the first stage, owned by the person who makes it.

import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { DEAL_MODELS, NEED_TYPES } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { Dialog, EntityForm, type Field } from '@/shared/ui/index.ts';
import { createLead } from '../api.ts';
import { dealModelLabel, needTypeLabel } from '../labels.ts';

type Name = 'business_need' | 'target_country' | 'need_type' | 'deal_model' | 'expected_value_usd';

interface NewLeadDialogProps {
  open: boolean;
  onClose: () => void;
  companyId: number;
}

export function NewLeadDialog({ open, onClose, companyId }: NewLeadDialogProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fields: Field<Name>[] = [
    { name: 'business_need', label: t('leads.field.businessNeed'), type: 'textarea', required: true, wide: true },
    { name: 'target_country', label: t('leads.field.targetCountry'), type: 'text', required: true },
    { name: 'need_type', label: t('leads.field.needType'), type: 'select', required: true,
      options: NEED_TYPES.map((value) => ({ value, label: needTypeLabel(t, value) })) },
    { name: 'deal_model', label: t('leads.field.model'), type: 'select', required: true,
      options: DEAL_MODELS.map((value) => ({ value, label: dealModelLabel(t, value) })) },
    { name: 'expected_value_usd', label: t('leads.field.expectedValue'), type: 'number' },
  ];

  return (
    <Dialog open={open} onClose={onClose} title={t('leads.new')}>
      {open && (
        <EntityForm
          fields={fields}
          initial={{ need_type: 'market_entry_distribution', deal_model: 'retainer' }}
          submitLabel={t('leads.create')}
          successMessage={t('leads.created')}
          onCancel={onClose}
          onSubmit={async (values) => {
            const need = String(values.business_need ?? '').trim();
            const country = String(values.target_country ?? '').trim();
            const needType = NEED_TYPES.find((value) => value === values.need_type);
            const model = DEAL_MODELS.find((value) => value === values.deal_model);
            const expected = typeof values.expected_value_usd === 'number' ? values.expected_value_usd : 0;
            if (need === '' || country === '' || !needType || !model) throw new Error(t('form.required'));
            if (!Number.isInteger(expected) || expected < 0) throw new Error(t('leads.amountInvalid'));
            const lead = await createLead({
              company_id: companyId, business_need: need, target_country: country, need_type: needType, deal_model: model, expected_value_usd: expected,
            });
            await Promise.all([queryClient.invalidateQueries({ queryKey: ['leads'] }), queryClient.invalidateQueries({ queryKey: ['companies'] })]);
            onClose();
            void navigate(`/leads/${lead.id}`);
          }}
        />
      )}
    </Dialog>
  );
}
