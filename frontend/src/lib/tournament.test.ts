import { describe, expect, it } from 'vitest';
import type { TournamentMatchRow, TournamentRoundGroup } from '../types/tennis';
import { buildDraw, nearestYears, openingRound, startingOn, startsOf } from './tournament';

const m = (winner: string, loser: string, date = '2025-06-30T00:00:00') => ({ winner_name: winner, loser_name: loser, date } as TournamentMatchRow);
const g = (round: string, ...matches: TournamentMatchRow[]): TournamentRoundGroup => ({ round, matches });
const names = (cells: (TournamentMatchRow | null)[] | null) => cells?.map(c => c && `${c.winner_name}>${c.loser_name}`);

const groups = [
  g('Q1', m('Q', 'X')),
  g('QF', m('D', 'H'), m('C', 'G'), m('A', 'E'), m('B', 'F')),
  g('F', m('A', 'B')),
  g('SF', m('B', 'D'), m('A', 'C')),
];

describe('the draw', () => {
  it('hangs each round from the players of the one above', () => {
    const { final, rounds } = buildDraw(groups, false);
    expect(final?.winner_name).toBe('A');
    expect(rounds.map(r => r.round)).toEqual(['SF', 'QF']);
    expect(names(rounds[0].cells)).toEqual(['A>C', 'B>D']);
    expect(names(rounds[1].cells)).toEqual(['A>E', 'C>G', 'B>F', 'D>H']);
  });

  it('adds qualifying only on request, as a round of its own', () => {
    const { rounds } = buildDraw(groups, true);
    expect(rounds.map(r => r.round)).toEqual(['SF', 'QF', 'Q1']);
    expect(rounds[2].cells).toBeNull();
  });

  it('leaves a gap for a bye and keeps the player’s place below it', () => {
    // C had no semifinal in the data (a walkover left out), but its quarterfinal is there.
    const { rounds } = buildDraw([g('F', m('A', 'C')), g('SF', m('A', 'B')), g('QF', m('A', 'E'), m('C', 'F'))], false);
    expect(names(rounds[0].cells)).toEqual(['A>B', null]);
    expect(names(rounds[1].cells)).toEqual(['A>E', null, 'C>F', null]);
    expect(rounds[1].matches).toHaveLength(2);
  });

  it('still lists a match it cannot place', () => {
    const { rounds } = buildDraw([g('F', m('A', 'B')), g('SF', m('A', 'C'), m('Bee', 'D'))], false);
    expect(names(rounds[0].cells)).toEqual(['A>C', null]);
    expect(rounds[0].matches.map(x => x.winner_name)).toEqual(['A', 'Bee']);
  });

  it('keeps groups and team events as rounds without places', () => {
    const groupStage = buildDraw([g('RR', m('A', 'B'), m('C', 'D'), m('A', 'D')), g('SF', m('A', 'C'), m('B', 'D')), g('F', m('A', 'B'))], false);
    expect(groupStage.rounds.map(r => [r.round, r.cells?.length, r.matches.length])).toEqual([['SF', 2, 2], ['RR', undefined, 3]]);
    const team = buildDraw([g('F', m('A', 'B'), m('C', 'D')), g('RR', m('A', 'E'))], false);
    expect(team.final).toBeNull();
    expect(team.rounds.map(r => [r.round, r.cells])).toEqual([['F', null], ['RR', null]]);
  });

  it('opens on a round short enough to read', () => {
    const round = (name: string, n: number) => ({ round: name, cells: null, matches: Array.from({ length: n }, () => m('A', 'B')) });
    expect(openingRound([round('SF', 2), round('QF', 4), round('R16', 8), round('R32', 16), round('Q1', 4)])).toBe('R16');
    expect(openingRound([round('SF', 2), round('RR', 12)])).toBe('SF');
    expect(openingRound([round('RR', 40)])).toBe('RR');
    expect(openingRound([])).toBeUndefined();
  });

  it('separates editions that share a name and a year', () => {
    const two = [g('F', m('A', 'B', '2024-01-01'), m('C', 'D', '2024-12-30')), g('SF', m('A', 'E', '2024-01-01'), m('Y', 'Z', '2024-06-03'))];
    expect(startsOf(two)).toEqual(['2024-12-30', '2024-06-03', '2024-01-01']);
    expect(startingOn(two, '2024-12-30')).toEqual([g('F', m('C', 'D', '2024-12-30'))]);
  });

  it('leaves one edition whole, whatever its dates, and a team final too', () => {
    expect(startsOf([g('F', m('A', 'B', '1978-02-20')), g('SF', m('A', 'E', '1978-02-13'))])).toEqual([]);
    expect(startsOf([g('F', m('A', 'B'), m('C', 'D'))])).toEqual([]);
  });

  it('finds the editions around a missing year', () => {
    expect(nearestYears([2018, 2019, 2021, 2022], 2020)).toEqual([2019, 2021]);
    expect(nearestYears([2018, 2019], 2025)).toEqual([2019]);
  });
});
