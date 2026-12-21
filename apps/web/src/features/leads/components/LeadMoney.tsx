// What an accepted lead is worth: the expected value, the model and what it brought, each edited in place.

import type { ReactNode } from 'react';
import { DEAL_MODELS } from '@ymt/domain';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { InlineEdit } from '@/shared/ui/index.ts';
import type { LeadChanges, LeadDetail } from '../api.ts';
import { dealModelLabel } from '../labels.ts';

/** A whole amount of dollars, zero or more; undefined when the text is not one. Empty text is zero. */
function amount(text: string | null): number | undefined {
  const trimmed = (text ?? '').trim().replace(/,/g, '');
  if (trimmed === '') return 0;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-3 py-2.5 md:px-4">
      <div className="text-xs text-subtle">{label}</div>
      {children}
    </div>
  );
}

interface LeadMoneyProps {
  lead: LeadDetail;
  /** Saves the changes; a rejected promise means they were refused. */
  onSave: (changes: LeadChanges) => Promise<void>;
  onError: (message: string) => void;
}

export function LeadMoney({ lead, onSave, onError }: LeadMoneyProps) {
  const { t } = useI18n();
  const format = useFormat();
  const labels = { expected: t('leads.field.expectedValue'), model: t('leads.field.model'), actual: t('leads.field.actualRevenue') };
  const common = (label: string) => ({ label: t('leads.editField', { field: label }), placeholder: t('leads.add'), onError });
  const money = (value: string) => <bdi className="text-lg font-bold">{format.usd(Number(value))}</bdi>;
  const saveAmount = (field: 'expected_value_usd' | 'actual_revenue_usd') => async (next: string | null) => {
    const value = amount(next);
    if (value === undefined) throw new Error(t('leads.amountInvalid'));
    await onSave({ [field]: value });
  };

  return (
    <div className="grid grid-cols-3 divide-x divide-line rounded-card border border-line rtl:divide-x-reverse">
      <Cell label={labels.expected}>
        <InlineEdit {...common(labels.expected)} className="tabular" type="number" value={String(lead.expected_value_usd)} display={money} onSave={saveAmount('expected_value_usd')} />
      </Cell>
      <Cell label={labels.model}>
        <InlineEdit {...common(labels.model)} type="select" required value={lead.deal_model} options={DEAL_MODELS.map((value) => ({ value, label: dealModelLabel(t, value) }))}
          onSave={async (next) => {
            const model = DEAL_MODELS.find((value) => value === next);
            if (!model) throw new Error(t('leads.modelRequired'));
            await onSave({ deal_model: model });
          }} />
      </Cell>
      <Cell label={labels.actual}>
        <InlineEdit {...common(labels.actual)} className="tabular" type="number" value={lead.actual_revenue_usd === 0 ? null : String(lead.actual_revenue_usd)}
          display={money} onSave={saveAmount('actual_revenue_usd')} />
      </Cell>
    </div>
  );
}
