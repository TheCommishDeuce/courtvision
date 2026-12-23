/** Pure helpers for the Tournament page: the draw, and the editions around a missing one. */
import type { TournamentMatchRow, TournamentRoundGroup } from '../types/tennis';

/** Final first; qualifying last, latest qualifying round first. */
const ORDER = ['F', 'BR', 'SF', 'QF', 'RR', 'R16', 'R32', 'R64', 'R128', 'Q4', 'Q3', 'Q2', 'Q1', 'ER'];
/** The rounds that halve, latest first. */
const KNOCKOUT = ['F', 'SF', 'QF', 'R16', 'R32', 'R64', 'R128'];
const QUALIFYING = new Set(['Q1', 'Q2', 'Q3', 'Q4', 'ER']);

export const isQualifying = (round: string): boolean => QUALIFYING.has(round);

const rank = (r: string) => (ORDER.indexOf(r) < 0 ? 50 : ORDER.indexOf(r));

/**
 * The first days of the editions in a set of rounds, latest first. One name can
 * hold several a year: Brisbane in January and December, a weekly ITF event.
 */
export const starts = (groups: readonly TournamentRoundGroup[]): string[] =>
  [...new Set(groups.filter(g => g.round === 'F').flatMap(g => g.matches.map(m => m.date?.slice(0, 10) ?? '')))]
    .filter(Boolean).sort().reverse();

export const startingOn = (groups: readonly TournamentRoundGroup[], date: string): TournamentRoundGroup[] =>
  groups
    .map(g => ({ ...g, matches: g.matches.filter(m => m.date?.slice(0, 10) === date) }))
    .filter(g => g.matches.length > 0);

export interface DrawRound {
  round: string;
  /** Left to right: each match below the two halves it fed; null where the data has none (a bye, mostly). */
  cells: (TournamentMatchRow | null)[];
  /** Every match of the round, in the same order. */
  matches: TournamentMatchRow[];
}

export interface Draw {
  /** The one final, or null when there is none, or several (team events). */
  final: TournamentMatchRow | null;
  /** Latest round first, the final left out when the draw hangs from it. */
  rounds: DrawRound[];
}

/**
 * The draw, arranged by who beat whom on the way to the final. The data has no
 * draw positions, so this is the only order it supports.
 */
export function buildDraw(groups: readonly TournamentRoundGroup[], showQualifying: boolean): Draw {
  const shown = groups.filter(g => showQualifying || !isQualifying(g.round)).sort((a, b) => rank(a.round) - rank(b.round));
  const of = (round: string) => shown.find(g => g.round === round)?.matches ?? [];
  const finals = of('F');
  const final = finals.length === 1 ? finals[0] : null;
  const placed = new Map<string, DrawRound>();
  if (final) {
    // Who stood in each slot after the round above. A missing match keeps its winner's place.
    let players: (string | null)[] = [final.winner_name, final.loser_name];
    for (const round of KNOCKOUT.slice(1)) {
      const matches = of(round);
      const left = new Set(matches);
      const cells = players.map(p => {
        const m = p == null ? undefined : [...left].find(x => x.winner_name === p);
        if (m) left.delete(m);
        return m ?? null;
      });
      players = cells.flatMap((m, i) => (m ? [m.winner_name, m.loser_name] : [players[i], null]));
      if (matches.length) placed.set(round, { round, cells, matches: [...cells.filter(m => m != null), ...left] });
    }
  }
  return {
    final,
    rounds: shown
      .filter(g => !(final && g.round === 'F'))
      .map(g => placed.get(g.round) ?? { round: g.round, cells: g.matches, matches: g.matches }),
  };
}

/** The round listed first: the earliest with a readable number of matches. */
export function openingRound(rounds: readonly DrawRound[]): string | undefined {
  const main = rounds.filter(r => !isQualifying(r.round));
  return (main.filter(r => r.matches.length <= 8).at(-1) ?? main[0] ?? rounds[0])?.round;
}

/** The editions either side of a missing year. */
export function nearestYears(years: number[], year: number): number[] {
  const before = years.filter(y => y < year).at(-1);
  const after = years.find(y => y > year);
  return [before, after].filter((y): y is number => y != null);
}
