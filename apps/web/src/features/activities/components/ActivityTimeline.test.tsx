import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render.tsx';
import type { TimelineEntry } from '../api.ts';
import { ActivityTimeline, parseSystemNote } from './ActivityTimeline.tsx';

const entry = (id: number, channel: string, direction: string, summary: string): TimelineEntry => ({
  id, company_id: 7, lead_id: null, contact_id: null, channel, direction, summary, occurred_at: '2026-12-03T09:00:00+00:00', created_at: '2026-12-03T09:00:00+00:00',
  user_id: 'u1', via_agent: false, contact: null, user: { id: 'u1', display_name: 'Shir' },
});

describe('parseSystemNote', () => {
  it('reads the notes the database writes and leaves a person\'s notes alone', () => {
    expect(parseSystemNote(entry(1, 'note', 'internal', 'stage: call → meeting'))).toEqual({ kind: 'stage', from: 'call', to: 'meeting' });
    expect(parseSystemNote(entry(2, 'note', 'internal', 'Closed: lost (no_answer) – three tries'))).toEqual({ kind: 'closed', outcome: 'lost', reason: 'no_answer', note: 'three tries' });
    expect(parseSystemNote(entry(3, 'note', 'internal', 'Closed: won'))).toEqual({ kind: 'closed', outcome: 'won', reason: null, note: null });
    expect(parseSystemNote(entry(4, 'note', 'internal', 'Reopened'))).toEqual({ kind: 'reopened' });
    expect(parseSystemNote(entry(5, 'note', 'internal', 'Closed the loop with Noa'))).toBeNull();
    expect(parseSystemNote(entry(6, 'phone', 'outbound', 'Reopened'))).toBeNull();
  });
});

describe('ActivityTimeline', () => {
  it('shows every channel with its own words, WhatsApp included, and the closing in words', () => {
    renderWithProviders(
      <ActivityTimeline label="Timeline" entries={[
        entry(1, 'whatsapp', 'outbound', 'Sent the brochure'), entry(2, 'linkedin', 'inbound', 'Accepted the invitation'), entry(3, 'note', 'internal', 'A plain note'),
        entry(4, 'note', 'internal', 'Closed: lost (not_interested) – no budget'), entry(5, 'note', 'internal', 'Reopened'), { ...entry(6, 'email', 'outbound', 'Intro'), via_agent: true },
        entry(7, 'note', 'internal', 'stage: approach → quote'), entry(8, 'note', 'internal', 'stage: research → proposal'), entry(9, 'note', 'internal', 'stage: x → y'),
      ]} />,
    );
    expect(screen.getByText('Stage moved to Quote')).toBeInTheDocument();
    expect(screen.getByText('Stage moved to Proposal')).toBeInTheDocument();
    expect(screen.getByText('Stage moved to y')).toBeInTheDocument();
    expect(screen.getByText('WhatsApp · Outgoing')).toBeInTheDocument();
    expect(screen.getByText('LinkedIn · Incoming')).toBeInTheDocument();
    expect(screen.getByText('Note')).toBeInTheDocument();
    expect(screen.getByText('Closed without a deal: Not interested')).toBeInTheDocument();
    expect(screen.getByText('no budget')).toBeInTheDocument();
    expect(screen.getByText('Reopened')).toBeInTheDocument();
    expect(screen.getByText('By an agent')).toBeInTheDocument();
  });

  it('says so when nothing happened yet, in Hebrew too', () => {
    renderWithProviders(<ActivityTimeline label="ציר זמן" entries={[]} />, { language: 'he' });
    expect(screen.getByText(/^שיחות, הודעות, פגישות/)).toBeInTheDocument();
  });
});
