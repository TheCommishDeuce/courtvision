/**
 * The stored score ("6-4 6-7(5) 3-1 RET"), read into sets for the two score lines.
 * Scores are stored from the match winner's side. The parser never corrects
 * the data: what it cannot read is shown as the stored text.
 */
export interface SetScore {
  /** Games of the match winner and of the match loser. */
  winner: number;
  loser: number;
  /** Points of the set's loser in the tiebreak, as stored. */
  tiebreak: string | null;
  /** Who took the set; null when it was not finished. */
  taken: 'winner' | 'loser' | null;
}

export interface ParsedScore {
  sets: SetScore[];
  /** How the match ended early, in the short form shown after the last set. */
  ending: string | null;
}

const SET = /\[?(\d{1,2})-(\d{1,2})\]?(?:\(([\d-]+)\))?/g;

const ENDINGS: [RegExp, string][] = [
  [/\bRET\b|\bRE\b/i, 'RET'],
  [/W\/O|\bWALKOVER\b/i, 'W/O'],
  [/\bDEF\b|\bDEFAULT\b/i, 'DEF'],
  [/\bABD\b|\bABANDONED\b|\bUNFINISHED\b/i, 'ABD'],
];

/** A set that cannot have been stopped halfway: 6 with a lead of two, 7, or a match tiebreak. */
function finished(a: number, b: number): boolean {
  const hi = Math.max(a, b);
  return hi >= 7 || (hi === 6 && Math.abs(a - b) >= 2);
}

export function parseScore(score: string | null | undefined): ParsedScore {
  const text = score ?? '';
  const ending = ENDINGS.find(([re]) => re.test(text))?.[1] ?? null;
  const found = [...text.matchAll(SET)];
  const sets = found.map((m, i): SetScore => {
    const winner = Number(m[1]);
    const loser = Number(m[2]);
    const open = winner === loser || (ending != null && i === found.length - 1 && !finished(winner, loser));
    return { winner, loser, tiebreak: m[3] ?? null, taken: open ? null : winner > loser ? 'winner' : 'loser' };
  });
  return { sets, ending };
}

/** What stands in for the sets when the score holds no sets. */
export function scoreNote(score: string | null | undefined): string {
  const { sets, ending } = parseScore(score);
  if (sets.length) return '';
  return ending === 'W/O' ? 'Walkover' : 'No score';
}

/**
 * The upset noted on screen is stricter than the database's `is_upset` (any
 * lower-ranked winner): the winner's rank number is at least double the
 * loser's, and 20 or more higher.
 */
export function upsetGap(winnerRank: number | null | undefined, loserRank: number | null | undefined): number | null {
  if (!winnerRank || !loserRank) return null;
  const gap = Math.round(winnerRank - loserRank);
  return gap >= 20 && winnerRank >= 2 * loserRank ? gap : null;
}

/** What a list of matches needs so that its scores line up: set columns, and room for RET or DEF. */
export function scoreLayout(scores: readonly string[]): { columns: number; ending: boolean } {
  const all = scores.map(parseScore);
  return {
    columns: all.reduce((n, s) => Math.max(n, s.sets.length), 3),
    ending: all.some(s => s.ending != null && s.sets.length > 0),
  };
}
