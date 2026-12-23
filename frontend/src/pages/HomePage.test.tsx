import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from '../api/http';
import { memoryStorage, renderAt } from '../test/render';
import HomePage from './HomePage';

vi.mock('../api/http', () => ({ get: vi.fn() }));

const STATS = { total_matches: 1069410, year_min: 1910, year_max: 2026, total_upsets: 0, total_tournaments: 0, total_players: 0, data_through: '2026-08-10' };
const STORY = {
  type: 'most_wins', label: 'Win Leader', headline: 'Jannik Sinner leads the ATP in wins', detail: 'Most tour-level match wins this season.',
  player_name: 'Jannik Sinner', tour: 'M', value: '37', link: '/records?tab=players&board=wins&tour=M&level=All%20Tour&y0=2026&y1=2026',
};
const CHAMP = {
  tournament: 'Roland Garros', year: 2026, winner_name: 'Alexander Zverev', loser_name: 'Flavio Cobolli',
  score: '6-1 4-6 6-4 6-7(5) 6-1', surface: 'Clay', level: 'G', level_name: 'Grand Slam', date: '2026-05-25T00:00:00',
};
const upset = (winner: string, wr: number, lr: number) => ({
  date: '2026-06-08T00:00:00', tournament: "'s-Hertogenbosch", round: 'SF', winner_name: winner, winner_rank: wr,
  loser_name: 'Someone Else', loser_rank: lr, score: '6-4 6-2', tour: 'F', rank_diff: wr - lr,
});

function mockApi(overrides: Record<string, () => unknown> = {}) {
  vi.mocked(get).mockImplementation(async (path: string, params?: object) => {
    if (overrides[path]) return overrides[path]();
    const tour = (params as { tour?: string } | undefined)?.tour;
    switch (path) {
      case '/meta/stats': return STATS;
      case '/meta/storylines': return [STORY];
      case '/tournament/recent-champions': return tour === 'M' ? [CHAMP] : [];
      case '/meta/recent-upsets': return tour === 'F' ? [upset('Small Gap', 150, 100), upset('Robin Montgomery', 484, 109)] : [];
      default: throw new Error(path);
    }
  });
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.mocked(get).mockReset();
  });

  it('opens on the search, with places to start and how fresh the data is', async () => {
    mockApi();
    renderAt(<HomePage />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wimbledon 2025' })).toHaveAttribute('href', '/tournament/wimbledon/2025?tour=M');
    expect(screen.getByRole('link', { name: 'Sinner vs Alcaraz' })).toHaveAttribute('href', '/versus/jannik-sinner/carlos-alcaraz');
    expect(await screen.findByText('Data through 10 Aug 2026')).toBeInTheDocument();
    expect(screen.getByText('1,069,410 matches')).toBeInTheDocument();
  });

  it('links each season leader to the player and to the board', async () => {
    mockApi();
    renderAt(<HomePage />);
    const board = await screen.findByRole('link', { name: 'ATP · Wins' });
    expect(screen.getByRole('link', { name: 'Jannik Sinner' })).toHaveAttribute('href', '/player/jannik-sinner');
    expect(board).toHaveAttribute('href', '/records?board=wins&tour=M&level=All+Tour&from=2026&to=2026');
  });

  it('lists the six Lab questions', () => {
    mockApi();
    renderAt(<HomePage />);
    const q = screen.getByRole('link', { name: /Which teenagers have beaten a world No\. 1\?/ });
    expect(q).toHaveAttribute('href', '/lab?example=teens-beat-no1');
    expect(screen.getAllByRole('link', { name: /\?/ })).toHaveLength(6);
  });

  it('links champions to the tournament-year and players', async () => {
    mockApi();
    renderAt(<HomePage />);
    // The newest final leads the page; “Try” links the event itself.
    expect(await screen.findByRole('link', { name: 'Alexander Zverev' })).toHaveAttribute('href', '/player/alexander-zverev');
    const events = screen.getAllByRole('link', { name: 'Roland Garros' }).map(a => a.getAttribute('href'));
    expect(events).toEqual(expect.arrayContaining(['/tournament/roland-garros/2026?tour=M', '/tournament/roland-garros']));
    expect(get).toHaveBeenCalledWith('/tournament/recent-champions', { tour: 'M', limit: 8, span: 'recent' });
  });

  it('orders upsets by ranking gap, and leaves out near-equals', async () => {
    mockApi({ '/meta/recent-upsets': () => [upset('Small Gap', 150, 100), upset('Middle Gap', 90, 20), upset('Robin Montgomery', 484, 109)] });
    renderAt(<HomePage />);
    const [first] = await screen.findAllByText(/^upset \+375/);
    const [second] = screen.getAllByText(/^upset \+70/);
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Small Gap')).toBeNull();
    expect(screen.getAllByRole('link', { name: "'s-Hertogenbosch" })[0]).toHaveAttribute('href', '/tournament/s-hertogenbosch/2026?tour=F');
  });

  it('keeps the page when one block fails, and retries that block', async () => {
    let fail = true;
    mockApi({ '/meta/storylines': () => { if (fail) throw new Error('down'); return [STORY]; } });
    renderAt(<HomePage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This season’s leaders did not load');
    expect(await screen.findByRole('link', { name: 'Alexander Zverev' })).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Jannik Sinner' })).toBeInTheDocument();
  });
});
