import { describe, expect, it } from 'vitest';
import { parseScore, scoreLayout, scoreNote, upsetGap } from './score';

const taken = (s: string) => parseScore(s).sets.map(x => x.taken);

describe('parseScore', () => {
  it('reads sets and tiebreaks from the match winner’s side', () => {
    const { sets, ending } = parseScore('4-6 6-7(4) 6-4 7-6(3) 7-6(2)');
    expect(ending).toBeNull();
    expect(sets).toHaveLength(5);
    expect(sets[1]).toEqual({ winner: 6, loser: 7, tiebreak: '4', taken: 'loser' });
    expect(taken('4-6 6-7(4) 6-4 7-6(3) 7-6(2)')).toEqual(['loser', 'loser', 'winner', 'winner', 'winner']);
  });

  it('leaves an unfinished last set open, but not a finished one', () => {
    expect(taken('6-4 3-1 RET')).toEqual(['winner', null]);
    expect(taken('6-1 4-6 6-2 RET')).toEqual(['winner', 'loser', 'winner']);
    expect(taken('6-4 5-4 Def.')).toEqual(['winner', null]);
    expect(parseScore('6-4 5-4 Def.').ending).toBe('DEF');
    expect(parseScore('5-3 ABD').ending).toBe('ABD');
    expect(parseScore('6-1 4-5 Played and unfinished').ending).toBe('ABD');
  });

  it('accepts short sets, match tiebreaks and long fifth sets', () => {
    expect(taken('4-0 4-2 3-4(4) 4-2')).toEqual(['winner', 'winner', 'loser', 'winner']);
    expect(taken('6-4 6-7(3) [10-6]')).toEqual(['winner', 'loser', 'winner']);
    expect(taken('6-4 3-6 6-7(7) 7-6(3) 70-68')).toEqual(['winner', 'loser', 'loser', 'winner', 'winner']);
  });

  it('has no sets for a walkover or an unknown score', () => {
    expect(parseScore('W/O')).toEqual({ sets: [], ending: 'W/O' });
    expect(scoreNote('W/O')).toBe('Walkover');
    expect(scoreNote('UNK')).toBe('No score');
    expect(scoreNote('6-4 6-4')).toBe('');
    expect(parseScore(null).sets).toEqual([]);
  });
});

describe('upsetGap', () => {
  it('needs double the rank and a gap of 20', () => {
    expect(upsetGap(440, 1)).toBe(439);
    expect(upsetGap(40, 20)).toBe(20);
    expect(upsetGap(30, 11)).toBeNull();   // more than double, but only 19 apart
    expect(upsetGap(150, 100)).toBeNull(); // 50 apart, but not double
    expect(upsetGap(1, 40)).toBeNull();
    expect(upsetGap(null, 5)).toBeNull();
  });
});

describe('scoreLayout', () => {
  it('fits every match in a list, with room for how one ended', () => {
    expect(scoreLayout(['6-4 6-4'])).toEqual({ columns: 3, ending: false });
    expect(scoreLayout(['6-4 6-4', '6-4 4-6 6-4 4-6 6-4'])).toEqual({ columns: 5, ending: false });
    expect(scoreLayout(['6-4 4-6 2-1 RET'])).toEqual({ columns: 3, ending: true });
    expect(scoreLayout(['W/O'])).toEqual({ columns: 3, ending: false });
  });
});
