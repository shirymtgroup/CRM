import { useNavigate } from 'react-router-dom';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useToast } from '@/shared/ui/index.ts';
import { openCallPrep } from '../api.ts';

/** Opens the call preparation of a company (and of one of its leads), starting one when there is none to go on with. */
export function useOpenCallPrep() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const open = useAction(openCallPrep, { invalidates: [['call_preps', 'list']] });
  return {
    busy: open.busy,
    openCall: async (companyId: number, leadId: number | null = null) => {
      if (open.busy) return;
      const id = await open.run(companyId, leadId);
      if (id === undefined) toast({ tone: 'error', title: t('calls.openFailed') });
      else void navigate(`/calls/${id}`);
    },
  };
}
