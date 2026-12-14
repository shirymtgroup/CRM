import { describe, expect, it } from 'vitest';
import { answerTables, ok, runQuery } from '@/test/fakeQuery.ts';
import { AUDIT_LIMIT, auditQuery, peopleQuery } from './api.ts';

describe('settings reads', () => {
  it('lists the people with the time of their latest change', async () => {
    const { profiles, audit_log } = answerTables({
      profiles: ok([{ id: 'u1', email: 'shir@example.com', display_name: 'Shir', created_at: '2026-01-01T00:00:00Z' }]),
      audit_log: ok([{ created_at: '2026-12-13T08:00:00Z' }]),
    });
    await expect(runQuery(peopleQuery())).resolves.toEqual([
      { id: 'u1', email: 'shir@example.com', display_name: 'Shir', created_at: '2026-01-01T00:00:00Z', last_active: '2026-12-13T08:00:00Z', active: expect.any(Boolean) },
    ]);
    expect(profiles[0]?.calls).toEqual([['select', 'id, email, display_name, created_at'], ['order', 'display_name']]);
    expect(audit_log[0]?.calls).toEqual([['select', 'created_at'], ['eq', 'actor_id', 'u1'], ['order', 'created_at', { ascending: false }], ['limit', 1]]);
  });

  it('reads the audit log newest first, with the filters asked for', async () => {
    const { audit_log } = answerTables({ audit_log: ok([]) });
    await runQuery(auditQuery({ actorId: null, entity: null, agentOnly: false }));
    await runQuery(auditQuery({ actorId: 'u2', entity: 'leads', agentOnly: true }));
    const order = [['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: false }], ['limit', AUDIT_LIMIT]];
    expect(audit_log.map((query) => query.calls)).toEqual([
      [['select', '*, actor:profiles(id, display_name)'], ...order],
      [['select', '*, actor:profiles(id, display_name)'], ['eq', 'actor_id', 'u2'], ['eq', 'entity', 'leads'], ['eq', 'via_agent', true], ...order],
    ]);
  });
});
