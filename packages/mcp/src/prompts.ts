// Every active search template appears in Claude as a ready-made prompt. The text is promptMarkdown() of
// @ymt/domain: the same words the template page exports, so the person and the agent read one thing.

import { promptMarkdown } from './domain.ts';
import { rows } from './db.ts';
import { InputError } from './schema.ts';
import { criteriaOf, currentVersion, findTemplate, offeringNames, type TemplateRow } from './tools/research.ts';
import type { ToolContext } from './tool.ts';

export interface PromptListing {
  name: string;
  title: string;
  description: string;
  arguments: [];
}

const PREFIX = 'search_';
export const promptName = (code: string): string => `${PREFIX}${code}`;

export async function listPrompts({ db }: ToolContext): Promise<PromptListing[]> {
  const templates = await rows<Pick<TemplateRow, 'code' | 'name' | 'default_batch' | 'current_version_id'>[]>(db.from('search_templates')
    .select('code, name, default_batch, current_version_id').eq('status', 'active').order('code'));
  return templates.filter((template) => template.current_version_id !== null).map((template) => ({
    name: promptName(template.code),
    title: `Search ${template.code} · ${template.name}`,
    description: `Run one search session of the template ${template.code} (${template.default_batch} companies) and put the leads in review.`,
    arguments: [],
  }));
}

export async function getPrompt(name: string, { db }: ToolContext) {
  if (!name.startsWith(PREFIX)) throw new InputError(`There is no prompt ${name}.`);
  const template = await findTemplate(db, { code: name.slice(PREFIX.length) });
  if (template.status !== 'active') throw new InputError(`Search template ${template.code} is paused.`);
  const version = await currentVersion(db, template);
  if (!version) throw new InputError(`Search template ${template.code} has no criteria yet.`);
  const criteria = criteriaOf(version);
  const [offerings, owner] = await Promise.all([
    offeringNames(db, criteria.service_codes),
    template.owner_id === null ? Promise.resolve(null)
      : rows<{ display_name: string } | null>(db.from('profiles').select('display_name').eq('id', template.owner_id).maybeSingle()),
  ]);
  const markdown = promptMarkdown({
    template: { ...template, owner: owner?.display_name ?? null }, version: version.version, criteria, offerings,
  });
  return {
    description: `Search template ${template.code} · ${template.name}, version ${version.version}`,
    messages: [{ role: 'user' as const, content: { type: 'text' as const, text: markdown } }],
  };
}
