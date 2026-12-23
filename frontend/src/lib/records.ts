/**
 * The Records board registry (brief 03-screens/records.md). Every board is a
 * top ten of one column of one source; its "Full table" is the whole source
 * sorted by that column. Adding a board is one entry in BOARDS.
 */
import { MIN_COUNT_MATCHES, MIN_RATE_MATCHES } from './constants';
import { fmtDate, fmtInt, fmtPct, record } from './format';

export type SourceId = 'activity' | 'serve' | 'return' | 'streaks' | 'draw';
export type Fmt = 'count' | 'pct' | 'rank' | 'avg' | 'year' | 'text' | 'date';
export type Row = Record<string, unknown> & { player_name: string; tour?: string };

export interface GroupDef {
  id: 'winning' | 'serve' | 'return';
  title: string;
  question: string;
  /** For the one-line strip on phones. */
  short: string;
}

export const GROUPS: GroupDef[] = [
  { id: 'winning', title: 'Winning', short: 'Winning', question: 'Who wins most, and who wins from behind?' },
  { id: 'serve', title: 'On serve', short: 'On serve', question: 'Who is hardest to break?' },
  { id: 'return', title: 'On return and margins', short: 'On return', question: 'Who breaks, and who runs away with sets?' },
];

export interface BoardDef {
  id: string;
  group: GroupDef['id'];
  title: string;
  /** What the figure is, in one line. */
  about: string;
  source: SourceId;
  key: string;
  fmt: Fmt;
  /** 'asc' when lower is better (draw strength: a lower average rank is tougher). */
  dir?: 'asc' | 'desc';
  /** Who qualifies, or what is counted. */
  foot: string;
}

const MIN_COUNT = `At least ${MIN_COUNT_MATCHES} matches`;
const MIN_RATE = `At least ${MIN_RATE_MATCHES} matches with point data`;

/** The first board of each group is shown open. */
export const BOARDS: BoardDef[] = [
  { id: 'titles', group: 'winning', title: 'Most titles', about: 'Finals won', source: 'activity', key: 'titles', fmt: 'count', foot: MIN_COUNT },
  { id: 'win_pct', group: 'winning', title: 'Best win %', about: 'Matches won as a share of matches played', source: 'activity', key: 'win_pct', fmt: 'pct', foot: MIN_COUNT },
  { id: 'wins', group: 'winning', title: 'Most wins', about: 'Matches won', source: 'activity', key: 'wins', fmt: 'count', foot: MIN_COUNT },
  { id: 'streak', group: 'winning', title: 'Longest win streak', about: 'Consecutive matches won', source: 'streaks', key: 'streak_length', fmt: 'count', foot: 'Consecutive wins' },
  { id: 'upset_wins', group: 'winning', title: 'Upset wins', about: 'Wins over a higher-ranked player', source: 'activity', key: 'upset_wins', fmt: 'count', foot: 'Beat a higher-ranked player' },
  { id: 'comebacks', group: 'winning', title: 'Comebacks from a set down', about: 'Matches won after losing the first set', source: 'activity', key: 'comebacks', fmt: 'count', foot: MIN_COUNT },
  { id: 'finals', group: 'winning', title: 'Most finals', about: 'Finals played', source: 'activity', key: 'finals', fmt: 'count', foot: MIN_COUNT },
  { id: 'matches', group: 'winning', title: 'Most matches', about: 'Matches played, walkovers excluded', source: 'activity', key: 'matches', fmt: 'count', foot: MIN_COUNT },

  { id: 'total_aces', group: 'serve', title: 'Most aces', about: 'Aces in matches with point statistics', source: 'serve', key: 'total_aces', fmt: 'count', foot: MIN_RATE },
  { id: 'ace_pct', group: 'serve', title: 'Ace %', about: 'Aces as a share of all serve points', source: 'serve', key: 'ace_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'first_in_pct', group: 'serve', title: '1st serve in %', about: 'First serves that landed in', source: 'serve', key: 'first_in_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'first_win_pct', group: 'serve', title: '1st serve won %', about: 'Points won when the first serve was in', source: 'serve', key: 'first_win_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'second_win_pct', group: 'serve', title: '2nd serve won %', about: 'Points won on the second serve', source: 'serve', key: 'second_win_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'bp_saved_pct', group: 'serve', title: 'Break points saved %', about: 'Break points saved as a share of those faced', source: 'serve', key: 'bp_saved_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'tb_won', group: 'serve', title: 'Tiebreaks won', about: 'Tiebreaks won', source: 'activity', key: 'tb_won', fmt: 'count', foot: MIN_COUNT },
  { id: 'tb_played', group: 'serve', title: 'Tiebreaks played', about: 'Tiebreaks played, won or lost', source: 'activity', key: 'tb_played', fmt: 'count', foot: MIN_COUNT },

  { id: 'first_return_win_pct', group: 'return', title: '1st return won %', about: 'Points won against the opponent’s first serve', source: 'return', key: 'first_return_win_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'second_return_win_pct', group: 'return', title: '2nd return won %', about: 'Points won against the opponent’s second serve', source: 'return', key: 'second_return_win_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'bp_converted_pct', group: 'return', title: 'Break points converted %', about: 'Break points won as a share of those played', source: 'return', key: 'bp_converted_pct', fmt: 'pct', foot: MIN_RATE },
  { id: 'draw_strength', group: 'return', title: 'Toughest draw won', about: 'Average rank of the opponents a champion beat. Lower is tougher', source: 'draw', key: 'avg_opp_rank', fmt: 'avg', dir: 'asc', foot: 'Average rank of opponents beaten, lower is tougher' },
  { id: 'bagels_given', group: 'return', title: 'Bagels given', about: '6–0 sets won', source: 'activity', key: 'bagels_given', fmt: 'count', foot: '6–0 sets won' },
  { id: 'bagels_received', group: 'return', title: 'Bagels received', about: '6–0 sets lost', source: 'activity', key: 'bagels_received', fmt: 'count', foot: '6–0 sets lost' },
  { id: 'breadsticks_given', group: 'return', title: 'Breadsticks given', about: '6–1 sets won', source: 'activity', key: 'breadsticks_given', fmt: 'count', foot: '6–1 sets won' },
  { id: 'breadsticks_received', group: 'return', title: 'Breadsticks received', about: '6–1 sets lost', source: 'activity', key: 'breadsticks_received', fmt: 'count', foot: '6–1 sets lost' },
];

/** Keeps a title's % from wrapping alone. */
export const unbroken = (title: string): string => title.replace(/ %$/, '\u00a0%');

export const boardById = (id: string | null | undefined): BoardDef | undefined =>
  id ? BOARDS.find(b => b.id === id) : undefined;

export interface ColumnDef {
  key: string;
  label: string;
  fmt: Fmt;
  /** Lower is better, so the natural sort is ascending. */
  asc?: boolean;
}

/** Full-table columns per source, after rank and player. */
export const COLUMNS: Record<SourceId, ColumnDef[]> = {
  activity: [
    { key: 'matches', label: 'Matches', fmt: 'count' },
    { key: 'wins', label: 'Wins', fmt: 'count' },
    { key: 'win_pct', label: 'Win %', fmt: 'pct' },
    { key: 'titles', label: 'Titles', fmt: 'count' },
    { key: 'finals', label: 'Finals', fmt: 'count' },
    { key: 'tb_won', label: 'TB won', fmt: 'count' },
    { key: 'tb_played', label: 'TB played', fmt: 'count' },
    { key: 'upset_wins', label: 'Upsets', fmt: 'count' },
    { key: 'comebacks', label: 'Comebacks', fmt: 'count' },
    { key: 'bagels_given', label: '6–0 won', fmt: 'count' },
    { key: 'bagels_received', label: '6–0 lost', fmt: 'count' },
    { key: 'breadsticks_given', label: '6–1 won', fmt: 'count' },
    { key: 'breadsticks_received', label: '6–1 lost', fmt: 'count' },
  ],
  serve: [
    { key: 'n_matches', label: 'Matches', fmt: 'count' },
    { key: 'total_aces', label: 'Aces', fmt: 'count' },
    { key: 'ace_pct', label: 'Ace %', fmt: 'pct' },
    { key: 'first_in_pct', label: '1st in %', fmt: 'pct' },
    { key: 'first_win_pct', label: '1st won %', fmt: 'pct' },
    { key: 'second_win_pct', label: '2nd won %', fmt: 'pct' },
    { key: 'bp_saved_pct', label: 'BP saved %', fmt: 'pct' },
  ],
  return: [
    { key: 'n_matches', label: 'Matches', fmt: 'count' },
    { key: 'first_return_win_pct', label: '1st return won %', fmt: 'pct' },
    { key: 'second_return_win_pct', label: '2nd return won %', fmt: 'pct' },
    { key: 'bp_converted_pct', label: 'BP converted %', fmt: 'pct' },
  ],
  streaks: [
    { key: 'streak_length', label: 'Streak', fmt: 'count' },
    { key: 'start_date', label: 'Start', fmt: 'date' },
    { key: 'end_date', label: 'End', fmt: 'date' },
  ],
  draw: [
    { key: 'tournament', label: 'Tournament', fmt: 'text' },
    { key: 'year', label: 'Year', fmt: 'year' },
    { key: 'surface', label: 'Surface', fmt: 'text' },
    { key: 'avg_opp_rank', label: 'Average rank', fmt: 'avg', asc: true },
    { key: 'matches_won', label: 'Wins', fmt: 'count' },
    { key: 'best_opp_beaten', label: 'Best beaten', fmt: 'rank', asc: true },
  ],
};

export function formatValue(v: unknown, fmt: Fmt): string {
  if (v == null || v === '') return '—';
  if (fmt === 'text') return String(v);
  if (fmt === 'date') return typeof v === 'string' ? fmtDate(v) : '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (fmt === 'pct') return fmtPct(n);
  if (fmt === 'rank') return `#${Math.round(n)}`;
  if (fmt === 'avg') return n.toFixed(1);
  if (fmt === 'year') return String(Math.round(n));
  return fmtInt(n);
}

/** What stands behind a figure: the matches it was made in, the dates of a run, the event of a draw. */
export function rowDetail(board: Pick<BoardDef, 'source' | 'key'>, r: Row): string {
  const n = Number(r.n_matches ?? r.matches);
  switch (board.source) {
    case 'streaks': {
      const from = fmtDate(String(r.start_date ?? ''));
      if (!r.end_date) return `since ${from}`;
      const to = fmtDate(String(r.end_date));
      return `${from.slice(-4) === to.slice(-4) ? from.slice(0, -5) : from} to ${to}`;
    }
    case 'draw':
      return `${r.tournament ?? ''} ${r.year ?? ''}`.trim();
    case 'activity':
      if (board.key === 'win_pct' || board.key === 'matches') return record(Number(r.wins), n - Number(r.wins)).wl;
      return `${fmtInt(n)} matches`;
    default:
      return `${fmtInt(n)} matches`;
  }
}

/** Sort rows by a column; blanks always last. Stable for ties (by player name). */
export function sortRows(rows: Row[], key: string, dir: 'asc' | 'desc'): Row[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    const na = va == null || va === '';
    const nb = vb == null || vb === '';
    if (na || nb) return na === nb ? 0 : na ? 1 : -1;
    const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
    return cmp * sign || a.player_name.localeCompare(b.player_name);
  });
}

export const naturalDir = (source: SourceId, key: string): 'asc' | 'desc' =>
  COLUMNS[source].find(c => c.key === key)?.asc ? 'asc' : BOARDS.find(b => b.source === source && b.key === key)?.dir ?? 'desc';

/** A board's rows, best first, without those that have no figure. */
export const ranked = (rows: Row[], board: BoardDef): Row[] =>
  sortRows(rows.filter(r => r[board.key] != null && r[board.key] !== ''), board.key, board.dir ?? 'desc');

/** Shared places: 1, 1, 3. `sorted` best first. */
export function places(sorted: readonly Row[], key: string): number[] {
  const out: number[] = [];
  sorted.forEach((r, i) => out.push(i > 0 && r[key] === sorted[i - 1][key] ? out[i - 1] : i + 1));
  return out;
}

export interface Lead {
  /** Everyone on the best figure, and everyone on the next. */
  leaders: Row[];
  value: number;
  next: Row[];
  nextValue: number | null;
}

/** Who leads a board, and by how much. Null when nobody qualifies. */
export function leadOf(sorted: readonly Row[], key: string): Lead | null {
  if (!sorted.length) return null;
  const value = Number(sorted[0][key]);
  const leaders = sorted.filter(r => Number(r[key]) === value);
  const rest = sorted.slice(leaders.length);
  const nextValue = rest.length ? Number(rest[0][key]) : null;
  return { leaders, value, next: rest.filter(r => Number(r[key]) === nextValue), nextValue };
}

export interface Spread {
  lo: number;
  hi: number;
  ticks: number[];
  median: number;
  /** One mark per figure, with how many players share it. */
  marks: { value: number; count: number }[];
}

/** Every qualifying player on one scale, so a leader can be read against the rest. */
export function spread(values: readonly number[]): Spread | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const min = v[0];
  const max = v[v.length - 1];
  // From zero when the figures come near it; else from just under the lowest.
  const base = min > max * 0.45 ? min : 0;
  const raw = Math.max(max - base, max * 0.05, 0.5) / 5;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * ten).find(s => s >= raw)!;
  const lo = Math.floor(base / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => Number((lo + i * step).toFixed(2)));
  const counts = new Map<number, number>();
  for (const x of v) counts.set(x, (counts.get(x) ?? 0) + 1);
  const mid = v.length >> 1;
  return {
    lo, hi, ticks,
    median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2,
    marks: [...counts].map(([value, count]) => ({ value, count })),
  };
}
