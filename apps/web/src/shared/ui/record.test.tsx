// The pieces of a record page: tracker, next step, timeline, composer, inline editing, properties, avatar, score,
// evidence, agent mark, fields and check list.

import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Send } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { ACTIVITY_CHANNELS } from '@ymt/domain';
import { renderWithProviders } from '@/test/render.tsx';
import { AgentMark } from './AgentMark.tsx';
import { Avatar, initials } from './Avatar.tsx';
import { CheckList } from './CheckList.tsx';
import { Composer } from './Composer.tsx';
import { EvidenceFact, EvidenceList, Quote, SourceLink, sourceHost } from './Evidence.tsx';
import { Checkbox, FieldLabel, Select, TextInput, Textarea } from './Fields.tsx';
import { InlineEdit } from './InlineEdit.tsx';
import { NextStep } from './NextStep.tsx';
import { PropertyList } from './PropertyList.tsx';
import { ScoreParts, ScoreRing, TierBadge } from './Score.tsx';
import { StepTracker, type StepState, type TrackerStep } from './StepTracker.tsx';
import { Timeline, TimelineItem, activityIcon } from './Timeline.tsx';

const STATE_LABELS: Record<StepState, string> = { done: 'Done', current: 'Current step', todo: 'Not reached', skipped: 'Skipped', lost: 'Lost here' };
const STEPS: TrackerStep[] = [
  { key: 'a', label: 'Accepted', state: 'done', detail: '12 Nov' },
  { key: 'b', label: 'Contact found', state: 'skipped' },
  { key: 'c', label: 'Sent', state: 'current', detail: '3 Dec' },
  { key: 'd', label: 'Reply', state: 'lost' },
  { key: 'e', label: 'Meeting', state: 'todo' },
];

describe('StepTracker', () => {
  it('lists the steps as pills, each with its state in words, and marks the current one', () => {
    renderWithProviders(<StepTracker steps={STEPS} label="Lead flow" stateLabels={STATE_LABELS} />);
    const items = within(screen.getByRole('list', { name: 'Lead flow' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['AcceptedDone', 'Contact foundSkipped', 'SentCurrent step', 'ReplyLost here', 'MeetingNot reached']);
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(items[0]?.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows stages with their dates, as buttons when a stage can be chosen', async () => {
    const onStepClick = vi.fn();
    const { rerender } = renderWithProviders(<StepTracker variant="stages" steps={STEPS} label="Deal stages" stateLabels={STATE_LABELS} />);
    expect(screen.getByText('12 Nov')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<StepTracker variant="stages" steps={STEPS} label="Deal stages" stateLabels={STATE_LABELS} onStepClick={onStepClick} />);
    await userEvent.click(screen.getByRole('button', { name: /Meeting/ }));
    expect(onStepClick).toHaveBeenCalledWith('e');
    expect(screen.getAllByRole('listitem')[2]).toHaveAttribute('aria-current', 'step');
  });

  it('brings the current step into view by scrolling its own list only', () => {
    const rect = (left: number, width: number) => () => ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) });
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function box(this: HTMLElement) {
      return (this.getAttribute('aria-current') === 'step' ? rect(400, 100) : rect(0, 300))();
    };
    renderWithProviders(<StepTracker steps={STEPS} label="Lead flow" stateLabels={STATE_LABELS} />);
    expect(screen.getByRole('list', { name: 'Lead flow' }).scrollLeft).toBe(300);
    HTMLElement.prototype.getBoundingClientRect = original;
  });
});

describe('NextStep', () => {
  it('is a section named by its title, with the help line and the actions', () => {
    renderWithProviders(
      <NextStep icon={Send} eyebrow="Next step" title="Approve the draft" action={<button type="button">Open</button>} secondary={<button type="button">Later</button>}>
        It waits for you.
      </NextStep>,
    );
    const section = screen.getByRole('region', { name: 'Approve the draft' });
    expect(within(section).getByRole('heading', { level: 2, name: 'Approve the draft' })).toBeInTheDocument();
    expect(within(section).getByText('Next step')).toBeInTheDocument();
    expect(within(section).getByText('It waits for you.')).toBeInTheDocument();
    expect(within(section).getAllByRole('button').map((button) => button.textContent)).toEqual(['Later', 'Open']);
    expect(section).toHaveClass('bg-primary-soft');
  });

  it.each([['wait', 'bg-sunken'], ['won', 'bg-success-soft'], ['agent', 'bg-agent-soft']] as const)('takes the %s tone', (tone, className) => {
    renderWithProviders(<NextStep tone={tone} icon={Send} eyebrow="Next step" title="Title" />);
    expect(screen.getByRole('region', { name: 'Title' })).toHaveClass(className);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('Timeline', () => {
  it('has an icon for every activity channel of the database', () => {
    for (const channel of ACTIVITY_CHANNELS) expect(activityIcon(channel)).toBeDefined();
  });

  it('lists what happened with who, when and the quoted text', () => {
    renderWithProviders(
      <Timeline label="Activity">
        <TimelineItem kind="whatsapp" title="WhatsApp message" actor="Dana" time="4 Dec" body="נדבר ביום חמישי?">Inbound</TimelineItem>
        <TimelineItem kind="agent" title="Found by the agent" time="28 Nov" />
        <TimelineItem kind="step" title="Moved to Sent" time="1 Dec" />
      </Timeline>,
    );
    const items = within(screen.getByRole('list', { name: 'Activity' })).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    const first = items[0] as HTMLElement;
    expect(within(first).getByText('Dana').tagName).toBe('BDI');
    expect(within(first).getByText('4 Dec')).toBeInTheDocument();
    expect(within(first).getByText('Inbound')).toBeInTheDocument();
    expect(within(first).getByText('נדבר ביום חמישי?')).toHaveAttribute('dir', 'auto');
    expect(items[1]?.firstElementChild).toHaveClass('bg-agent-soft');
    expect(items[2]?.firstElementChild).toHaveClass('bg-surface');
  });
});

describe('Composer', () => {
  const MODES = [{ key: 'note', label: 'Note' }, { key: 'call', label: 'Call', icon: Send }] as const;

  function Harness({ onSubmit, busy = false }: { onSubmit: (mode: string, text: string) => void; busy?: boolean }) {
    const [mode, setMode] = useState<'note' | 'call'>('note');
    const [value, setValue] = useState('');
    return (
      <>
        <Composer modes={MODES} mode={mode} onModeChange={setMode} value={value} onChange={setValue} placeholder="Write…" onSubmit={() => onSubmit(mode, value)} submitLabel="Save" busy={busy} label="Add to the timeline" chips={<span>Dana</span>} />
        <button type="button">Elsewhere</button>
      </>
    );
  }

  it('is one line until focused, then offers the modes and saves with the button', async () => {
    const onSubmit = vi.fn();
    renderWithProviders(<Harness onSubmit={onSubmit} />);
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Add to the timeline' });
    expect(field).toHaveAttribute('dir', 'auto');
    await userEvent.click(field);
    expect(screen.getByRole('radio', { name: 'Note' })).toBeChecked();
    expect(screen.getByText('Dana')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Call' }));
    expect(screen.getByRole('radio', { name: 'Call' })).toBeChecked();
    await userEvent.type(field, 'Spoke to Dana');
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    expect(onSubmit).toHaveBeenCalledWith('call', 'Spoke to Dana');
  });

  it('saves on Ctrl+Enter, but not while empty', async () => {
    const onSubmit = vi.fn();
    renderWithProviders(<Harness onSubmit={onSubmit} />);
    const field = screen.getByRole('textbox');
    await userEvent.click(field);
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.type(field, 'A note');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onSubmit).toHaveBeenCalledWith('note', 'A note');
  });

  it('collapses again when left empty, and stays open with text', async () => {
    renderWithProviders(<Harness onSubmit={vi.fn()} />);
    const field = screen.getByRole('textbox');
    await userEvent.click(field);
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    await userEvent.type(field, 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
  });

  it('does not save twice while busy', async () => {
    const onSubmit = vi.fn();
    renderWithProviders(<Harness onSubmit={onSubmit} busy />);
    await userEvent.type(screen.getByRole('textbox'), 'A note');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Save/ })).toHaveAttribute('aria-busy', 'true');
  });
});

describe('InlineEdit', () => {
  it('turns into a field on click and saves on Enter', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    renderWithProviders(<InlineEdit value="Negev" label="Name" placeholder="Add" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    const field = screen.getByRole('textbox', { name: 'Name' });
    expect(field).toHaveFocus();
    expect(field).toHaveValue('Negev');
    await userEvent.clear(field);
    await userEvent.type(field, ' Galil {Enter}');
    expect(onSave).toHaveBeenCalledWith('Galil');
    await waitFor(() => expect(screen.getByRole('button', { name: /^Name/ })).toBeEnabled());
  });

  it('opens from the keyboard, saves on leaving the field and stores empty text as nothing', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    renderWithProviders(<><InlineEdit value="Negev" label="Name" placeholder="Add" onSave={onSave} /><button type="button">Elsewhere</button></>);
    screen.getByRole('button', { name: /^Name/ }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('cancels on Escape and does not save an unchanged value', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    renderWithProviders(<InlineEdit value="Negev" label="Name" placeholder="Add" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    await userEvent.type(screen.getByRole('textbox'), 'xyz{Escape}');
    expect(screen.getByRole('button', { name: /^Name/ })).toHaveTextContent('Negev');
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    await userEvent.keyboard('{Enter}');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('a title is one line, but one stored with several keeps them', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    const { rerender } = renderWithProviders(<InlineEdit type="title" value="Negev" label="Name" placeholder="Add" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    await userEvent.click(screen.getByRole('textbox'));
    await userEvent.paste('\nWater');
    await userEvent.keyboard('{Enter}');
    expect(onSave).toHaveBeenLastCalledWith('Negev Water');
    rerender(<InlineEdit key="long" type="title" value={'A distributor\nin India'} label="Name" placeholder="Add" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    await userEvent.type(screen.getByRole('textbox'), '!{Enter}');
    expect(onSave).toHaveBeenLastCalledWith('A distributor\nin India!');
  });

  it('shows a spinner while saving, and after a refused save the old value with the reason', async () => {
    let refuse: (error: unknown) => void = () => undefined;
    const onSave = vi.fn(() => new Promise((_resolve, reject) => { refuse = reject; }));
    const onError = vi.fn();
    renderWithProviders(<InlineEdit value="Negev" label="Name" placeholder="Add" onSave={onSave} onError={onError} />);
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    await userEvent.type(screen.getByRole('textbox'), '!{Enter}');
    expect(screen.getByRole('button', { name: /^Name/ })).toHaveAttribute('aria-busy', 'true');
    refuse(new Error('permission denied'));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('permission denied'));
    expect(screen.getByRole('button', { name: /^Name/ })).toHaveTextContent('Negev');
    refuse = () => undefined;
  });

  it('reports a refusal that is not an Error as text', async () => {
    const onError = vi.fn();
    renderWithProviders(<InlineEdit value={null} label="Name" placeholder="Add" onSave={() => Promise.reject('refused')} onError={onError} />);
    await userEvent.click(screen.getByRole('button', { name: /^Name/ }));
    await userEvent.type(screen.getByRole('textbox'), 'x{Enter}');
    await waitFor(() => expect(onError).toHaveBeenCalledWith('refused'));
  });

  it('shows the placeholder when empty, a dash when read-only, and a custom display', () => {
    renderWithProviders(
      <>
        <InlineEdit value={null} label="Phone" placeholder="Add" onSave={() => Promise.resolve()} />
        <InlineEdit value={null} label="Fax" placeholder="Add" readOnly onSave={() => Promise.resolve()} />
        <InlineEdit value="Fixed" label="Origin" placeholder="Add" readOnly onSave={() => Promise.resolve()} />
        <InlineEdit value="2026-12-14" label="Due" placeholder="Add" display={(value) => `on ${value}`} onSave={() => Promise.resolve()} />
      </>,
    );
    expect(screen.getByRole('button', { name: /^Phone/ })).toHaveTextContent('Add');
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Fixed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Origin' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Due/ })).toHaveTextContent('on 2026-12-14');
    // The name says the field and then what is shown, so the visible text is part of it (WCAG 2.5.3).
    expect(screen.getByRole('button', { name: 'Due on 2026-12-14' })).toBeInTheDocument();
  });

  it('edits a choice with a select and shows the chosen label', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    const options = [{ value: 'india', label: 'India' }, { value: 'japan', label: 'Japan' }];
    renderWithProviders(<><InlineEdit value="india" label="Market" type="select" options={options} placeholder="Add" onSave={onSave} /><button type="button">Elsewhere</button></>);
    expect(screen.getByRole('button', { name: /^Market/ })).toHaveTextContent('India');
    await userEvent.click(screen.getByRole('button', { name: /^Market/ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Market' }), 'japan');
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onSave).toHaveBeenCalledWith('japan');
  });

  it('keeps Enter for new lines in long text and saves on Ctrl+Enter; addresses are left to right', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    renderWithProviders(
      <>
        <InlineEdit value="One" label="Summary" type="textarea" placeholder="Add" onSave={onSave} />
        <InlineEdit value="dana@example.com" label="E-mail" type="email" placeholder="Add" onSave={onSave} />
      </>,
    );
    expect(screen.getByText('dana@example.com')).toHaveAttribute('dir', 'ltr');
    await userEvent.click(screen.getByRole('button', { name: /^Summary/ }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Summary' }), '{Enter}Two');
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(onSave).toHaveBeenCalledWith('One\nTwo');
    await userEvent.click(screen.getByRole('button', { name: /^E-mail/ }));
    expect(screen.getByRole('textbox', { name: 'E-mail' })).toHaveAttribute('dir', 'ltr');
  });
});

describe('PropertyList', () => {
  it('isolates text values, shows a dash for a missing one and takes any node', () => {
    renderWithProviders(
      <PropertyList items={[
        { key: 'country', label: 'Country', value: 'ישראל' },
        { key: 'site', label: 'Website', value: null },
        { key: 'employees', label: 'Employees', value: 120 },
        { key: 'name', label: 'Name', value: <InlineEdit value="Negev" label="Name" placeholder="Add" onSave={() => Promise.resolve()} /> },
      ]} />,
    );
    expect(screen.getByText('ישראל').tagName).toBe('BDI');
    expect(screen.getByText('Website').nextElementSibling).toHaveTextContent('—');
    expect(screen.getByText('Employees').nextElementSibling).toHaveTextContent('120');
    expect(screen.getAllByRole('term')).toHaveLength(4);
    expect(screen.getByRole('button', { name: /^Name/ })).toBeInTheDocument();
  });
});

describe('Avatar', () => {
  it('takes the first letters of the first two words, in any script', () => {
    expect(initials('Dana Levi')).toBe('DL');
    expect(initials('  negev foods ltd ')).toBe('NF');
    expect(initials('שיר כהן')).toBe('שכ');
    expect(initials('Shir')).toBe('S');
    expect(initials('')).toBe('');
  });

  it('is decorative unless labelled, square for a company and a sparkle for an agent', () => {
    const { container } = renderWithProviders(
      <>
        <Avatar name="Dana Levi" />
        <Avatar name="Dana Levi" label="Dana Levi" size={40} />
        <Avatar name="Negev Foods" shape="company" label="Negev Foods" />
        <Avatar name="Agent" agent label="Agent" size={32} />
      </>,
    );
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('DL');
    expect(screen.getByRole('img', { name: 'Dana Levi' })).toHaveClass('h-10');
    expect(screen.getByRole('img', { name: 'Negev Foods' })).toHaveClass('rounded-tile');
    const agent = screen.getByRole('img', { name: 'Agent' });
    expect(agent).toHaveClass('bg-agent-soft');
    expect(agent.querySelector('svg')).not.toBeNull();
    expect(agent).toHaveTextContent('');
  });
});

describe('Score', () => {
  it('draws the score as a ring and keeps it between 0 and 100', () => {
    renderWithProviders(<><ScoreRing score={82.4} label="Score 82" /><ScoreRing score={140} size={36} label="Too high" /><ScoreRing score={-5} label="Too low" /></>);
    const ring = screen.getByRole('img', { name: 'Score 82' });
    expect(ring).toHaveTextContent('82');
    expect(ring.style.getPropertyValue('--p')).toBe('82');
    expect(screen.getByRole('img', { name: 'Too high' })).toHaveTextContent('100');
    expect(screen.getByRole('img', { name: 'Too high' })).toHaveClass('h-9');
    expect(screen.getByRole('img', { name: 'Too low' })).toHaveTextContent('0');
  });

  it('colours the tier letter', () => {
    renderWithProviders(<><TierBadge tier="A" label="Tier A" /><TierBadge tier="B" label="Tier B" /><TierBadge tier="C" label="Tier C" /></>);
    expect(screen.getByRole('img', { name: 'Tier A' })).toHaveClass('bg-success-soft');
    expect(screen.getByRole('img', { name: 'Tier B' })).toHaveClass('bg-primary-soft');
    expect(screen.getByRole('img', { name: 'Tier C' })).toHaveTextContent('C');
  });

  it('shows each part as points of its maximum', () => {
    renderWithProviders(<ScoreParts parts={[{ key: 'a', label: 'Subsector fit', points: 15, max: 30 }, { key: 'b', label: 'Evidence', points: 3, max: 0 }]} />);
    const bar = screen.getByRole('progressbar', { name: 'Subsector fit' });
    expect(bar).toHaveAttribute('aria-valuenow', '15');
    expect(bar).toHaveAttribute('aria-valuemax', '30');
    expect(bar.firstElementChild).toHaveStyle({ transform: 'scaleX(0.5)' });
    expect(screen.getByText('15/30')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Evidence' }).firstElementChild).toHaveStyle({ transform: 'scaleX(0)' });
  });
});

describe('Evidence', () => {
  it('reads the host of a source and leaves an unreadable address as given', () => {
    expect(sourceHost('https://www.negev-foods.example/news/india')).toBe('negev-foods.example');
    expect(sourceHost('https://jobs.example.com:8443/x')).toBe('jobs.example.com:8443');
    expect(sourceHost('not an address')).toBe('not an address');
  });

  it('links to the source in a new tab, showing its host left to right', () => {
    renderWithProviders(<><SourceLink href="https://www.negev-foods.example/news" /><SourceLink href="https://example.com/a">Annual report</SourceLink></>);
    const link = screen.getByRole('link', { name: 'negev-foods.example' });
    expect(link).toHaveAttribute('href', 'https://www.negev-foods.example/news');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('dir', 'ltr');
    expect(screen.getByRole('link', { name: 'Annual report' })).toBeInTheDocument();
  });

  it('quotes a sentence in its own direction, with its source', () => {
    renderWithProviders(<Quote source={<SourceLink href="https://example.com/a" />}>אנחנו מחפשים מפיץ</Quote>);
    expect(screen.getByText('אנחנו מחפשים מפיץ')).toHaveAttribute('dir', 'auto');
    expect(screen.getByText('אנחנו מחפשים מפיץ').tagName).toBe('BLOCKQUOTE');
    expect(screen.getByRole('link', { name: 'example.com' })).toBeInTheDocument();
  });

  it('lists facts with their source and check, and a dash for a missing value', () => {
    renderWithProviders(
      <EvidenceList>
        <EvidenceFact label="Initiative" value="Distributor search" source="https://example.com/news" check={<span>Confirmed</span>} />
        <EvidenceFact label="Revenue" value={null} />
        <EvidenceFact label="Markets" value={<em>India</em>} />
      </EvidenceList>,
    );
    expect(screen.getByText('Distributor search').tagName).toBe('BDI');
    const fact = screen.getByText('Initiative').nextElementSibling as HTMLElement;
    expect(within(fact).getByRole('link', { name: 'example.com' })).toBeInTheDocument();
    expect(within(fact).getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Revenue').nextElementSibling).toHaveTextContent('—');
    expect(screen.getByText('India').tagName).toBe('EM');
  });
});

describe('AgentMark', () => {
  it('is a violet badge with the sparkle', () => {
    renderWithProviders(<AgentMark>Agent draft</AgentMark>);
    const mark = screen.getByText('Agent draft');
    expect(mark).toHaveClass('bg-agent-soft');
    expect(mark.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Fields', () => {
  it('marks an invalid field and passes native props through', async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <>
        <TextInput aria-label="Name" invalid onChange={onChange} />
        <Select aria-label="Market" defaultValue="japan"><option value="india">India</option><option value="japan">Japan</option></Select>
        <Textarea aria-label="Note" defaultValue="Hello" />
        <Checkbox aria-label="Mine only" defaultChecked />
        <TextInput aria-label="Locked" disabled />
      </>,
    );
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveClass('border-danger-fg');
    expect(name).toHaveAttribute('type', 'text');
    await userEvent.type(name, 'N');
    expect(onChange).toHaveBeenCalledOnce();
    expect(screen.getByRole('combobox', { name: 'Market' })).toHaveValue('japan');
    expect(screen.getByRole('combobox', { name: 'Market' })).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveAttribute('dir', 'auto');
    expect(screen.getByRole('checkbox', { name: 'Mine only' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Locked' })).toBeDisabled();
  });

  it('labels a field and describes it with its hint, or with its error instead', () => {
    renderWithProviders(
      <>
        <FieldLabel label="Company name" htmlFor="name" required requiredLabel="required" hint="As on its site."><TextInput id="name" aria-describedby="name-hint" /></FieldLabel>
        <FieldLabel label="E-mail" htmlFor="email" hint="Work address." error="Not an e-mail address." describedById="email-error"><TextInput id="email" invalid aria-describedby="email-error" /></FieldLabel>
        <FieldLabel label="Phone" htmlFor="phone"><TextInput id="phone" /></FieldLabel>
      </>,
    );
    expect(screen.getByRole('textbox', { name: /Company name/ })).toHaveAccessibleDescription('As on its site.');
    expect(screen.getByText('(required)')).toHaveClass('sr-only');
    expect(screen.getByRole('textbox', { name: 'E-mail' })).toHaveAccessibleDescription('Not an e-mail address.');
    expect(screen.queryByText('Work address.')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Phone' })).toBeInTheDocument();
  });
});

describe('CheckList', () => {
  it('says in words which checks passed and which failed', () => {
    renderWithProviders(
      <CheckList
        label="Checks before sending"
        passedLabel="Passed"
        failedLabel="Failed"
        items={[{ key: 'a', label: 'Not on the do-not-contact list', passed: true }, { key: 'b', label: 'Within the weekly limit', passed: false, detail: '3 of 3 sent' }]}
      />,
    );
    const items = within(screen.getByRole('list', { name: 'Checks before sending' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Passed: Not on the do-not-contact list');
    expect(items[0]).toHaveAttribute('data-passed', 'true');
    expect(items[1]).toHaveTextContent('Failed: Within the weekly limit3 of 3 sent');
    expect(items[1]?.querySelector('svg')).toHaveClass('text-danger-fg');
  });
});
