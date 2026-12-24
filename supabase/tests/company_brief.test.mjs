// The brief of a company (migration 20261224000003; docs/rule-inventory.md R-CO-27).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let me;
let id;
const write = (caller, brief) => asRequest(db, caller, () => db.query('update companies set brief = $2 where id = $1 returning brief', [id, brief]));

before(async () => {
  db = await createDatabase();
  me = await addMember(db, 'shir@example.com', 'Shir');
  id = (await db.query(`insert into companies (name, industry, country) values ('Acme', 'Water', 'Israel') returning id`)).rows[0].id;
});

test('a company starts with an empty brief, and a person writes it', async () => {
  assert.deepEqual((await db.query('select brief from companies where id = $1', [id])).rows[0].brief, {});
  assert.deepEqual((await write(person(me), { abroad: 'yes' })).rows[0].brief, { abroad: 'yes' });
});

test('an agent does not write it directly', async () => {
  assert.equal((await write(agent(me), { abroad: 'no' })).rows.length, 0);
});

test('only an object of a reasonable size is taken', async () => {
  for (const brief of ['[]', '"text"', JSON.stringify({ why: Array.from({ length: 9000 }, (_, n) => String(n * 7919)).join('') })]) {
    await assert.rejects(write(person(me), brief), (error) => error.code === '23514');
  }
});

test('an agent writes it through the gate: the given parts replace, the others stay, and it is marked', async () => {
  const save = (caller, brief, company = id) => asRequest(db, caller, async () =>
    (await db.query('select save_company_brief($1, $2::jsonb) as brief', [company, JSON.stringify(brief)])).rows[0].brief);
  await write(person(me), { why: 'New office', worth: '1M' });
  assert.deepEqual(await save(agent(me), { worth: ' 5M ', worth_url: 'https://a.example', abroad_note: null }),
    { why: 'New office', worth: '5M', worth_url: 'https://a.example', via_agent: true });
  const refused = (brief, code, message, company) => assert.rejects(save(agent(me), brief, company), (error) => error.code === code && message.test(error.message));
  await refused({ abroad: 'yes' }, '22023', /source/);
  await refused({ home: 'maybe', home_url: 'https://a.example' }, '22023', /home/);
  await refused({ home: 'yes', home_url: 'javascript:alert(1)' }, '22023', /address/);
  await refused({ price: 'x' }, '22023', /price/);
  await refused({}, '22023', /at least one/);
  await refused({ why: 'x' }, 'P0002', /not found/, 999999);
  await assert.rejects(save(person('00000000-0000-4000-8000-00000000dead'), { why: 'x' }), (error) => error.code === '42501');
  await assert.rejects(save({ role: 'anon' }, { why: 'x' }), (error) => error.code === '42501');
});
