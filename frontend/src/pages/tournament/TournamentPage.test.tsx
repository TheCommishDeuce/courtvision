import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from '../../api/http';
import homeRaw from '../../../../docs/design-brief/samples/home.json?raw';
import tournamentRaw from '../../../../docs/design-brief/samples/tournament.json?raw';
import { LocationProbe, memoryStorage } from '../../test/render';
import TournamentPage from './TournamentPage';

vi.mock('../../api/http', () => ({ get: vi.fn() }));

const T = JSON.parse(tournamentRaw);
const HOME = JSON.parse(homeRaw);
const YEARS: number[] = [...T.years.response.years].sort((a: number, b: number) => a - b);
const entry = (tour: string) => ({
  name: 'Wimbledon', slug: 'wimbledon', tour, level_name: 'Grand Slam', surface: 'Grass',
  first_year: YEARS[0], last_year: 2025, matches: 9000, years: YEARS,
});
const RECAP = {
  ...T.recap.response,
  meta: { ...T.recap.response.meta, main_draw_matches: 127, qualifying_matches: 112 },
};

function mockApi() {
  vi.mocked(get).mockImplementation(async (path: string) => {
    if (path === '/directory/tournaments/wimbledon') return { tournaments: [entry('M'), entry('F')] };
    if (path.startsWith('/directory/tournaments/')) throw Object.assign(new Error('404'), { response: { status: 404 } });
    if (path === '/tournament/recap') return RECAP;
    if (path === '/tournament/draw-strength') return T.draw_strength.response;
    if (path === '/tournament/recent-champions') return HOME.latest_champions_atp.response;
    if (path === '/meta/stats') return HOME.meta_stats?.response ?? { total_tournaments: 3100 };
    if (path === '/directory/suggest') return { query: '', matchup: null, tournament_years: [], players: [], tournaments: [] };
    throw new Error(`unexpected ${path}`);
  });
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/tournament" element={<><TournamentPage /><LocationProbe /></>} />
          <Route path="/tournament/:slug/:year" element={<><TournamentPage /><LocationProbe /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The rows of the draw map, top to bottom. */
const rounds = () => within(screen.getByRole('group', { name: 'Rounds' })).getAllByRole('button').map(b => b.getAttribute('aria-label')!.split(':')[0]);

describe('TournamentPage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.mocked(get).mockReset();
  });

  it('browses the latest champions and switches tour in the URL', async () => {
    mockApi();
    renderAt('/tournament');
    expect(await screen.findByRole('link', { name: /Roland Garros/ })).toHaveAttribute('href', '/tournament/roland-garros/2026?tour=M');
    fireEvent.click(screen.getByRole('button', { name: 'WTA' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/tournament?tour=F');
    expect(await screen.findByRole('heading', { name: 'Latest WTA champions' })).toBeInTheDocument();
  });

  it('shows the edition: final, draw, storylines, leaders', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M');
    expect(await screen.findByRole('heading', { level: 1, name: 'Wimbledon 2025' })).toBeInTheDocument();
    const final = await screen.findByRole('region', { name: 'Final' });
    expect(within(final).getByText(/^Final: Jannik Sinner d\. Carlos Alcaraz/)).toBeInTheDocument();
    expect(document.documentElement.dataset.field).toBe('grass');
    expect(rounds()).toEqual(['Semifinals', 'Quarterfinals', 'Round of 16', 'Round of 32', 'Round of 64', 'First round']);
    expect(screen.getByText(/Sinner’s path/)).toBeInTheDocument();
    expect(screen.getByText('Biggest upsets')).toBeInTheDocument();
    expect(screen.getByText('Stat leaders', { selector: 'h2' })).toBeInTheDocument();
    expect(document.title).toBe('Wimbledon 2025 — courtvision');
    expect(get).toHaveBeenCalledWith('/tournament/recap', expect.objectContaining({ main_draw_only: true }));
  });

  it('lists the round chosen on the map and keeps it in the URL', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M');
    fireEvent.click(await screen.findByRole('button', { name: /^Quarterfinals: list/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/round=QF/));
    const list = screen.getByRole('region', { name: 'Matches: Quarterfinals' });
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Quarterfinals: list/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(list).getByRole('button', { name: 'Semifinals' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/round=SF/));
  });

  it('opens the round a shared link names, the final included', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M&round=F');
    const list = await screen.findByRole('region', { name: 'Matches: Final' });
    expect(within(list).getByRole('link', { name: 'Carlos Alcaraz' })).toBeInTheDocument();
  });

  it('adds qualifying rounds and recomputes the lists with them', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M');
    fireEvent.click(await screen.findByRole('checkbox', { name: /Show qualifying \(112 matches\)/ }));
    await waitFor(() => expect(rounds()).toContain('Qualifying 1'));
    expect(get).toHaveBeenCalledWith('/tournament/recap', expect.objectContaining({ main_draw_only: false }));
  });

  it('separates two editions held in one year', async () => {
    mockApi();
    const final = { ...RECAP.matches_by_round[0].matches[0] };
    const twice = {
      ...RECAP,
      matches_by_round: [
        { round: 'F', matches: [{ ...final, date: '2024-01-01T00:00:00' }, { ...final, date: '2024-12-30T00:00:00', winner_name: 'Jiri Lehecka' }] },
        { round: 'SF', matches: [{ ...final, round: 'SF', date: '2024-01-01T00:00:00', loser_name: 'Holger Rune' }] },
      ],
    };
    const before = vi.mocked(get).getMockImplementation()!;
    vi.mocked(get).mockImplementation(async (path: string, params?: object) => (path === '/tournament/recap' ? twice : before(path, params)));
    renderAt('/tournament/wimbledon/2025?tour=M');
    const region = await screen.findByRole('region', { name: 'Final' });
    expect(within(region).getByRole('link', { name: 'Jiri Lehecka' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Edition' }), { target: { value: '2024-01-01' } });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/began=2024-01-01/));
    expect(within(screen.getByRole('region', { name: 'Final' })).getByRole('link', { name: final.winner_name })).toBeInTheDocument();
    expect(rounds()).toEqual(['Semifinals']);
  });

  it('offers the nearest editions, with their finals, for a year that wasn’t held', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2020?tour=M');
    expect(await screen.findByRole('heading', { name: 'No 2020 edition' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to 2021' })).toHaveAttribute('href', '/tournament/wimbledon/2021?tour=M');
    expect((await screen.findAllByRole('link', { name: 'Jannik Sinner' })).length).toBe(2);
  });

  it('answers an unknown event with the closest names', async () => {
    mockApi();
    renderAt('/tournament/nowhere-open/2025');
    expect(await screen.findByRole('heading', { name: 'No tournament called “nowhere-open”' })).toBeInTheDocument();
  });
});
