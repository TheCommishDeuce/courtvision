import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from '../../api/http';
import playerRaw from '../../../../docs/design-brief/samples/player.json?raw';
import versusRaw from '../../../../docs/design-brief/samples/versus.json?raw';
import { LocationProbe, memoryStorage } from '../../test/render';
import VersusPage from './VersusPage';

vi.mock('../../api/http', () => ({ get: vi.fn() }));

const V = JSON.parse(versusRaw);
const P = JSON.parse(playerRaw);
const dir = (name: string, tour = 'M') => ({
  name, slug: name.toLowerCase().replace(/ /g, '-'), tour, country: null, first_year: 2018, last_year: 2026, career_high: 1, matches: 400,
});
const PEOPLE: Record<string, ReturnType<typeof dir>> = {
  'jannik-sinner': dir('Jannik Sinner'),
  'carlos-alcaraz': dir('Carlos Alcaraz'),
  'rafael-nadal': dir('Rafael Nadal'),
  'iga-swiatek': dir('Iga Swiatek', 'F'),
};

function mockApi({ neverMet = false, older = false } = {}) {
  vi.mocked(get).mockImplementation(async (path: string, params?: object) => {
    const p = params as Record<string, unknown> | undefined;
    if (path.startsWith('/directory/players/')) {
      const person = PEOPLE[path.split('/').pop()!];
      if (!person) throw Object.assign(new Error('404'), { response: { status: 404 } });
      return { players: [person] };
    }
    if (path === '/h2h') {
      if (neverMet || p?.surface === 'Grass') return V.never_met_example.response;
      if (older) {
        const { matches, ...rest } = V.h2h.response;
        const last = matches.at(-1);
        return { ...rest, matches: [...matches, { ...last, date: '2022-01-03', year: 2022 }, { ...last, date: '2019-04-01', year: 2019, tournament: 'Villena CH' }] };
      }
      return V.h2h.response;
    }
    if (path === '/player/summary') return p?.player === 'Carlos Alcaraz' ? V.player_b_summary.response : V.player_a_summary.response;
    if (path === '/player/top-n-records') return P.top_n_records.response;
    if (path === '/player/serve-stats') return P.serve_stats.response;
    if (path === '/player/return-stats') return P.return_stats.response;
    throw new Error(`unexpected ${path}`);
  });
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/versus" element={<><VersusPage /><LocationProbe /></>} />
          <Route path="/versus/:a/:b" element={<><VersusPage /><LocationProbe /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('VersusPage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.mocked(get).mockReset();
  });

  it('offers popular rivalries when no pair is chosen', () => {
    mockApi();
    renderAt('/versus');
    expect(screen.getByRole('link', { name: /Sabalenka.*Swiatek/ })).toHaveAttribute('href', '/versus/aryna-sabalenka/iga-swiatek');
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
  });

  it('keeps the chosen player and asks for the second', async () => {
    mockApi();
    renderAt('/versus?a=jannik-sinner');
    expect(await screen.findByRole('link', { name: 'Jannik Sinner' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Second player' })).toHaveAttribute('placeholder', 'Search ATP players');
  });

  it('shows the tally, what each side can claim, the splits and both careers', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/carlos-alcaraz');
    expect(await screen.findByRole('heading', { name: 'Jannik Sinner against Carlos Alcaraz: 7–11' })).toBeInTheDocument();
    expect(screen.getByText('Leads by 4')).toBeInTheDocument();
    expect(screen.getByText('Won the last 2')).toBeInTheDocument();
    expect(document.title).toBe('Sinner vs Alcaraz — courtvision');
    expect(document.documentElement.dataset.field).toBe('hard');
    expect(screen.getByText('First meeting')).toBeInTheDocument();
    const surface = screen.getByRole('list', { name: 'Meetings by surface' });
    expect(within(surface).getAllByRole('listitem').map(li => li.textContent?.trim())).toEqual(['Hard3–7', 'Clay2–4', 'Grass2–0']);
    const careers = await screen.findByRole('table', { name: 'Career comparison' });
    expect(within(careers).getByRole('row', { name: /Tour titles/ })).toBeInTheDocument();
  });

  // The sample holds the last ten; two more put some behind "Show all".
  it('links every step of the running lead to its meeting, also those not shown yet', async () => {
    mockApi({ older: true });
    renderAt('/versus/jannik-sinner/carlos-alcaraz');
    const chart = await screen.findByRole('group', { name: /^Running lead over 12 meetings/ });
    const steps = within(chart).getAllByRole('link');
    expect(steps).toHaveLength(12);
    expect(document.getElementById('meeting-7')).not.toBeNull();
    expect(document.getElementById('meeting-11')).toBeNull();
    expect(steps[0]).toHaveAttribute('href', '#meeting-11'); // The first meeting is the last row.
    fireEvent.click(steps[0]);
    expect(document.getElementById('meeting-11')).toHaveTextContent('Villena CH');
  });

  it('opens a meeting’s statistics', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/carlos-alcaraz');
    const [toggle] = await screen.findAllByRole('button', { name: /^Match statistics/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('table', { name: 'Point statistics' })).toBeInTheDocument();
  });

  it('says when they never met under the filters, shows what there is, and keeps the careers', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/rafael-nadal?surface=Grass');
    expect(await screen.findByRole('heading', { name: 'Never met on grass' })).toBeInTheDocument();
    expect(document.documentElement.dataset.field).toBe('grass');
    expect(screen.getByRole('heading', { name: 'On grass, apart' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The two careers' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters, show all 18' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/versus\/jannik-sinner\/rafael-nadal$/));
  });

  it('compares careers when the two never met at all', async () => {
    mockApi({ neverMet: true });
    renderAt('/versus/jannik-sinner/rafael-nadal');
    expect(await screen.findByRole('heading', { name: 'Never met' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Clear filters/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'The two careers' })).toBeInTheDocument();
  });

  it('swaps the pair', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/carlos-alcaraz');
    fireEvent.click(await screen.findByRole('button', { name: 'Swap players' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/versus/carlos-alcaraz/jannik-sinner');
  });

  it('turns a name into a search with Change', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/carlos-alcaraz');
    fireEvent.click(await screen.findByRole('button', { name: 'Change Carlos Alcaraz' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Replace Carlos Alcaraz' })).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Change Carlos Alcaraz' })).toBeInTheDocument();
  });

  it('refuses players from different tours', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/iga-swiatek');
    expect(await screen.findByText(/play on different tours/)).toBeInTheDocument();
  });

  it('reports an unknown slug and keeps the player it knows', async () => {
    mockApi();
    renderAt('/versus/jannik-sinner/nobody-here');
    expect(await screen.findByRole('heading', { name: 'No player called “nobody-here”' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jannik Sinner' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Second player' })).toBeInTheDocument();
  });
});
