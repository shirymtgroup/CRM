import { useState } from 'react';
import { CompanyPicker } from '@/features/companyPicker/components/CompanyPicker.tsx';
import type { CompanyChoice } from '@/features/companyPicker/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, Dialog, FieldLabel } from '@/shared/ui/index.ts';
import { useOpenCallPrep } from '../hooks/useOpenCallPrep.ts';

/** Asks which company the call is with, and opens its preparation. */
export function NewCallDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [company, setCompany] = useState<CompanyChoice | null>(null);
  const { openCall, busy } = useOpenCallPrep();
  return (
    <Dialog open onClose={onClose} title={t('calls.new')} description={t('calls.newHint')}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={busy} disabled={company === null} onClick={() => { if (company) void openCall(company.id); }}>{t('calls.start')}</Button>
        </>
      )}>
      <FieldLabel label={t('calls.column.company')} htmlFor="call-company" required requiredLabel={t('form.requiredShort')}>
        <CompanyPicker id="call-company" value={company} onChange={setCompany} />
      </FieldLabel>
    </Dialog>
  );
}
