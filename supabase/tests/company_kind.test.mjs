// A company or a fund (migration 20261224000001; docs/rule-inventory.md R-CO-26).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, applyMigration, addMember, asRequest, person } from './helpers.mjs';

const MIGRATION = '20261224000001_company_kind.sql';
const FUND_SECTORS = ['VC', 'PE / growth', 'Family office', 'Infrastructure fund', 'Secondaries', 'Mezzanine / credit', 'Investment house / institutional'];
let db;
let me;
async function refused(promise, code, message = /./) {
  await assert.rejects(promise, (error) => error.code === code && message.test(error.message));
}
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

before(async () => {
  db = await createDatabase({ stopBefore: MIGRATION });
  me = await addMember(db, 'shir@example.com', 'Shir');
  for (const industry of [...FUND_SECTORS, 'Water', 'Fintech']) {
    await db.query(`insert into companies (name, industry, country) values ($1, $1, 'Israel')`, [industry]);
  }
  await applyMigration(db, MIGRATION);
});

test('the companies with a fund sector become funds, the others stay companies', async () => {
  const { rows } = await db.query('select industry, kind from companies order by id');
  assert.deepEqual(rows.filter((row) => row.kind === 'fund').map((row) => row.industry), FUND_SECTORS);
  assert.deepEqual(rows.filter((row) => row.kind === 'company').map((row) => row.industry), ['Water', 'Fintech']);
});

test('a new company is a company; a person can make it a fund; nothing else is taken', async () => {
  const row = await one(`insert into companies (name, industry, country) values ('New', 'Any', 'Israel') returning id, kind`);
  assert.equal(row.kind, 'company');
  await asRequest(db, person(me), () => db.query(`update companies set kind = 'fund' where id = $1`, [row.id]));
  assert.equal((await one('select kind from companies where id = $1', [row.id])).kind, 'fund');
  await refused(db.query(`update companies set kind = 'bank' where id = $1`, [row.id]), '23514');
});

test('the outreach report counts everyone, companies only or funds only', async () => {
  const approached = async (args) => (await asRequest(db, person(me), () => db.query(`select approached from outreach_report(${args})`))).rows.map((row) => row.approached);
  for (const industry of ['VC', 'Family office', 'Water']) {
    const company = await one('select id from companies where name = $1', [industry]);
    const lead = await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status, stage, owner_id)
      values ($1, 'manual', 'India', 'other', 'n', 'open', 'approach', $2) returning id`, [company.id, me]);
    await db.query(`insert into drafts (kind, channel, lead_id, company_id, language, content, status, created_by, sent_at)
      values ('first_approach', 'email', $1, $2, 'en', 'x', 'sent', $3, now())`, [lead.id, company.id, me]);
  }
  assert.deepEqual(await approached(''), [3]);
  assert.deepEqual(await approached(`p_kind => 'fund'`), [2]);
  assert.deepEqual(await approached(`p_kind => 'company'`), [1]);
  await asRequest(db, person(me), () => refused(db.query(`select * from outreach_report(p_kind => 'bank')`), '22023', /kind/));
});
