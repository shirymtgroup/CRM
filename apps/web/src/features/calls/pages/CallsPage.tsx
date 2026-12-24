// Call preparation: every call prepared in the call tool, and the version of the tool in use.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Presentation, Trash2, Upload } from 'lucide-react';
import { useMeetingText } from '@/features/meetings/components/meetingText.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useAddressSwitch } from '@/shared/lib/useAddressSwitch.ts';
import {
  Badge, Button, DataTable, EmptyState, ErrorBox, FilterBar, IconButton, PageBody, PageHeader, SearchField, useConfirm, useHotkeys, useToast, type DataColumn,
} from '@/shared/ui/index.ts';
import { PREPS_LIMIT, callPrepsQuery, callToolQuery, deleteCallPrep, type CallPrepRow } from '../api.ts';
import { NewCallDialog } from '../components/NewCallDialog.tsx';
import { ToolUploadDialog } from '../components/ToolUploadDialog.tsx';

function matches(row: CallPrepRow, search: string): boolean {
  const needle = search.trim().toLowerCase();
  return needle === '' || [row.company.name, row.lead?.business_need].some((text) => text?.toLowerCase().includes(needle));
}

export function CallsPage() {
  const { t } = useI18n();
  const format = useFormat();
  const meetingText = useMeetingText();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const preps = useQuery(callPrepsQuery());
  const tool = useQuery(callToolQuery());
  const [search, setSearch] = useState('');
  const [starting, setStarting] = useAddressSwitch('new');
  const [uploading, setUploading] = useState(false);
  const remove = useAction(deleteCallPrep, { invalidates: [['call_preps', 'list']] });
  const noTool = tool.data === null;
  const rows = (preps.data ?? []).filter((row) => matches(row, search));
  useHotkeys({ n: () => { if (tool.data) setStarting(true); } });

  async function onRemove(row: CallPrepRow) {
    const sure = await confirm({ title: t('calls.deleteTitle', { name: row.company.name }), body: t('calls.deleteBody'), confirmLabel: t('calls.delete'), tone: 'danger' });
    if (!sure) return;
    const done = await remove.run(row.id);
    toast(done ? { tone: 'success', title: t('calls.deleted') } : { tone: 'error', title: t('calls.deleteFailed') });
  }

  const columns: DataColumn<CallPrepRow>[] = [
    { key: 'company', label: t('calls.column.company'), render: (row) => (
      <span className="min-w-0">
        <span dir="auto" className="block truncate font-semibold text-fg">{row.company.name}</span>
        {row.lead && <span dir="auto" className="block truncate text-xs text-subtle">{row.lead.business_need}</span>}
      </span>
    ) },
    { key: 'state', label: t('calls.column.state'), width: '170px', render: (row) => (row.summarised_at
      ? <Badge tone="success">{t('calls.state.summarised', { date: format.date(row.summarised_at) })}</Badge>
      : <Badge tone="info">{t('calls.state.preparing')}</Badge>) },
    { key: 'meeting', label: t('calls.column.meeting'), width: '220px', render: (row) => (row.meeting && (
      <span className="text-muted">{meetingText.kindLabel(row.meeting.kind) ?? t('calls.meetingUntyped')} · <bdi>{meetingText.when(row.meeting.scheduled_at)}</bdi></span>
    )) },
    { key: 'changed', label: t('calls.column.changed'), width: '210px', priority: 2, render: (row) => (
      <span className="text-muted">{row.editor && <><bdi>{row.editor.display_name}</bdi> · </>}{format.date(row.updated_at)}</span>
    ) },
  ];

  const uploadButton = <Button icon={Upload} variant="primary" onClick={() => setUploading(true)}>{t('calls.tool.upload')}</Button>;
  return (
    <>
      <PageHeader title={t('nav.calls')}
        actions={tool.data ? <Button icon={Plus} variant="primary" onClick={() => setStarting(true)}>{t('calls.new')}</Button> : undefined} />
      <PageBody layout="flush">
        {noTool && <EmptyState icon={Presentation} title={t('calls.tool.none')} action={uploadButton}>{t('calls.tool.noneHint')}</EmptyState>}
        {tool.error && !tool.data && <div className="px-5 pt-3"><ErrorBox message={tool.error.message} onRetry={() => { void tool.refetch(); }} /></div>}
        {(!noTool || (preps.data ?? []).length > 0) && (
          <>
            <FilterBar end={tool.data && (
              <span className="flex min-w-0 items-center gap-2 text-sm text-muted">
                <span className="truncate max-md:hidden">{t('calls.tool.inUse', { date: format.date(tool.data.created_at) })}</span>
                <Button size="sm" variant="ghost" onClick={() => setUploading(true)}>{t('calls.tool.replace')}</Button>
              </span>
            )}>
              <SearchField label={t('calls.search')} value={search} onChange={setSearch} />
            </FilterBar>
            <DataTable caption={t('nav.calls')} columns={columns} rows={rows} onRowClick={(row) => { void navigate(`/calls/${row.id}`); }}
              actionsLabel={t('calls.delete')}
              rowActions={(row) => (
                <IconButton icon={Trash2} size="sm" label={t('calls.deleteName', { name: row.company.name })} disabled={remove.busy}
                  onClick={(event) => { event.stopPropagation(); void onRemove(row); }} />
              )}
              loading={preps.data === undefined && !preps.error} error={preps.data === undefined ? preps.error?.message : null} onRetry={() => { void preps.refetch(); }}
              empty={search ? <EmptyState title={t('calls.noMatch')} /> : <EmptyState icon={Presentation} title={t('calls.empty')}>{t('calls.emptyHint')}</EmptyState>} />
            {preps.data?.length === PREPS_LIMIT && <p className="px-5 py-3 text-sm text-subtle">{t('calls.limited', { count: PREPS_LIMIT })}</p>}
          </>
        )}
      </PageBody>
      {starting && tool.data && <NewCallDialog onClose={() => setStarting(false)} />}
      {uploading && <ToolUploadDialog onClose={() => setUploading(false)} />}
    </>
  );
}
