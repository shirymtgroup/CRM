// Puts a new version of the call tool in use, for everyone. The one before stays in the database.

import { useState } from 'react';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, Dialog, ErrorBox, FieldLabel, useToast } from '@/shared/ui/index.ts';
import { uploadCallTool } from '../api.ts';
import { MAX_TOOL_BYTES, toolProblem, type ToolProblem } from '../bridge.ts';

const PROBLEMS: Record<ToolProblem, StringKey> = {
  type: 'calls.tool.problem.type', empty: 'calls.tool.problem.empty', tooLarge: 'calls.tool.problem.tooLarge', notConnected: 'calls.tool.problem.notConnected',
};

export function ToolUploadDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const [tool, setTool] = useState<{ name: string; html: string; problem: ToolProblem | null } | null>(null);
  const upload = useAction(uploadCallTool, { invalidates: [['call_tools', 'latest']] });

  async function choose(file: File | undefined) {
    upload.clearError();
    if (!file) return setTool(null);
    const html = await file.text();
    setTool({ name: file.name, html, problem: toolProblem(file, html) });
  }

  async function save() {
    if (!tool || tool.problem) return;
    if (!(await upload.run(tool.name, tool.html))) return;
    toast({ tone: 'success', title: t('calls.tool.uploaded') });
    onClose();
  }

  return (
    <Dialog open onClose={onClose} title={t('calls.tool.upload')} description={t('calls.tool.uploadHint')}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={upload.busy} disabled={!tool || tool.problem !== null} onClick={() => { void save(); }}>{t('calls.tool.use')}</Button>
        </>
      )}>
      <FieldLabel label={t('calls.tool.file')} htmlFor="call-tool-file" required requiredLabel={t('form.requiredShort')}
        error={tool?.problem ? t(PROBLEMS[tool.problem], { max: format.number(MAX_TOOL_BYTES / 1_000_000) }) : undefined}>
        <input id="call-tool-file" type="file" accept=".html,.htm,text/html"
          className="text-sm file:me-3 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-2.5 file:py-1 file:text-sm"
          onChange={(event) => { void choose(event.target.files?.[0]); }} />
      </FieldLabel>
      <ErrorBox message={upload.error} />
    </Dialog>
  );
}
