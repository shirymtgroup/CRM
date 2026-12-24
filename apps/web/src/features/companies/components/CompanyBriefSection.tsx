// The company's brief for the weekly review (rule R-CO-27) in the rail, edited in place. Whether it works abroad, its
// worth and where decisions are taken always show; the texts and the notes that nobody wrote are behind one button.

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { webAddress } from '@ymt/domain';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { BRIEF_ANSWERS, BRIEF_TEXT_MAX, changeBrief, readBrief, type CompanyBrief } from '@/shared/lib/companyBrief.ts';
import { AgentMark, Button, InlineEdit, PropertyList, Section, SourceLink, type PropertyItem } from '@/shared/ui/index.ts';
import { useCompanyEdit } from '../hooks/useCompanyEdit.ts';
import type { CompanyDetail } from '../types.ts';

const TEXTS = ['about', 'why', 'question'] as const;
const FACTS = ['abroad', 'worth', 'home'] as const;

export function CompanyBriefSection({ company }: { company: CompanyDetail }) {
  const { t } = useI18n();
  const { save, onError } = useCompanyEdit(company.id);
  const [showEmpty, setShowEmpty] = useState(false);
  const brief = readBrief(company.brief);
  const complete = [...TEXTS, ...FACTS.flatMap((fact) => [`${fact}_note`, `${fact}_url`] as const)].every((key) => brief[key] !== undefined);

  function field(key: Exclude<keyof CompanyBrief, 'via_agent'>, label: StringKey, part?: StringKey) {
    const name = part ? `${t(label)} · ${t(part)}` : t(label);
    return {
      label: t('companies.editField', { field: name }),
      placeholder: part ? t(part) : t('companies.add'),
      value: brief[key] ?? null,
      onError,
      onSave: async (next: string | null) => {
        if ((next?.length ?? 0) > BRIEF_TEXT_MAX) throw new Error(t('companies.tooLong', { field: name, max: BRIEF_TEXT_MAX }));
        await save({ brief: changeBrief(brief, { [key]: next }) });
      },
    };
  }

  const items: PropertyItem[] = [
    ...FACTS.map((fact) => {
      const url = brief[`${fact}_url`];
      const source = field(`${fact}_url`, `brief.${fact}`, 'brief.source');
      return {
        key: fact,
        label: t(`brief.${fact}`),
        value: (
          <div className="flex min-w-0 flex-col">
            {fact === 'worth'
              ? <InlineEdit {...field('worth', 'brief.worth')} />
              : <InlineEdit {...field(fact, `brief.${fact}`)} type="select" options={BRIEF_ANSWERS.map((value) => ({ value, label: t(`brief.${value}`) }))} />}
            {(showEmpty || brief[`${fact}_note`]) && <InlineEdit {...field(`${fact}_note`, `brief.${fact}`, 'brief.note')} />}
            {showEmpty
              ? (
                <InlineEdit {...source} type="url" onSave={async (next) => {
                  const address = webAddress(next);
                  if (next !== null && address === null) throw new Error(t('companies.websiteInvalid'));
                  await source.onSave(address);
                }} />
              )
              : url && <SourceLink href={url} className="px-1.5">{t('brief.source')}</SourceLink>}
          </div>
        ),
      };
    }),
    ...TEXTS.filter((key) => showEmpty || brief[key]).map((key) => ({
      key, label: t(`brief.${key}`), value: (
        <InlineEdit {...field(key, `brief.${key}`)} type="textarea" display={(value) => <span dir="auto" className="whitespace-pre-wrap font-normal">{value}</span>} />
      ),
    })),
  ];

  return (
    <Section title={t('brief.title')} badge={brief.via_agent && <AgentMark>{t('brief.byAgent')}</AgentMark>}>
      <PropertyList items={items} />
      {(!complete || showEmpty) && (
        <Button size="sm" variant="ghost" className="-ms-2 mt-1.5" icon={showEmpty ? undefined : Plus} aria-expanded={showEmpty} onClick={() => setShowEmpty(!showEmpty)}>
          {showEmpty ? t('companies.hideEmpty') : t('brief.showAll')}
        </Button>
      )}
    </Section>
  );
}
