/** Pure helpers for the Player page's figures: season ladder, career figure, surface table. */
import type { HeatmapCell, PlayerMatchRow, RankHistoryPoint, WinPctRow } from '../types/tennis';
import type { Tour } from './filters';
import { parseScore } from './score';

/** The first ranking list in the data, by tour. Nobody has a rank before it. */
export const RANKINGS_BEGIN: Record<Tour, string> = { M: '1973-08-29', F: '1984-01-02' };

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(iso.slice(0, 10));

/** No match for two years: the page leads with the career instead of recent form. */
export function isFinished(lastMatch: string | null | undefined, dataThrough: string | null | undefined): boolean {
  if (!lastMatch || !dataThrough) return false;
  return time(dataThrough) - time(lastMatch) > 2 * 365 * DAY;
}

/**
 * A name set large, on lines that break where a person would break it. A word
 * over nine letters doesn't fit the display size on a phone or in half a page.
 */
export function displayName(name: string): { lines: string[]; long: boolean } {
  const words = name.split(' ');
  const lines = words.length > 1 ? [words[0], words.slice(1).join(' ')] : words;
  return { lines, long: words.some(w => w.length > 9) || lines.some(l => l.length > 14) };
}

// ── Season ladder ──────────────────────────────────────────────────────────

const ROUND_ORDER = ['Q1', 'Q2', 'Q3', 'Q4', 'R128', 'R64', 'ER', 'R32', 'R16', 'RR', 'QF', 'SF', 'BR', 'F'];

export interface LadderEvent {
  key: string;
  tournament: string;
  surface: string;
  year: string;
  /** One per match played, first round first. */
  matches: { round: string; won: boolean }[];
  title: boolean;
  /** "Won", or the round the event ended in. */
  result: string;
}

/** The events behind a list of matches, oldest first. Walkovers decide a title but are not matches played. */
export function seasonLadder(rows: readonly PlayerMatchRow[]): LadderEvent[] {
  const events = new Map<string, PlayerMatchRow[]>();
  for (const r of rows) {
    const key = `${r.date.slice(0, 10)}|${r.tournament}`;
    events.set(key, [...(events.get(key) ?? []), r]);
  }
  return [...events]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, list]) => {
      const ms = [...list].sort((a, b) => ROUND_ORDER.indexOf(a.round) - ROUND_ORDER.indexOf(b.round));
      const last = ms[ms.length - 1];
      const title = last.round === 'F' && last.result === 'W';
      return {
        key,
        tournament: last.tournament,
        surface: last.surface,
        year: key.slice(0, 4),
        matches: ms.filter(m => parseScore(m.score).ending !== 'W/O').map(m => ({ round: m.round, won: m.result === 'W' })),
        title,
        result: title ? 'Won' : last.round,
      };
    });
}

// ── Career figure ──────────────────────────────────────────────────────────

export interface Season {
  year: number;
  wins: number;
  losses: number;
}

/** Every year from the first season to the last, with empty ones in between. */
export function seasons(rows: readonly WinPctRow[], from?: number | null, to?: number | null): Season[] {
  const known = new Map(rows.filter(r => r.year != null && r.total > 0).map(r => [r.year!, r]));
  const years = [...known.keys()].filter(y => (from == null || y >= from) && (to == null || y <= to));
  if (!years.length) return [];
  const first = Math.min(...years);
  return Array.from({ length: Math.max(...years) - first + 1 }, (_, i) => {
    const r = known.get(first + i);
    return { year: first + i, wins: r?.wins ?? 0, losses: r ? r.total - r.wins : 0 };
  });
}

/** Where a day falls across the years drawn, 0–100. */
export function yearPosition(iso: string, firstYear: number, years: number): number {
  const year = Number(iso.slice(0, 4));
  const start = Date.UTC(year, 0, 1);
  const share = (time(iso) - start) / (Date.UTC(year + 1, 0, 1) - start);
  return ((year - firstYear + share) / years) * 100;
}

export interface RankLine {
  /** In a 100 × 100 box, 1 at the top. */
  path: string;
  gridlines: { rank: number; top: number }[];
  top: (rank: number) => number;
}

/** Rank as steps on a log scale: it holds until the next event says otherwise. */
export function rankLine(points: readonly RankHistoryPoint[], firstYear: number, years: number): RankLine {
  const inside = points.filter(p => {
    const y = Number(p.date.slice(0, 4));
    return p.rank > 0 && y >= firstYear && y < firstYear + years;
  });
  const worst = Math.max(10, ...inside.map(p => p.rank));
  // A little air under the worst rank, so its line is not the edge.
  const floor = worst <= 10 ? 10 : worst * 1.15;
  const top = (rank: number) => (Math.log10(rank) / Math.log10(floor)) * 100;
  let path = '';
  let level = '';
  inside.forEach((p, i) => {
    const x = yearPosition(p.date, firstYear, years).toFixed(2);
    const y = top(p.rank).toFixed(1);
    // Away for a year and a half: nobody held a rank meanwhile.
    const away = i > 0 && time(p.date) - time(inside[i - 1].date) > 550 * DAY;
    if (!path || away) path += `M${x} ${y}`;
    else path += `H${x}${y === level ? '' : `V${y}`}`;
    level = y;
  });
  return { path, top, gridlines: [1, 10, 100, 1000].filter(r => r <= floor).map(rank => ({ rank, top: top(rank) })) };
}

export const firstAtOrBetter = (points: readonly RankHistoryPoint[], rank: number): RankHistoryPoint | undefined =>
  points.find(p => p.rank > 0 && p.rank <= rank);

export interface Milestone {
  label: string;
  rank: number;
  date: string;
}

/** The first event played at each of these ranks, down to the best rank reached. */
export function rankMilestones(points: readonly RankHistoryPoint[]): Milestone[] {
  const ranked = points.filter(p => p.rank > 0);
  if (!ranked.length) return [];
  const best = Math.min(...ranked.map(p => p.rank));
  const out: Milestone[] = [];
  // Several marks passed at one event leave the deepest one.
  const add = (label: string, rank: number, p: RankHistoryPoint) => {
    if (out[out.length - 1]?.date === p.date) out.pop();
    out.push({ label, rank, date: p.date });
  };
  for (const rank of [100, 50, 20, 10]) {
    const p = best < rank ? firstAtOrBetter(ranked, rank) : undefined;
    // Whoever was already there on the first list did not reach it here.
    if (p && p !== ranked[0]) add(`Top ${rank}`, rank, p);
  }
  add(best === 1 ? 'No. 1' : `Best, #${best.toLocaleString('en-US')}`, best, firstAtOrBetter(ranked, best)!);
  return out;
}

export interface Flag extends Milestone {
  left: number;
  top: number;
  /** Which way the label stands off its point. */
  above: boolean;
  before: boolean;
}

/**
 * Place the milestone labels where they cover neither each other nor the line.
 * `width` and `height` are the plot in px, and `left` where it starts. What finds no room is returned in
 * `rest`, for the text under the figure.
 */
export function placeFlags(
  milestones: readonly Milestone[], line: RankLine, points: readonly RankHistoryPoint[],
  firstYear: number, years: number, width: number, height: number, left = 0,
): { flags: Flag[]; rest: Milestone[] } {
  const W = 78;
  const H = 34;
  const GAP = 20;
  type Box = { l: number; r: number; t: number; b: number };
  const hits = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const px = (iso: string) => (yearPosition(iso, firstYear, years) / 100) * width;
  const py = (rank: number) => (line.top(rank) / 100) * height;
  // The step line as thin boxes: along each level, then up or down to the next.
  const steps: Box[] = points.filter(p => p.rank > 0).flatMap((p, i, all) => {
    const next = all[i + 1] ?? p;
    const [x, x2, y, y2] = [px(p.date), px(next.date), py(p.rank), py(next.rank)];
    return [{ l: x, r: x2, t: y - 3, b: y + 3 }, { l: x2 - 2, r: x2 + 2, t: Math.min(y, y2), b: Math.max(y, y2) }];
  });
  const placed: Box[] = [];
  const flags: Flag[] = [];
  const rest: Milestone[] = [];
  // When room is short: the best rank first, then the first marks people ask about.
  const weight = (m: Milestone) => (m === milestones[milestones.length - 1] ? 0 : [100, 10, 20, 50].indexOf(m.rank) + 1);
  for (const m of [...milestones].sort((a, b) => weight(a) - weight(b))) {
    const x = px(m.date);
    const y = py(m.rank);
    const spot = [[false, false], [true, true], [false, true], [true, false]].find(([above, before]) => {
      const t = above ? y - GAP - H : y + GAP;
      const box: Box = { l: before ? x - W : x, r: before ? x : x + W, t, b: t + H };
      if (box.l < left || box.r > width || box.t < -H || box.b > height + 6) return false;
      if (placed.some(p => hits(p, box)) || steps.some(s => hits(s, { ...box, l: box.l + 3, r: box.r - 3 }))) return false;
      placed.push(box, { l: x - 2, r: x + 2, t: above ? t : y, b: above ? y : t + H });
      return true;
    });
    if (spot) flags.push({ ...m, left: (x / width) * 100, top: line.top(m.rank), above: spot[0], before: spot[1] });
    else rest.push(m);
  }
  return { flags, rest: rest.sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Best and last rank per year, for the figure's table. */
export function rankByYear(points: readonly RankHistoryPoint[]): Map<number, { best: number; last: number }> {
  const out = new Map<number, { best: number; last: number }>();
  for (const p of points) {
    if (p.rank <= 0) continue;
    const year = Number(p.date.slice(0, 4));
    out.set(year, { best: Math.min(out.get(year)?.best ?? Infinity, p.rank), last: p.rank });
  }
  return out;
}

// ── Surface × level table ──────────────────────────────────────────────────

/** Level rows, biggest events first. Levels not listed sort after, alphabetically. */
export const LEVEL_ORDER = [
  'Grand Slam', 'Tour Finals', 'Olympics', 'Masters 1000', 'ATP 250/500', 'WTA 500', 'WTA 250', 'WTA',
  'Davis Cup', 'BJK Cup', 'Challenger', 'ITF', 'Qualifying', 'QS', 'E',
];
const SURFACE_ORDER = ['Hard', 'Clay', 'Grass', 'Carpet'];

export const byLevelOrder = (a: string, b: string): number => {
  const ia = LEVEL_ORDER.indexOf(a);
  const ib = LEVEL_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
};

export interface GridCell {
  wins: number;
  total: number;
}

export interface Grid {
  surfaces: string[];
  rows: { level: string; cells: (GridCell | null)[] }[];
  totals: (GridCell | null)[];
}

/** `only` keeps one surface's column, for a page filtered to it. */
export function surfaceLevelGrid(cells: readonly HeatmapCell[], only?: string): Grid {
  const has = (s: string) => cells.some(c => c.surface === s && c.total > 0);
  // Hard, clay and grass always; carpet only for careers that include it.
  const surfaces = SURFACE_ORDER.filter(s => (only ? s === only : s !== 'Carpet' || has('Carpet')));
  const known = cells.filter(c => c.total > 0 && surfaces.includes(c.surface));
  const sum = (list: HeatmapCell[]): GridCell | null => {
    const total = list.reduce((a, c) => a + c.total, 0);
    return total ? { wins: list.reduce((a, c) => a + c.wins, 0), total } : null;
  };
  return {
    surfaces,
    rows: [...new Set(known.map(c => c.level_name))].sort(byLevelOrder).map(level => ({
      level,
      cells: surfaces.map(s => sum(known.filter(c => c.surface === s && c.level_name === level))),
    })),
    totals: surfaces.map(s => sum(known.filter(c => c.surface === s))),
  };
}
