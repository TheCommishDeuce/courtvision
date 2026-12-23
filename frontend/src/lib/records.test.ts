import { describe, expect, it } from 'vitest';
import { BOARDS, COLUMNS, GROUPS, formatValue, leadOf, naturalDir, places, ranked, rowDetail, sortRows, spread, type Row } from './records';

describe('records registry', () => {
  it('has eight boards per group, each ranking a real column of its source', () => {
    for (const g of GROUPS) expect(BOARDS.filter(b => b.group === g.id)).toHaveLength(8);
    for (const b of BOARDS) expect(COLUMNS[b.source].map(c => c.key)).toContain(b.key);
    expect(new Set(BOARDS.map(b => b.id)).size).toBe(BOARDS.length);
  });

  it('formats figures', () => {
    expect(formatValue(64.444, 'pct')).toBe('64.4%');
    expect(formatValue(1234, 'count')).toBe('1,234');
    expect(formatValue(19.6, 'avg')).toBe('19.6');
    expect(formatValue(22, 'avg')).toBe('22.0');
    expect(formatValue(4, 'rank')).toBe('#4');
    expect(formatValue(2026, 'year')).toBe('2026');
    expect(formatValue(null, 'count')).toBe('—');
  });

  it('sorts with blanks last and ties by name', () => {
    const rows = [
      { player_name: 'B', v: 2 }, { player_name: 'A', v: 2 }, { player_name: 'C', v: null }, { player_name: 'D', v: 5 },
    ];
    expect(sortRows(rows, 'v', 'desc').map(r => r.player_name)).toEqual(['D', 'A', 'B', 'C']);
    expect(sortRows(rows, 'v', 'asc').map(r => r.player_name)).toEqual(['A', 'B', 'D', 'C']);
  });

  it('knows which way is better', () => {
    expect(naturalDir('draw', 'avg_opp_rank')).toBe('asc');
    expect(naturalDir('activity', 'wins')).toBe('desc');
  });

  it('says what stands behind a figure', () => {
    const board = (id: string) => BOARDS.find(b => b.id === id)!;
    expect(rowDetail(board('draw_strength'), { player_name: 'x', tournament: 'Monte Carlo Masters', year: 2026 })).toBe('Monte Carlo Masters 2026');
    expect(rowDetail(board('streak'), { player_name: 'x', start_date: '2026-03-04', end_date: '2026-05-25' })).toBe('4 Mar to 25 May 2026');
    expect(rowDetail(board('streak'), { player_name: 'x', start_date: '2025-11-04', end_date: '2026-05-25' })).toBe('4 Nov 2025 to 25 May 2026');
    expect(rowDetail(board('streak'), { player_name: 'x', start_date: '2026-03-04', end_date: null })).toBe('since 4 Mar 2026');
    expect(rowDetail(board('win_pct'), { player_name: 'x', matches: 47, wins: 44 })).toBe('44–3');
    expect(rowDetail(board('ace_pct'), { player_name: 'x', n_matches: 27 })).toBe('27 matches');
  });

  const rows = (...v: (number | null)[]): Row[] => v.map((x, i) => ({ player_name: `P${i}`, titles: x }));

  it('finds the leaders, ties included, and who is next', () => {
    const titles = BOARDS.find(b => b.id === 'titles')!;
    const sorted = ranked(rows(4, 6, null, 6, 4, 3), titles);
    expect(sorted.map(r => r.titles)).toEqual([6, 6, 4, 4, 3]);
    expect(places(sorted, 'titles')).toEqual([1, 1, 3, 3, 5]);
    const lead = leadOf(sorted, 'titles')!;
    expect([lead.leaders.length, lead.value, lead.next.length, lead.nextValue]).toEqual([2, 6, 2, 4]);
    expect(leadOf(ranked(rows(6, 6), titles), 'titles')).toMatchObject({ next: [], nextValue: null });
    expect(leadOf([], 'titles')).toBeNull();
  });

  it('puts every player on one scale', () => {
    const aces = spread([1.6, 8.4, 8.4, 18.4])!;
    expect([aces.lo, aces.hi, aces.median]).toEqual([0, 20, 8.4]);
    expect(aces.ticks).toEqual([0, 5, 10, 15, 20]);
    expect(aces.marks.find(m => m.value === 8.4)?.count).toBe(2);
    // Figures far from zero get the room.
    expect(spread([55.2, 60, 71.6])!.lo).toBeGreaterThanOrEqual(50);
    expect(spread([3])!.hi).toBeGreaterThan(3);
    expect(spread([])).toBeNull();
  });
});
