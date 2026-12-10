// Primitives that only display: badges, cards, feedback, loaded, table, stepper, KPI, external link.
// Error boxes are found by their text: the toast area is a second, always present role=alert.

import { useState } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { setMediaQuery } from '@/test/matchMedia.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { Badge, CountBadge, STATUS_TONES, StatusBadge, statusTone } from './Badge.tsx';
import { Card, DefinitionList } from './Card.tsx';
import { PageBody, PageHeader, PageSlotsProvider, RecordLayout, Section } from './Page.tsx';
import { ExternalLink } from './ExternalLink.tsx';
import { EmptyState, ErrorBox, Notice, SkeletonRows } from './Feedback.tsx';
import { KpiTile, ProgressBar } from './Kpi.tsx';
import { Loaded } from './Loaded.tsx';
import { Stepper } from './Stepper.tsx';
import { Table, type Column } from './Table.tsx';

describe('statusTone', () => {
  it('maps every status of the new vocabulary to a tone', () => {
    expect(statusTone('draft', 'pending')).toBe('signal');
    expect(statusTone('draft', 'sent')).toBe('success');
    expect(statusTone('lead', 'lost')).toBe('danger');
    expect(statusTone('meeting', 'cancelled')).toBe('neutral');
    expect(statusTone('lead', 'needs_review')).toBe('signal');
    expect(statusTone('contact', 'suggested')).toBe('agent');
    expect(statusTone('searchSession', 'finished')).toBe('success');
    expect(statusTone('verdict', 'weak')).toBe('signal');
    expect(statusTone('tier', 'A')).toBe('success');
    expect(statusTone('searchTemplate', 'paused')).toBe('neutral');
    expect(Object.keys(STATUS_TONES)).toEqual(['draft', 'meeting', 'lead', 'contact', 'searchSession', 'verdict', 'tier', 'searchTemplate', 'evidenceCheck']);
  });

  it('throws on a status it does not know', () => {
    expect(() => statusTone('lead', 'paused')).toThrow('No tone for lead.paused');
  });
});

describe('badges', () => {
  it('colours by tone and shows an icon with a status, so colour is never the only signal', () => {
    renderWithProviders(<><Badge>Prospect</Badge><StatusBadge tone="danger">Rejected</StatusBadge></>);
    expect(screen.getByText('Prospect')).toHaveClass('bg-sunken');
    const status = screen.getByText('Rejected');
    expect(status).toHaveClass('bg-danger-soft');
    expect(status.querySelector('[data-dot]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows a count, caps it at 99+ and hides zero', () => {
    const { rerender } = renderWithProviders(<CountBadge count={5} label="5 waiting" />);
    expect(screen.getByLabelText('5 waiting')).toHaveTextContent('5');
    rerender(<CountBadge count={120} label="120 waiting" />);
    expect(screen.getByLabelText('120 waiting')).toHaveTextContent('99+');
    rerender(<CountBadge count={0} label="0 waiting" />);
    expect(screen.queryByLabelText('0 waiting')).not.toBeInTheDocument();
  });
});

describe('Card, PageHeader, DefinitionList', () => {
  it('labels the card by its title', () => {
    renderWithProviders(<Card title="Details">Body</Card>);
    expect(screen.getByRole('region', { name: 'Details' })).toHaveClass('border-line');
  });

  it('sets the document title from the page header', () => {
    renderWithProviders(<PageHeader title="Clients" subtitle="All companies" eyebrow="CRM" actions={<button type="button">New</button>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Clients' })).toBeInTheDocument();
    expect(document.title).toBe('Clients · YMT Group');
  });

  it('shows the way back to the list a record belongs to', () => {
    renderWithProviders(<PageHeader title={<em>Negev</em>} documentTitle="Negev" breadcrumb={[{ label: 'Companies', to: '/companies' }]} />);
    expect(screen.getAllByRole('link', { name: 'Companies' }).every((link) => link.getAttribute('href') === '/companies')).toBe(true);
    expect(document.title).toBe('Negev · YMT Group');
  });

  it('puts the title and the actions into the slots of the shell', () => {
    function Shell() {
      const [title, setTitle] = useState<HTMLElement | null>(null);
      const [actions, setActions] = useState<HTMLElement | null>(null);
      return (
        <>
          <div data-testid="title" ref={setTitle} /><div data-testid="actions" ref={setActions} />
          <PageSlotsProvider slots={{ title, actions }}><PageHeader title="Review" actions={<button type="button">Filter</button>} /></PageSlotsProvider>
        </>
      );
    }
    renderWithProviders(<Shell />);
    expect(within(screen.getByTestId('title')).getByRole('heading', { level: 1, name: 'Review' })).toBeInTheDocument();
    expect(within(screen.getByTestId('actions')).getByRole('button', { name: 'Filter' })).toBeInTheDocument();
  });

  it('declares the layout of a page and lays out a record with its rail', () => {
    renderWithProviders(
      <PageBody layout="flush">
        <RecordLayout railLabel="Details" rail={<p>Owner: Shir</p>}>
          <Section title="Activity" badge={<span>3</span>} actions={<button type="button">Show all</button>}>Timeline</Section>
        </RecordLayout>
      </PageBody>,
    );
    expect(screen.getByRole('complementary', { name: 'Details' })).toHaveTextContent('Owner: Shir');
    expect(screen.getByRole('heading', { level: 2, name: 'Activity' }).closest('[data-page]')).toHaveAttribute('data-page', 'flush');
  });

  it('isolates text values and shows a dash for a missing one', () => {
    renderWithProviders(<DefinitionList items={[['Country', 'ישראל'], ['Website', null], ['Employees', 120]]} />);
    expect(screen.getByText('ישראל').tagName).toBe('BDI');
    expect(screen.getByText('Website').nextElementSibling).toHaveTextContent('—');
    expect(screen.getByText('Employees').nextElementSibling).toHaveTextContent('120');
  });
});

describe('feedback', () => {
  it('renders nothing without an error message', () => {
    renderWithProviders(<ErrorBox message={null} onRetry={() => undefined} />);
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('announces an error and offers a retry', async () => {
    const onRetry = vi.fn();
    renderWithProviders(<ErrorBox message="Could not load" onRetry={onRetry} />);
    expect(screen.getByText('Could not load').closest('[role=alert]')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('shows notices, a labelled loading placeholder and an empty state', () => {
    renderWithProviders(
      <>
        <Notice tone="signal">Due tomorrow</Notice>
        <SkeletonRows rows={3} />
        <EmptyState title="No companies yet" action={<button type="button">New company</button>}>Add the first one.</EmptyState>
      </>,
    );
    expect(screen.getByText('Due tomorrow').parentElement).toHaveClass('bg-signal-soft');
    expect(screen.getByRole('status', { name: 'Loading…' }).children).toHaveLength(3);
    expect(screen.getByText('No companies yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New company' })).toBeInTheDocument();
  });
});

describe('Loaded', () => {
  const refetch = vi.fn(() => Promise.reject(new Error('unused')));
  const show = (names: string[]) => <p>{names.join(', ')}</p>;

  it('shows a skeleton until data arrives', () => {
    renderWithProviders(<Loaded query={{ data: undefined, error: null, refetch }}>{show}</Loaded>);
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('shows a custom skeleton when given one', () => {
    renderWithProviders(<Loaded query={{ data: undefined, error: null, refetch }} skeleton={<p>One moment</p>}>{show}</Loaded>);
    expect(screen.getByText('One moment')).toBeInTheDocument();
  });

  it('shows the error with a retry that refetches', async () => {
    renderWithProviders(<Loaded query={{ data: undefined, error: new Error('permission denied'), refetch }}>{show}</Loaded>);
    expect(screen.getByText('permission denied')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('keeps showing the data it has when a later refetch fails', () => {
    renderWithProviders(<Loaded query={{ data: ['Negev', 'Galil'], error: new Error('offline'), refetch }}>{show}</Loaded>);
    expect(screen.getByText('Negev, Galil')).toBeInTheDocument();
    expect(screen.queryByText('offline')).not.toBeInTheDocument();
  });
});

describe('Table', () => {
  interface Row { id: string; name: string; employees: number | null }
  const columns: Column<Row>[] = [
    { key: 'name', label: 'Name' },
    { key: 'employees', label: 'Employees', numeric: true },
    { key: 'link', label: 'Open', render: (row) => <a href={`/companies/${row.id}`}>Open {row.name}</a> },
  ];
  const rows: Row[] = [{ id: 'a', name: 'Negev', employees: 120 }, { id: 'b', name: 'Galil', employees: null }];

  it('renders a captioned, keyboard-scrollable table with a dash for empty cells', () => {
    renderWithProviders(<Table caption="Companies" columns={columns} rows={rows} />);
    expect(screen.getByRole('region', { name: 'Companies' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('table', { name: 'Companies' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Name', 'Employees', 'Open']);
    expect(screen.getByText('Negev').tagName).toBe('BDI');
    expect(screen.getByRole('cell', { name: '120' })).toHaveClass('tabular');
    expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Galil' })).toHaveAttribute('href', '/companies/b');
  });

  it('shows the empty message instead of an empty table', () => {
    renderWithProviders(<Table caption="Companies" columns={columns} rows={[]} empty="No companies match" />);
    expect(screen.getByText('No companies match')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('takes the row key from a function, and refuses rows without a usable key', () => {
    const noIds = [{ name: 'Negev' }];
    const nameColumn: Column<{ name: string }>[] = [{ key: 'name', label: 'Name' }];
    renderWithProviders(<Table caption="Names" columns={nameColumn} rows={noIds} rowKey={(row) => row.name} />);
    expect(screen.getByText('Negev')).toBeInTheDocument();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderWithProviders(<Table caption="Names" columns={nameColumn} rows={noIds} />)).toThrow('no usable key in "id"');
    vi.restoreAllMocks();
  });
});

describe('Stepper', () => {
  it('marks the current step and numbers the ones ahead', () => {
    const steps = ['Research', 'Call', 'Contract'].map((label) => ({ key: label, label }));
    renderWithProviders(<Stepper steps={steps} current={1} label="Deal stages" />);
    const items = screen.getAllByRole('listitem');
    expect(screen.getByRole('list', { name: 'Deal stages' })).toBeInTheDocument();
    expect(items[0]?.querySelector('svg')).not.toBeNull();
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[2]).toHaveTextContent('3');
  });
});

describe('KpiTile and ProgressBar', () => {
  it('shows the number at once when motion is reduced', () => {
    setMediaQuery('(prefers-reduced-motion: reduce)', true);
    renderWithProviders(<KpiTile label="Drafts" value={12} to="/drafts" attention />);
    const tile = screen.getByRole('link', { name: /Drafts/ });
    expect(tile).toHaveAttribute('href', '/drafts');
    expect(tile).toHaveTextContent('12');
    expect(tile).toHaveClass('border-signal-line');
  });

  it('reports progress and never fills past the end', () => {
    renderWithProviders(<><ProgressBar value={5} max={3} label="Follow-ups" /><ProgressBar value={1} max={0} label="Empty" /></>);
    const bar = screen.getByRole('progressbar', { name: 'Follow-ups' });
    expect(bar).toHaveAttribute('aria-valuemax', '3');
    expect(bar.firstElementChild).toHaveStyle({ transform: 'scaleX(1)' });
    expect(screen.getByRole('progressbar', { name: 'Empty' }).firstElementChild).toHaveStyle({ transform: 'scaleX(0)' });
  });
});

describe('ExternalLink', () => {
  it('opens in a new tab without giving the other site access to this one', () => {
    renderWithProviders(<ExternalLink href="https://example.com/a" />);
    const link = screen.getByRole('link', { name: 'https://example.com/a' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('bdi')).toHaveAttribute('dir', 'ltr');
  });
});
