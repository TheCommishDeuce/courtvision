import { describe, expect, it } from 'vitest';
import type { H2HRow } from '../types/tennis';
import { careerLine, oldestFirst, pivotWins, runningLead, shortNames, sideFact } from './versus';

const m = (date: string, winner: string, round = 'F', tournament = 'Doha'): H2HRow => ({ date, winner_name: winner, round, tournament } as H2HRow);

describe('versus helpers', () => {
  it('shortens names, keeping sisters apart', () => {
    expect(shortNames('Jannik Sinner', 'Carlos Alcaraz')).toEqual(['Sinner', 'Alcaraz']);
    expect(shortNames('Serena Williams', 'Venus Williams')).toEqual(['S. Williams', 'V. Williams']);
  });

  it('pivots wins per surface, leaving out combinations they never met on', () => {
    const lines = pivotWins(
      [
        { surface: 'Clay', winner_name: 'Carlos Alcaraz', wins: 4 },
        { surface: 'Clay', winner_name: 'Jannik Sinner', wins: 2 },
        { surface: 'Grass', winner_name: 'Jannik Sinner', wins: 2 },
        { surface: 'Hard', winner_name: 'Carlos Alcaraz', wins: 7 },
        { surface: 'Hard', winner_name: 'Jannik Sinner', wins: 3 },
      ],
      r => r.surface, 'Jannik Sinner', 'Carlos Alcaraz', ['Hard', 'Clay', 'Grass', 'Carpet'],
    );
    expect(lines).toEqual([
      { label: 'Hard', a: 3, b: 7 }, { label: 'Clay', a: 2, b: 4 }, { label: 'Grass', a: 2, b: 0 },
    ]);
  });

  it('orders two meetings at one event by round', () => {
    const list = oldestFirst([m('2025-11-09', 'B', 'F'), m('2025-11-09', 'A', 'RR'), m('2021-11-01', 'A')]);
    expect(list.map(x => x.round)).toEqual(['F', 'RR', 'F']);
    expect(list[0].date).toBe('2021-11-01');
  });

  it('follows the lead from meeting to meeting', () => {
    expect(runningLead([m('1', 'A'), m('2', 'B'), m('3', 'B')], 'A')).toEqual([1, 0, -1]);
  });

  it('says the most telling thing about each side', () => {
    const list = [m('2019-04-01', 'B'), m('2021-11-01', 'B'), m('2022-07-04', 'B'), m('2025-11-09', 'A', 'F', 'Tour Finals'), m('2026-04-05', 'A')];
    expect(sideFact(list, 'A')).toEqual({ title: 'Won the last 2', detail: 'since Tour Finals 2025' });
    expect(sideFact(list, 'B')).toEqual({ title: 'Leads by 1', detail: '5 meetings, walkovers excluded' });
    // Behind, no run, but once ahead.
    const turned = [m('2013-08-05', 'A'), m('2014-01-01', 'A', 'F', 'Montreal Masters'), ...['2015', '2016', '2017'].map(y => m(`${y}-01-01`, 'B'))];
    expect(sideFact(turned, 'A')).toEqual({ title: 'Once led by 2', detail: 'after Montreal 2014' });
    expect(sideFact(turned, 'B')).toEqual({ title: 'Leads by 1', detail: 'won the last 3 of 5 meetings' });
    const swept = [m('2020-01-01', 'B'), m('2021-01-01', 'B')];
    expect(sideFact(swept, 'B').title).toBe('Won all 2');
    expect(sideFact(swept, 'A')).toEqual({ title: 'Has not won', detail: 'in 2 meetings' });
    expect(sideFact([m('2020-01-01', 'A'), m('2021-01-01', 'B')], 'A').title).toBe('Level');
    expect(sideFact([m('2020-01-01', 'A')], 'A').title).toBe('Won their only meeting');
  });

  it('marks the better career figure, but not a gap under a point', () => {
    expect(careerLine('Rank', 'rank', { value: 1 }, { value: 2 }).ahead).toBe('a');
    const aces = careerLine('Ace %', 'pct', { value: 8.24 }, { value: 9.31 });
    expect(aces.ahead).toBe('b');
    expect(aces.gap).toBe(1.1);
    expect(careerLine('2nd serve won', 'pct', { value: 55.1 }, { value: 55.8 }).ahead).toBeNull();
    expect(careerLine('Titles', 'count', { value: 3 }, { value: 3 }).ahead).toBeNull();
    expect(careerLine('Ace %', 'pct', { value: null }, { value: 3 })).toMatchObject({ gap: null, ahead: null });
  });
});
