// Reports, one tab per question: how the pipeline stands, what the searches bring, and how the outreach goes.

import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/shared/i18n/index.ts';
import { PageBody, PageHeader, Tabs, type Tab } from '@/shared/ui/index.ts';
import { OutreachReport } from '../components/OutreachReport.tsx';
import { PipelineReport } from '../components/PipelineReport.tsx';
import { ResearchReport } from '../components/ResearchReport.tsx';

const REPORTS = { pipeline: PipelineReport, research: ResearchReport, outreach: OutreachReport } as const;
type ReportTab = keyof typeof REPORTS;
const REPORT_TABS = ['pipeline', 'research', 'outreach'] as const satisfies readonly ReportTab[];

export function ReportsPage() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: ReportTab = REPORT_TABS.find((key) => key === asked) ?? 'pipeline';
  const tabs: Tab<ReportTab>[] = REPORT_TABS.map((key) => ({ key, label: t(`reports.tab.${key}`) }));
  const Report = REPORTS[tab];
  return (
    <PageBody layout="flush">
      <PageHeader title={t('nav.reports')} />
      <Tabs inset tabs={tabs} active={tab} label={t('nav.reports')} onChange={(key) => setParams(key === 'pipeline' ? {} : { tab: key }, { replace: true })}>
        <Report />
      </Tabs>
    </PageBody>
  );
}
