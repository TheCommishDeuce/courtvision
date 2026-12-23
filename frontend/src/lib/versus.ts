/** Pure helpers for the Matchup page. */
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

/** Oldest first. The dates are the events' first days, so two meetings at one event need the round. */
const ROUND_ORDER = ['Q1', 'Q2', 'Q3', 'Q4', 'R128', 'R64', 'ER', 'R32', 'R16', 'RR', 'QF', 'SF', 'BR', 'F'];
export const oldestFirst = (matches: readonly H2HRow[]): H2HRow[] =>
  [...matches].sort((x, y) => x.date.localeCompare(y.date) || ROUND_ORDER.indexOf(x.round) - ROUND_ORDER.indexOf(y.round));

/** The lead after each meeting: positive while `a` is ahead. */
export function runningLead(meetings: readonly H2HRow[], a: string): number[] {
  let lead = 0;
  return meetings.map(m => (lead += m.winner_name === a ? 1 : -1));
}

export interface SideFact {
  title: string;
  detail: string;
}

const eventYear = (m: H2HRow) => `${m.tournament.replace(/ Masters$/, '')} ${m.date.slice(0, 4)}`;

/** The most telling thing to say beside one player's tally. `meetings` oldest first. */
export function sideFact(meetings: readonly H2HRow[], player: string): SideFact {
  const n = meetings.length;
  const lead = runningLead(meetings, player);
  const now = lead[n - 1];
  const latest = [...meetings].reverse();
  const other = latest.findIndex(m => m.winner_name !== player);
  const run = other < 0 ? n : other;
  const count = `${n} ${n === 1 ? 'meeting' : 'meetings'}, walkovers excluded`;
  if (now > 0) {
    if (now === n) return { title: n === 1 ? 'Won their only meeting' : `Won all ${n}`, detail: 'walkovers excluded' };
    return { title: `Leads by ${now}`, detail: run > 1 ? `won the last ${run} of ${n} meetings` : count };
  }
  if (now === 0) return { title: 'Level', detail: run > 1 ? `won the last ${run} of ${n} meetings` : count };
  if (run > 1) return { title: `Won the last ${run}`, detail: `since ${eventYear(latest[run - 1])}` };
  const best = Math.max(...lead);
  if (best > 1) return { title: `Once led by ${best}`, detail: `after ${eventYear(meetings[lead.indexOf(best)])}` };
  const won = latest.find(m => m.winner_name === player);
  if (!won) return { title: 'Has not won', detail: `in ${n} ${n === 1 ? 'meeting' : 'meetings'}` };
  return { title: run === 1 ? 'Won the last meeting' : 'Last win', detail: eventYear(won) };
}

export interface CareerFigure {
  value: number | null | undefined;
  /** "432–123", beside a percentage that comes from a record. */
  record?: string;
}

export interface CareerLine {
  label: string;
  kind: 'pct' | 'count' | 'rank';
  a: CareerFigure;
  b: CareerFigure;
  /** Percentage points between two percentages, as the rounded figures show them. */
  gap: number | null;
  /** Whose figure is better. A gap under one point is not a lead. */
  ahead: 'a' | 'b' | null;
}

const known = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const tenth = (v: number) => Math.round(v * 10) / 10;

export function careerLine(label: string, kind: CareerLine['kind'], a: CareerFigure, b: CareerFigure): CareerLine {
  const both = known(a.value) && known(b.value);
  const gap = both && kind === 'pct' ? tenth(Math.abs(tenth(a.value!) - tenth(b.value!))) : null;
  let ahead: CareerLine['ahead'] = null;
  if (both && a.value !== b.value && (gap == null || gap >= 1)) {
    ahead = (kind === 'rank' ? a.value! < b.value! : a.value! > b.value!) ? 'a' : 'b';
  }
  return { label, kind, a, b, gap, ahead };
}
