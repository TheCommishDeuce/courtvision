/** Pure helpers for the Matchup page (prototype/Versus.dc.html). */
import type { ByLevel, BySurface, H2HRow } from '../types/tennis';
import { surname } from './format';

/** Short names for headers: surnames, unless the two share one (the Williams sisters). */
export function shortNames(a: string, b: string): [string, string] {
  if (surname(a) !== surname(b)) return [surname(a), surname(b)];
  const initial = (n: string) => `${n[0]}. ${surname(n)}`;
  return initial(a) !== initial(b) ? [initial(a), initial(b)] : [a, b];
}

export interface SplitLine {
  label: string;
  a: number;
  b: number;
}

/** Pivot the API's (key, winner, wins) rows into one line per surface / level; unmet combinations are absent. */
export function pivotWins<T extends BySurface | ByLevel>(
  rows: T[], key: (r: T) => string, a: string, b: string, order: string[] = [],
): SplitLine[] {
  const by = new Map<string, SplitLine>();
  for (const r of rows) {
    const label = key(r);
    if (!label) continue;
    const line = by.get(label) ?? { label, a: 0, b: 0 };
    if (r.winner_name === a) line.a += r.wins;
    else if (r.winner_name === b) line.b += r.wins;
    by.set(label, line);
  }
  const rank = (l: string) => (order.indexOf(l) < 0 ? 99 : order.indexOf(l));
  return [...by.values()]
    .filter(l => l.a + l.b > 0)
    .sort((x, y) => rank(x.label) - rank(y.label) || (y.a + y.b) - (x.a + x.b));
}

/** The dates are the events' first days, so two meetings at one event need the round. */
const ROUND_ORDER = ['Q1', 'Q2', 'Q3', 'Q4', 'R128', 'R64', 'ER', 'R32', 'R16', 'RR', 'QF', 'SF', 'BR', 'F'];
export const newestFirst = (matches: readonly H2HRow[]): H2HRow[] =>
  [...matches].sort((x, y) => y.date.localeCompare(x.date) || ROUND_ORDER.indexOf(y.round) - ROUND_ORDER.indexOf(x.round));

/** The lead after each meeting, positive while `a` is ahead. `meetings` oldest first. */
export function runningLead(meetings: readonly H2HRow[], a: string): number[] {
  let lead = 0;
  return meetings.map(m => (lead += m.winner_name === a ? 1 : -1));
}

/** Each year at its first meeting, leaving out those under `gap` meetings after the last one kept. */
export function spacedYears(meetings: readonly H2HRow[], gap: number): [year: string, at: number][] {
  const out: [string, number][] = [];
  let year = '';
  meetings.forEach((m, i) => {
    const y = m.date.slice(0, 4);
    if (y === year) return;
    year = y;
    if (!out.length || i - out[out.length - 1][1] >= gap) out.push([y, i]);
  });
  return out;
}

export interface MeetingFacts {
  first: H2HRow;
  last: H2HRow;
  /** Consecutive wins by the winner of the latest meeting. */
  run: number;
  runSince: H2HRow;
}

/** `matches` newest first. */
export function meetingFacts(matches: H2HRow[]): MeetingFacts | null {
  if (!matches.length) return null;
  const last = matches[0];
  let run = 0;
  while (run < matches.length && matches[run].winner_name === last.winner_name) run += 1;
  return { first: matches[matches.length - 1], last, run, runSince: matches[run - 1] };
}

export interface CareerLine {
  label: string;
  a: string;
  b: string;
  /** Which side has the better figure, if both are known. */
  better: 'a' | 'b' | null;
}

export function compareLine(
  label: string, va: number | null | undefined, vb: number | null | undefined,
  fmt: (v: number) => string, lowerIsBetter = false, display?: [string, string],
): CareerLine {
  const has = va != null && vb != null && Number.isFinite(va) && Number.isFinite(vb);
  let better: CareerLine['better'] = null;
  if (has && va !== vb) better = (lowerIsBetter ? va < vb : va > vb) ? 'a' : 'b';
  return {
    label,
    a: display?.[0] ?? (va == null ? '—' : fmt(va)),
    b: display?.[1] ?? (vb == null ? '—' : fmt(vb)),
    better,
  };
}
