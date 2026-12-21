// Saves the settings of a search template for the fields that are edited in place: its title and its settings. Each save
// goes through save_search_template; a refusal is thrown with the database's reason, so the field puts the old value back.

import { useQueryClient } from '@tanstack/react-query';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useToast } from '@/shared/ui/index.ts';
import { updateTemplateSettings, type TemplateSettings } from '../api.ts';
import { nameProblem, rangeProblem, wholeNumber } from '../criteria.ts';
import { problemText } from '../labels.ts';

export function useTemplateEdit(templateId: number) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const queryClient = useQueryClient();
  const number = (value: number) => format.number(value);

  async function save(changes: TemplateSettings) {
    await updateTemplateSettings(templateId, changes);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['search_templates'] }), queryClient.invalidateQueries({ queryKey: ['leads', 'metrics'] })]);
  }

  return {
    save,
    async saveName(next: string | null) {
      const problem = nameProblem(next ?? '');
      if (problem) throw new Error(problemText(t, problem, number));
      await save({ name: (next ?? '').trim() });
    },
    saveNumber: (field: 'default_batch' | 'freshness_days', min: number, max: number) => async (next: string | null) => {
      const problem = rangeProblem(next ?? '', min, max);
      if (problem) throw new Error(problemText(t, problem, number));
      await save({ [field]: wholeNumber(next ?? '') ?? min });
    },
    onError: (message: string) => { toast({ tone: 'error', title: message }); },
  };
}
