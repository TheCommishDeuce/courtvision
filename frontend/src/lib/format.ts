/** Number, date and record formatting (docs/design-brief/05-constraints.md). */

const INT = new Intl.NumberFormat('en-US');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Counts get thousands separators; years never do (pass them through String). */
export const fmtInt = (n: number | null | undefined): string => (n == null ? '—' : INT.format(n));

export const fmtPct = (x: number | null | undefined, digits = 1): string =>
  x == null || !Number.isFinite(x) ? '—' : `${x.toFixed(digits)}%`;

/** "2026-08-10" or "2026-08-10T00:00:00" → "10 Aug 2026". Read as a calendar date: no time zone shift. */
export function fmtDate(iso: string | null | undefined): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return '—';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** "2026-08-10" → "10 Aug": for lists that are all recent. */
export function fmtDayMonth(iso: string | null | undefined): string {
  const m = iso ? /^\d{4}-(\d{2})-(\d{2})/.exec(iso) : null;
  return m ? `${Number(m[2])} ${MONTHS[Number(m[1]) - 1]}` : '—';
}

/** Minutes → "h:mm". */
export function fmtDuration(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return '—';
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Rank shown beside a name: "(3)"; unknown is empty, never 0. */
export const fmtRankParen = (rank: number | null | undefined): string =>
  rank == null || !Number.isFinite(rank) || rank <= 0 ? '' : `(${Math.round(rank)})`;

/** Rank as a figure: "#3"; unknown is "—". */
export const fmtRank = (rank: number | null | undefined): string =>
  rank == null || !Number.isFinite(rank) || rank <= 0 ? '—' : `#${Math.round(rank)}`;

/** Fewer matches than this and a record is marked "low sample". */
export const LOW_SAMPLE = 10;

export interface RecordFigures {
  pct: string;
  wl: string;
  total: number;
  low: boolean;
}

export function record(wins: number, losses: number): RecordFigures {
  const total = wins + losses;
  return {
    pct: total ? fmtPct((wins / total) * 100) : '—',
    wl: `${fmtInt(wins)}–${fmtInt(losses)}`,
    total,
    low: total < LOW_SAMPLE,
  };
}

const ROUND_NAME: Record<string, string> = {
  F: 'Final', SF: 'Semifinal', QF: 'Quarterfinal', R16: 'Round of 16', R32: 'Round of 32', R64: 'Round of 64',
  R128: 'Round of 128', RR: 'Round robin', BR: 'Third place', ER: 'Early round',
  Q1: 'Qualifying 1', Q2: 'Qualifying 2', Q3: 'Qualifying 3', Q4: 'Qualifying 4',
};

export const roundName = (round: string): string => ROUND_NAME[round] ?? round;

/** The round as a heading over its matches. */
export const roundTitle = (round: string): string =>
  ({ SF: 'Semifinals', QF: 'Quarterfinals', R128: 'First round' })[round] ?? roundName(round);

const PARTICLES = new Set(['de', 'del', 'della', 'di', 'da', 'dos', 'du', 'van', 'von', 'der', 'den', 'ter', 'la', 'le', 'el']);

/** The last name with its particles: "De Minaur", "Van De Zandschulp". Double surnames cannot be told from middle names. */
export function surname(name: string): string {
  const words = name.split(' ');
  let from = words.length - 1;
  while (from > 1 && PARTICLES.has(words[from - 1].toLowerCase())) from -= 1;
  return words.slice(from).join(' ');
}

/** Raw codes that old matches still carry instead of a level name: E and QS are professional events before the tour. */
const LEVEL_NAME: Record<string, string> = { E: 'Other events', QS: 'Other events', J: 'Juniors', '20': 'ITF' };

/**
 * A level as the site names it: the WTA's top tier is "WTA 1000". What the
 * data calls the men's "Qualifying" level is 1957–1978 events that were
 * played to a final, so those are "Other events" too.
 */
export function levelLabel(level: string | null | undefined, tour?: string | null): string {
  if (!level) return '';
  if (level === 'Masters 1000' && tour === 'F') return 'WTA 1000';
  if (level === 'Qualifying' && tour === 'M') return LEVEL_NAME.QS;
  return LEVEL_NAME[level] ?? level;
}

/** The data stores the day an event started, not the day of the match, so dates say so. */
export const began = (iso: string | null | undefined): string => `began ${fmtDate(iso)}`;

export const tourLabel = (tour: string | null | undefined): string => (tour === 'F' ? 'WTA' : tour === 'M' ? 'ATP' : '');

/** "courtvision, data through 10 Aug 2026, <url>" — for Copy citation. */
export const citation = (url: string, dataThrough?: string | null): string =>
  `courtvision, data through ${dataThrough ? fmtDate(dataThrough) : 'latest update'}, ${url}`;
