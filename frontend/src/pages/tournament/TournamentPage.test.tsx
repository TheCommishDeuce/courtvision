import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

const mapRounds = () => screen.getAllByRole('button', { name: /: list \d+ match/ }).map(b => b.getAttribute('aria-label')!.split(':')[0]);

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
  });

  it('shows the edition: final, draw map, storylines, leaders', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M');
    expect(await screen.findByRole('heading', { level: 1, name: 'Wimbledon 2025' })).toBeInTheDocument();
    expect(await screen.findByText('Final', { selector: '.cv-eyebrow' })).toBeInTheDocument();
    expect(screen.getByText('4-6 6-4 6-4 6-4', { selector: '.tn-final-score span' })).toBeInTheDocument();
    expect(mapRounds()).toEqual(['Semifinal', 'Quarterfinal', 'Round of 16', 'Round of 32', 'Round of 64', 'Round of 128']);
    expect(screen.getByText(/Sinner’s path/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Round of 16 · 8 matches' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Jannik Sinner’s match' })).toBeInTheDocument();
    expect(screen.getByText('Biggest upsets')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Stat leaders' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy citation' })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/tournament/recap', expect.objectContaining({ main_draw_only: true }));
  });

  it('lists the round picked in the map, and keeps it in the URL', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M');
    const row = await screen.findByRole('button', { name: 'Quarterfinal: list 4 matches' });
    expect(row).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('location')).toHaveTextContent('round=QF');
    expect(screen.getByRole('heading', { name: 'Quarterfinal · 4 matches' })).toBeInTheDocument();
  });

  it('steps through the rounds up to the final, keeping the focus', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M&round=SF');
    const next = await screen.findByRole('button', { name: 'Next round: Final' });
    next.focus();
    fireEvent.click(next);
    expect(screen.getByRole('heading', { name: 'Final · 1 match' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Next round/ })).toBeNull();
    const back = screen.getByRole('button', { name: 'Previous round: Semifinal' });
    expect(back).toHaveFocus();
    fireEvent.click(back);
    fireEvent.click(screen.getByRole('button', { name: 'Previous round: Quarterfinal' }));
    expect(screen.getByRole('button', { name: 'Previous round: Round of 16' })).toHaveFocus();
  });

  it('adds qualifying rounds, recomputes the lists, and returns to the main draw', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2025?tour=M');
    const box = () => screen.getByRole('checkbox', { name: /Show qualifying \(48 matches\)/ });
    await screen.findByText(/Show qualifying/);
    fireEvent.click(box());
    fireEvent.click(await screen.findByRole('button', { name: 'Qualifying round 1: list 16 matches' }));
    expect(screen.getByRole('heading', { name: 'Qualifying round 1 · 16 matches · qualifying' })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/tournament/recap', expect.objectContaining({ main_draw_only: false }));
    fireEvent.click(box());
    expect(mapRounds()).not.toContain('Qualifying round 1');
    expect(screen.getByRole('heading', { name: 'Round of 16 · 8 matches' })).toBeInTheDocument();
  });

  it('tells apart two editions in one year', async () => {
    mockApi();
    const inner = vi.mocked(get).getMockImplementation()!;
    const played = (matches: object[], date: string, more = {}) => matches.map(m => ({ ...m, date: `${date}T00:00:00`, ...more }));
    const both = RECAP.matches_by_round
      .filter((g: { round: string }) => g.round === 'F' || g.round === 'SF')
      .map((g: { round: string; matches: object[] }) => ({
        ...g, matches: [...played(g.matches, '2025-06-30'), ...played(g.matches, '2025-12-29', { winner_name: 'Late Winner' })],
      }));
    vi.mocked(get).mockImplementation(async (path, params) =>
      path === '/tournament/recap' ? { ...RECAP, matches_by_round: both } : inner(path, params));
    renderAt('/tournament/wimbledon/2025?tour=M');
    const pick = await screen.findByRole('combobox', { name: 'Edition' });
    expect(within(pick).getAllByRole('option').map(o => o.textContent)).toEqual(['29 Dec 2025', '30 Jun 2025']);
    expect(document.querySelector('.tn-final-winner')).toHaveTextContent('Late Winner');
    fireEvent.change(pick, { target: { value: '2025-06-30' } });
    expect(document.querySelector('.tn-final-winner')).toHaveTextContent('Jannik Sinner');
    expect(screen.getByTestId('location')).toHaveTextContent('start=2025-06-30');
  });

  it('offers the nearest editions for a year that wasn’t held', async () => {
    mockApi();
    renderAt('/tournament/wimbledon/2020?tour=M');
    expect(await screen.findByRole('heading', { name: 'No 2020 edition' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wimbledon 2021' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/tournament/wimbledon/2021?tour=M');
  });

  it('answers an unknown event with not found', async () => {
    mockApi();
    renderAt('/tournament/nowhere-open/2025');
    expect(await screen.findByText('That address isn’t part of courtvision')).toBeInTheDocument();
  });
});
