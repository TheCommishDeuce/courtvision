import { describe, expect, it } from 'vitest';
import type { PlayerMatchRow } from '../types/tennis';
import {
  displayName, firstAtOrBetter, isFinished, placeFlags, rankByYear, rankLine, rankMilestones, seasonLadder, seasons,
  surfaceLevelGrid, yearPosition,
} from './playerCharts';

const history = [
  { date: '2018-03-12T00:00:00', rank: 1583 },
  { date: '2019-11-05T00:00:00', rank: 95 },
  { date: '2021-11-01T00:00:00', rank: 9 },
  { date: '2024-06-10T00:00:00', rank: 1 },
  { date: '2026-05-25T00:00:00', rank: 2 },
];

const played = (date: string, tournament: string, round: string, result: 'W' | 'L', score = '6-4 6-4') =>
  ({ date, tournament, round, result, score, surface: 'Clay' }) as PlayerMatchRow;

describe('career state and name', () => {
  it('calls a career finished after two years without a match', () => {
    expect(isFinished('1979-04-23', '2026-12-14')).toBe(true);
    expect(isFinished('2024-11-19', '2026-12-14')).toBe(true);
    expect(isFinished('2026-06-29', '2026-12-14')).toBe(false);
    expect(isFinished(null, '2026-12-14')).toBe(false);
  });

  it('breaks a name after the first word and steps down long ones', () => {
    expect(displayName('Jannik Sinner')).toEqual({ lines: ['Jannik', 'Sinner'], long: false });
    expect(displayName('Stefanos Tsitsipas').long).toBe(false);
    expect(displayName('Giovanni Mpetshi Perricard')).toEqual({ lines: ['Giovanni', 'Mpetshi Perricard'], long: true });
    expect(displayName('Anastasia Pavlyuchenkova').long).toBe(true);
  });
});

describe('season ladder', () => {
  it('groups matches by event, oldest first, with the rounds in order', () => {
    const ladder = seasonLadder([
      played('2026-06-29T00:00:00', 'Wimbledon', 'F', 'W'),
      played('2026-06-29T00:00:00', 'Wimbledon', 'SF', 'W'),
      played('2026-05-25T00:00:00', 'Roland Garros', 'R64', 'L'),
      played('2026-05-25T00:00:00', 'Roland Garros', 'R128', 'W'),
    ]);
    expect(ladder.map(e => [e.tournament, e.result, e.title])).toEqual([['Roland Garros', 'R64', false], ['Wimbledon', 'Won', true]]);
    expect(ladder[0].matches).toEqual([{ round: 'R128', won: true }, { round: 'R64', won: false }]);
  });

  it('leaves walkovers out of the matches but not out of the title', () => {
    const [e] = seasonLadder([played('2026-01-05', 'Doha', 'SF', 'W'), played('2026-01-05', 'Doha', 'F', 'W', 'W/O')]);
    expect(e.matches).toHaveLength(1);
    expect(e.title).toBe(true);
  });
});

describe('career figure', () => {
  it('fills the years between the first and last season', () => {
    const rows = [{ year: 2018, wins: 3, total: 5, win_pct: 60 }, { year: 2020, wins: 1, total: 1, win_pct: 100 }];
    expect(seasons(rows)).toEqual([
      { year: 2018, wins: 3, losses: 2 }, { year: 2019, wins: 0, losses: 0 }, { year: 2020, wins: 1, losses: 0 },
    ]);
    expect(seasons(rows, 2019)).toEqual([{ year: 2020, wins: 1, losses: 0 }]);
    expect(seasons([])).toEqual([]);
  });

  it('puts a day at its place in the year', () => {
    expect(yearPosition('2018-01-01', 2018, 9)).toBe(0);
    expect(yearPosition('2022-07-02T00:00:00', 2018, 9)).toBeCloseTo(50, 0);
  });

  it('draws rank as steps with 1 at the top', () => {
    const steady = [
      { date: '2018-03-12', rank: 1583 }, { date: '2019-01-07', rank: 550 }, { date: '2019-06-03', rank: 550 }, { date: '2019-11-05', rank: 95 },
    ];
    const line = rankLine(steady, 2018, 2);
    expect(line.gridlines.map(g => g.rank)).toEqual([1, 10, 100, 1000]);
    expect(line.gridlines[0].top).toBe(0);
    // A rank that did not change needs no step.
    expect(line.path).toMatch(/^M[\d.]+ 9\d\.\dH[\d.]+V[\d.]+H[\d.]+H[\d.]+V[\d.]+$/);
    expect(rankLine([], 2018, 9).path).toBe('');
    // Only the years drawn.
    expect(rankLine(steady, 2019, 1).path.match(/[MH]/g)).toHaveLength(3);
  });

  it('breaks the rank line over years away', () => {
    expect(rankLine([{ date: '1994-11-14', rank: 8 }, { date: '2004-05-24', rank: 1001 }], 1994, 11).path.match(/M/g)).toHaveLength(2);
  });

  it('dates each rank by the first event played at it', () => {
    expect(rankMilestones(history).map(m => [m.label, m.date.slice(0, 10)])).toEqual([
      ['Top 100', '2019-11-05'], ['Top 10', '2021-11-01'], ['No. 1', '2024-06-10'],
    ]);
    expect(rankMilestones([{ date: '1973-08-29', rank: 5 }, { date: '1974-01-01', rank: 3 }]).map(m => m.label)).toEqual(['Best, #3']);
    expect(rankMilestones([])).toEqual([]);
    expect(firstAtOrBetter(history, 1)?.date).toBe('2024-06-10T00:00:00');
  });

  it('keeps labels apart and hands back those without room', () => {
    const marks = rankMilestones(history);
    const line = rankLine(history, 2018, 9);
    expect(placeFlags(marks, line, history, 2018, 9, 800, 200).flags).toHaveLength(3);
    const tight = placeFlags(marks, line, history, 2018, 9, 110, 60);
    expect(tight.flags.length + tight.rest.length).toBe(3);
    expect(tight.rest.length).toBeGreaterThan(0);
  });

  it('summarises rank by year', () => {
    expect(rankByYear(history).get(2018)).toEqual({ best: 1583, last: 1583 });
  });
});

describe('surface × level table', () => {
  it('has totals per surface, biggest levels first', () => {
    const g = surfaceLevelGrid([
      { surface: 'Clay', level_name: 'Challenger', wins: 6, total: 13, win_pct: 46 },
      { surface: 'Clay', level_name: 'Grand Slam', wins: 23, total: 30, win_pct: 77 },
      { surface: 'Hard', level_name: 'Grand Slam', wins: 60, total: 70, win_pct: 86 },
    ]);
    expect(g.surfaces).toEqual(['Hard', 'Clay', 'Grass']);
    expect(g.rows.map(r => r.level)).toEqual(['Grand Slam', 'Challenger']);
    expect(g.rows[1].cells[0]).toBeNull();
    expect(g.totals).toEqual([{ wins: 60, total: 70 }, { wins: 29, total: 43 }, null]);
    expect(surfaceLevelGrid([{ surface: 'Clay', level_name: 'ITF', wins: 1, total: 2, win_pct: 50 }], 'Clay').surfaces).toEqual(['Clay']);
  });
});
