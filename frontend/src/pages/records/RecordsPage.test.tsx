import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from '../../api/http';
import recordsRaw from '../../../../docs/design-brief/samples/records.json?raw';
import { LocationProbe, memoryStorage } from '../../test/render';
import RecordsPage from './RecordsPage';

vi.mock('../../api/http', () => ({ get: vi.fn() }));

const R = JSON.parse(recordsRaw);
const SOURCE: Record<string, unknown[]> = {
  '/leaders/activity-combined': R.activity.response,
  '/leaders/serve': R.serve.response,
  '/leaders/return': R.return.response,
  '/leaders/streaks': R.streaks.response,
  '/leaders/draw-strength': R.draw_strength.response,
};

/** The sample boards hold ten rows; a second page needs more. */
const longer = (rows: unknown[]) => [...rows, ...rows.map((r, i) => ({ ...(r as object), player_name: `Player ${i}`, ace_pct: 1 - i / 100 }))];

function mockApi(empty = false, more = false) {
  vi.mocked(get).mockImplementation(async (path: string) => {
    if (path in SOURCE) return empty ? [] : more ? longer(SOURCE[path]) : SOURCE[path];
    if (path === '/meta/stats') return { data_through: '2026-08-10' };
    throw new Error(`unexpected ${path}`);
  });
}

function setWidth(w: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  window.dispatchEvent(new Event('resize'));
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/records" element={<><RecordsPage /><LocationProbe /></>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RecordsPage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.mocked(get).mockReset();
  });
  afterEach(() => setWidth(1024));

  it('lists 24 measures in three groups, with this season’s tour-level defaults', async () => {
    mockApi();
    renderAt('/records');
    // The first of each group is open as a top ten; the others are one line each.
    expect(await screen.findAllByRole('button', { name: /^Top ten: / })).toHaveLength(21);
    expect(screen.getAllByRole('link', { name: /^Full table: / })).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'On return and margins' })).toBeInTheDocument();
    const season = new Date().getFullYear();
    expect(get).toHaveBeenCalledWith('/leaders/serve', expect.objectContaining({
      tour: 'M', level: 'All Tour', year_min: season, year_max: season, min_matches: 20,
    }));
    const wins = screen.getByRole('link', { name: /^Best win\s%$/ }).closest('li')!;
    expect(wins).toHaveTextContent('Jannik Sinner');
    expect(wins).toHaveTextContent(/next \d/);
  });

  it('opens a line in place', async () => {
    mockApi();
    renderAt('/records');
    const toggle = await screen.findByRole('button', { name: 'Top ten: Ace %' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const line = toggle.closest('li')!;
    expect(within(line).getAllByRole('listitem').length).toBeGreaterThan(5);
    expect(within(line).getByRole('link', { name: 'Full table: Ace %' })).toHaveAttribute('href', '/records?board=ace_pct');
  });

  it('opens a board’s full table and sorts it through the URL', async () => {
    mockApi();
    renderAt('/records?surface=Hard');
    fireEvent.click(await screen.findByRole('link', { name: /^Ace\s%$/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('/records?surface=Hard&board=ace_pct');
    const table = await screen.findByRole('table');
    const ace = within(table).getByRole('columnheader', { name: /Ace %/ });
    expect(ace).toHaveAttribute('aria-sort', 'descending');

    fireEvent.click(within(ace).getByRole('button'));
    expect(screen.getByTestId('location')).toHaveTextContent('dir=asc');
    fireEvent.click(within(table).getByRole('button', { name: 'Aces' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('sort=total_aces'));
    expect(screen.getByTestId('location')).not.toHaveTextContent('dir=');

    fireEvent.click(screen.getByRole('link', { name: 'All records' }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/records\?surface=Hard$/);
  });

  it('pages through a table ten at a time', async () => {
    mockApi(false, true);
    renderAt('/records?board=ace_pct');
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    const first = within(table).getAllByRole('rowheader')[0].textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Next 10' }));
    expect(within(table).getAllByRole('rowheader')[0].textContent).not.toBe(first);
    expect(screen.getByText(/^Places 11–/)).toBeInTheDocument();
  });

  it('shows one-line boards, and cards with a sort picker, on phones', async () => {
    setWidth(390);
    mockApi();
    const { unmount } = renderAt('/records');
    const line = await screen.findByRole('button', { name: /^Best win %/ });
    expect(line).toHaveTextContent('Jannik Sinner');
    fireEvent.click(line);
    expect(within(line.closest('li')!).getAllByRole('listitem').length).toBeGreaterThan(5);
    unmount();

    renderAt('/records?board=wins');
    const sort = await screen.findByLabelText('Sort by', { selector: 'select' });
    expect(sort).toHaveValue('wins');
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.change(sort, { target: { value: 'win_pct' } });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('sort=win_pct'));
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Jannik Sinner');
  });

  it('says when nobody qualifies, and clears the filters', async () => {
    mockApi(true);
    renderAt('/records?surface=Carpet');
    expect(await screen.findByRole('heading', { name: 'Nobody qualifies' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/records$/);
  });
});
