// List and queue primitives: DataTable, filters, Menu, SegmentedControl, SplitView (queue, decision bar), SidePanel, Board.

import { useState } from 'react';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { setMediaQuery } from '@/test/matchMedia.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { Board, BoardCard, BoardColumn } from './Board.tsx';
import { DataTable, type DataColumn } from './DataTable.tsx';
import { FilterBar, FilterChip, SearchField } from './Filters.tsx';
import { Menu } from './Menu.tsx';
import { SegmentedControl } from './SegmentedControl.tsx';
import { SidePanel } from './SidePanel.tsx';
import { DecisionBar, QueueItem, QueueList, SplitView } from './SplitView.tsx';

interface Row { id: string; name: string; step: string; score: number | null }
const ROWS: Row[] = [
  { id: 'a', name: 'Negev', step: 'Outreach', score: 82 },
  { id: 'b', name: 'Galil', step: 'Outreach', score: null },
  { id: 'c', name: 'Carmel', step: 'Meeting', score: 61 },
];
const COLUMNS: DataColumn<Row>[] = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'step', label: 'Step', priority: 2, render: (row) => <em>{row.step}</em> },
  { key: 'score', label: 'Score', numeric: true, sortable: true },
];

describe('DataTable', () => {
  it('renders a captioned table, isolates text and shows a dash for an empty cell', () => {
    renderWithProviders(<DataTable caption="Leads" columns={COLUMNS} rows={ROWS} />);
    expect(screen.getByRole('table', { name: 'Leads' })).toBeInTheDocument();
    expect(screen.getByText('Negev').tagName).toBe('BDI');
    expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '82' })).toHaveClass('tabular');
    expect(screen.getByRole('columnheader', { name: 'Step' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')[1]).not.toHaveAttribute('tabindex');
  });

  it('reports the sort order and asks the owner to sort', async () => {
    const onSort = vi.fn();
    renderWithProviders(<DataTable caption="Leads" columns={COLUMNS} rows={ROWS} sort={{ key: 'score', direction: 'desc' }} onSort={onSort} />);
    expect(screen.getByRole('columnheader', { name: 'Score' })).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'none');
    expect(screen.getByRole('columnheader', { name: 'Step' })).not.toHaveAttribute('aria-sort');
    await userEvent.click(screen.getByRole('button', { name: 'Name' }));
    expect(onSort).toHaveBeenCalledWith('name');
  });

  it('opens a row by click or Enter and moves between rows with arrows and J / K', async () => {
    const onRowClick = vi.fn();
    renderWithProviders(<DataTable caption="Leads" columns={COLUMNS} rows={ROWS} selectedKey="b" onRowClick={onRowClick} />);
    const [, first, second, third] = screen.getAllByRole('row');
    expect(second).toHaveAttribute('aria-selected', 'true');
    expect(second).toHaveAttribute('tabindex', '0');
    expect(first).toHaveAttribute('tabindex', '-1');
    second?.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(third).toHaveFocus();
    expect(third).toHaveAttribute('tabindex', '0');
    await userEvent.keyboard('kk');
    expect(first).toHaveFocus();
    await userEvent.keyboard('j{Enter}');
    expect(onRowClick).toHaveBeenLastCalledWith(ROWS[1]);
    await userEvent.click(screen.getByText('Carmel'));
    expect(onRowClick).toHaveBeenLastCalledWith(ROWS[2]);
  });

  it('groups rows under collapsible group rows', async () => {
    renderWithProviders(<DataTable caption="Leads" columns={COLUMNS} rows={ROWS} groupBy={(row) => row.step} groupLabel={(group, rows) => `${group} (${rows.length})`} />);
    const outreach = screen.getByRole('button', { name: 'Outreach (2)' });
    expect(outreach).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(outreach);
    expect(outreach).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Negev')).not.toBeInTheDocument();
    expect(screen.getByText('Carmel')).toBeInTheDocument();
    await userEvent.click(outreach);
    expect(screen.getByText('Negev')).toBeInTheDocument();
  });

  it('on a phone leaves out the lesser columns and the row actions', () => {
    renderWithProviders(<DataTable caption="Leads" columns={COLUMNS} rows={ROWS} actionsLabel="Actions" rowActions={() => <button type="button">Edit</button>} />);
    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
    act(() => setMediaQuery('(max-width: 767px)', true));
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Name', 'Score']);
    expect(screen.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument();
  });

  it('shows row actions without opening the row, and keeps their keys to themselves', async () => {
    const onRowClick = vi.fn();
    const onEdit = vi.fn();
    renderWithProviders(
      <DataTable
        caption="Leads" columns={COLUMNS} rows={ROWS} onRowClick={onRowClick} actionsLabel="Actions"
        rowActions={(row) => <button type="button" onClick={(event) => { event.stopPropagation(); onEdit(row.id); }}>Edit {row.name}</button>}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    const edit = screen.getByRole('button', { name: /^Edit Galil/ });
    await userEvent.click(edit);
    expect(onEdit).toHaveBeenCalledWith('b');
    edit.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(edit).toHaveFocus();
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('shows skeleton rows, an empty message or an error with a retry', async () => {
    const onRetry = vi.fn();
    const { rerender } = renderWithProviders(<DataTable caption="Leads" columns={COLUMNS} rows={[]} loading />);
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Loading…')).toHaveAttribute('role', 'status');
    expect(document.querySelectorAll('tr[data-skeleton]')).toHaveLength(8);
    rerender(<DataTable caption="Leads" columns={COLUMNS} rows={[]} empty="No leads match" />);
    expect(screen.getByText('No leads match')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    rerender(<DataTable caption="Leads" columns={COLUMNS} rows={[]} empty={<p>Nothing here</p>} />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    rerender(<DataTable caption="Leads" columns={COLUMNS} rows={ROWS} error="permission denied" onRetry={onRetry} />);
    expect(screen.getByText('permission denied')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('takes the row key from a function and refuses rows without a usable key', () => {
    const nameColumn: DataColumn<{ name: string }>[] = [{ key: 'name', label: 'Name' }];
    renderWithProviders(<DataTable caption="Names" columns={nameColumn} rows={[{ name: 'Negev' }]} rowKey={(row) => row.name} />);
    expect(screen.getByText('Negev')).toBeInTheDocument();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderWithProviders(<DataTable caption="Names" columns={nameColumn} rows={[{ name: 'Negev' }]} />)).toThrow('no usable key in "id"');
    vi.restoreAllMocks();
  });
});

describe('Menu', () => {
  const setup = () => {
    const onSelect = vi.fn();
    const items = [
      { key: 'edit', label: 'Edit', onSelect: () => onSelect('edit') },
      { key: 'archive', label: 'Archive', disabled: true, onSelect: () => onSelect('archive') },
      { key: 'delete', label: 'Delete', danger: true, onSelect: () => onSelect('delete') },
      { key: 'duplicate', label: 'Duplicate', onSelect: () => onSelect('duplicate') },
    ];
    renderWithProviders(<><Menu label="More" items={items} align="end" /><button type="button">Outside</button></>);
    return { onSelect, trigger: screen.getByRole('button', { name: 'More' }) };
  };

  it('opens on a click, focuses the first choice and moves with arrows, Home and End, skipping disabled choices', async () => {
    const { trigger } = setup();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'More' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveFocus();
  });

  it('finds a choice by typing, runs it and returns focus to the trigger', async () => {
    const { onSelect, trigger } = setup();
    trigger.focus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('du');
    expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('duplicate');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('ignores a disabled choice and closes on Escape, Tab or a click outside', async () => {
    const { onSelect, trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.click(trigger);
    await userEvent.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('filters', () => {
  it('types into the search field', async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterBar end={<button type="button">Columns</button>}><SearchField label="Search companies" value="" onChange={onChange} /></FilterBar>);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search companies' }), 'n');
    expect(onChange).toHaveBeenCalledWith('n');
    expect(screen.getByRole('button', { name: 'Columns' })).toBeInTheDocument();
  });

  it('scrolls sideways on a phone, or wraps when asked to', () => {
    const { rerender } = renderWithProviders(<FilterBar end={<b>Views</b>}><span>One</span></FilterBar>);
    // The filters and the view controls are two rows, each scrolling on its own.
    expect(screen.getByText('One').parentElement).toHaveClass('max-md:overflow-x-auto');
    expect(screen.getByText('Views').parentElement).toHaveClass('max-md:overflow-x-auto');
    rerender(<FilterBar wrap end={<b>Views</b>}><span>One</span></FilterBar>);
    expect(screen.getByText('One').parentElement).toHaveClass('flex-wrap');
    expect(screen.getByText('Views').parentElement).not.toHaveClass('max-md:overflow-x-auto');
  });

  it('a chip is dashed until set, picks a value from its menu and clears', async () => {
    function Chip() {
      const [market, setMarket] = useState<string | undefined>();
      return (
        <FilterChip
          label="Market" value={market} options={[{ key: 'India', label: 'India' }, { key: 'Japan', label: 'Japan' }]}
          onSelect={setMarket} onClear={() => setMarket(undefined)} clearLabel="Clear market"
        />
      );
    }
    renderWithProviders(<Chip />);
    const chip = screen.getByRole('button', { name: 'Market' });
    expect(chip).toHaveClass('border-dashed');
    expect(screen.queryByRole('button', { name: 'Clear market' })).not.toBeInTheDocument();
    await userEvent.click(chip);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Japan' }));
    expect(screen.getByRole('button', { name: /^Market:\s*Japan$/ })).toHaveClass('bg-primary-soft');
    await userEvent.click(screen.getByRole('button', { name: 'Clear market' }));
    expect(screen.getByRole('button', { name: 'Market' })).toHaveClass('border-dashed');
  });

  it('a chip without options is a plain button', async () => {
    const onClick = vi.fn();
    renderWithProviders(<FilterChip label="Owner" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Owner' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('SegmentedControl', () => {
  function Views({ language }: { language?: string }) {
    const [view, setView] = useState('table');
    return (
      <>
        <SegmentedControl label="View" value={view} onChange={setView} options={[{ key: 'table', label: 'Table' }, { key: 'board', label: 'Board', count: 4 }, { key: 'map', label: 'Map' }]} />
        <output>{language}{view}</output>
      </>
    );
  }

  it('is a radio group with one tab stop; arrows, Home and End move the choice', async () => {
    renderWithProviders(<Views />);
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeInTheDocument();
    const table = screen.getByRole('radio', { name: 'Table' });
    expect(table).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Board/ })).toHaveAttribute('tabindex', '-1');
    table.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: /^Board/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Board/ })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('radio', { name: 'Map' })).toBeChecked();
    await userEvent.keyboard('{ArrowRight}');
    expect(table).toBeChecked();
    await userEvent.keyboard('{ArrowLeft}{Home}');
    expect(table).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Map' }));
    expect(document.querySelector('output')).toHaveTextContent('map');
  });

  it('mirrors the arrow keys in Hebrew', async () => {
    renderWithProviders(<Views />, { language: 'he' });
    screen.getByRole('radio', { name: 'Table' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: /^Board/ })).toBeChecked();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Table' })).toBeChecked();
  });

  it('gives the first segment the tab stop when the value matches none', () => {
    renderWithProviders(<SegmentedControl label="View" value="gone" onChange={() => undefined} options={[{ key: 'table', label: 'Table' }, { key: 'board', label: 'Board' }]} />);
    expect(screen.getByRole('radio', { name: 'Table' })).toHaveAttribute('tabindex', '0');
  });
});

describe('SplitView, QueueList and DecisionBar', () => {
  function Queue({ onBack }: { onBack?: () => void }) {
    const [selected, setSelected] = useState<string | null>('a');
    return (
      <SplitView
        detailOpen={selected === 'c'}
        onBack={onBack}
        backLabel="Back to the list"
        master={(
          <QueueList label="To review" selectedKey={selected} onSelect={setSelected}>
            <QueueItem itemKey="a" title="Negev" summary="Looking for a distributor" meta={<span>India</span>} end={<span>82</span>} />
            <QueueItem itemKey="b" title="Galil" unread />
            <QueueItem itemKey="c" title="Carmel" />
          </QueueList>
        )}
        detail={<DecisionBar label="Decide" hint={<span>J K to move</span>}><button type="button">Accept</button></DecisionBar>}
      />
    );
  }

  it('is a listbox whose selection moves with arrows, J / K, Home and End, or a click', async () => {
    renderWithProviders(<Queue />);
    const list = screen.getByRole('listbox', { name: 'To review' });
    const selected = () => screen.getByRole('option', { selected: true });
    expect(selected()).toHaveTextContent('Negev');
    expect(list).toHaveAttribute('aria-activedescendant', selected().id);
    expect(screen.getByText('Galil')).toHaveClass('font-bold');
    list.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(selected()).toHaveTextContent('Galil');
    await userEvent.keyboard('k{ArrowUp}');
    expect(selected()).toHaveTextContent('Negev');
    await userEvent.keyboard('{End}');
    expect(selected()).toHaveTextContent('Carmel');
    await userEvent.keyboard('j{Home}');
    expect(selected()).toHaveTextContent('Negev');
    await userEvent.keyboard('x');
    expect(selected()).toHaveTextContent('Negev');
    await userEvent.click(screen.getByText('Galil'));
    expect(selected()).toHaveTextContent('Galil');
    expect(list).toHaveAttribute('aria-activedescendant', selected().id);
  });

  it('on a phone shows the detail instead of the list, with a back link', async () => {
    const onBack = vi.fn();
    renderWithProviders(<Queue onBack={onBack} />);
    const master = document.querySelector('[data-pane="master"]');
    const detail = document.querySelector('[data-pane="detail"]');
    expect(master).not.toHaveClass('max-md:hidden');
    expect(detail).toHaveClass('max-md:hidden');
    await userEvent.click(screen.getByText('Carmel'));
    expect(master).toHaveClass('max-md:hidden');
    expect(detail).not.toHaveClass('max-md:hidden');
    await userEvent.click(screen.getByRole('button', { name: 'Back to the list' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('names the decision bar and keeps the hint apart from the buttons', () => {
    renderWithProviders(<Queue />);
    const bar = screen.getByRole('toolbar', { name: 'Decide' });
    expect(within(bar).getByRole('button', { name: 'Accept' })).toBeInTheDocument();
    expect(within(bar).getByText('J K to move').parentElement).toHaveAttribute('data-hint');
  });

  it('refuses a queue item outside a list', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderWithProviders(<QueueItem itemKey="a" title="Negev" />)).toThrow('inside QueueList');
    vi.restoreAllMocks();
  });
});

describe('SidePanel', () => {
  function Demo({ onClosed }: { onClosed?: () => void }) {
    const [open, setOpen] = useState(false);
    const close = () => { setOpen(false); onClosed?.(); };
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Quick view</button>
        <input aria-label="Filter" />
        <SidePanel open={open} onClose={close} title="Negev" footer={<button type="button">Approve</button>} actions={<button type="button">Open page</button>}>
          <p>Next step</p>
        </SidePanel>
      </>
    );
  }

  it('takes focus when it opens and gives it back on Escape', async () => {
    renderWithProviders(<Demo />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    const opener = screen.getByRole('button', { name: 'Quick view' });
    await userEvent.click(opener);
    const panel = screen.getByRole('complementary', { name: 'Negev' });
    expect(panel).toHaveFocus();
    expect(within(panel).getByRole('heading', { name: 'Negev' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Open page' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('closes from its button, and leaves Escape alone while the list behind is in use', async () => {
    const onClosed = vi.fn();
    renderWithProviders(<Demo onClosed={onClosed} />);
    await userEvent.click(screen.getByRole('button', { name: 'Quick view' }));
    await userEvent.click(screen.getByRole('textbox', { name: 'Filter' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('complementary')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClosed).toHaveBeenCalledOnce();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
});

describe('Board', () => {
  it('shows columns with their counts, a dashed box for an empty one, and cards as links or buttons', async () => {
    const onClick = vi.fn();
    renderWithProviders(
      <Board label="Lead flow board">
        <BoardColumn title="Outreach" count={2} hint="First approach" emptyLabel="None">
          <BoardCard to="/leads/l1" title="Negev" meta="India" end={<span>A</span>} next="Approve the first approach" needsYou />
          <BoardCard onClick={onClick} title="Galil" next="Waiting for a reply" />
        </BoardColumn>
        <BoardColumn title="Call" count={0} empty emptyLabel="No cards" />
      </Board>,
    );
    expect(screen.getByRole('region', { name: 'Lead flow board' })).toHaveAttribute('tabindex', '0');
    const outreach = screen.getByRole('region', { name: 'Outreach' });
    expect(within(outreach).getByText('2')).toBeInTheDocument();
    expect(within(outreach).getByText('First approach')).toBeInTheDocument();
    const negev = within(outreach).getByRole('link', { name: /Negev/ });
    expect(negev).toHaveAttribute('href', '/leads/l1');
    expect(negev).toHaveClass('border-s-signal');
    expect(screen.getByText('Approve the first approach')).toHaveClass('text-signal-fg');
    expect(screen.getByText('Waiting for a reply')).toHaveClass('text-subtle');
    await userEvent.click(within(outreach).getByRole('button', { name: /Galil/ }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(within(screen.getByRole('region', { name: 'Call' })).getByText('No cards')).toBeInTheDocument();
  });
});
