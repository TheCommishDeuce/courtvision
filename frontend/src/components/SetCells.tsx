/**
 * Set cells, the site's signature: two lines, winner above loser, one fixed
 * column per set. The set winner's cell is solid; a tiebreak's score is a
 * small raised figure beside the set loser's games; RET or DEF follows the
 * last set on the loser's line. Assistive tech gets the stored score as text.
 */
import type { CSSProperties, ReactNode } from 'react';
import { fmtRankParen } from '../lib/format';
import { parseScore, scoreNote, type ParsedScore, type SetScore } from '../lib/score';
import { PlayerLink } from './Tags';

type Side = 'winner' | 'loser';

function Cell({ s, side, second }: { s: SetScore; side: Side; second?: boolean }) {
  const won = s.taken === side;
  const cls = ['cv-c', won && 'cv-c--won', won && second && 'cv-c--b'].filter(Boolean).join(' ');
  return (
    <span className={cls}>
      {s[side]}
      {s.tiebreak && s.taken && !won && <sup>{s.tiebreak}</sup>}
    </span>
  );
}

function Line({ score, side, columns, second }: { score: ParsedScore; side: Side; columns: number; second?: boolean }) {
  const { sets, ending } = score;
  const showEnding = side === 'loser' && ending && sets.length > 0;
  const blank = columns - sets.length - (showEnding ? 1 : 0);
  return (
    <>
      {sets.map((s, i) => <Cell key={i} s={s} side={side} second={second} />)}
      {showEnding && <span className="cv-c cv-c--end">{ending}</span>}
      {Array.from({ length: Math.max(0, blank) }, (_, i) => <span key={`b${i}`} />)}
    </>
  );
}

export interface SetBlockProps {
  winner: string;
  loser: string;
  score: string;
  /** Columns to keep, so that a list of matches lines up (3 or 5). */
  columns?: number;
  winnerRank?: number | null;
  loserRank?: number | null;
  /** Show the ranks beside the names. */
  ranks?: boolean;
  size?: 'row' | 'card';
  /** On Matchup, player B's name: their solid cells take the second tone. */
  second?: string;
  /** A pair of figures in front of the names, and their column's width. */
  lead?: { winner: ReactNode; loser: ReactNode; width: string };
}

export default function SetBlock({
  winner, loser, score, columns = 0, winnerRank, loserRank, ranks = false, size = 'row', second, lead,
}: SetBlockProps) {
  const parsed = parseScore(score);
  const note = scoreNote(score);
  const n = note ? Math.max(columns, 2) : Math.max(columns, parsed.sets.length + (parsed.ending ? 1 : 0));
  const rank = (r: number | null | undefined) => ranks && <span className="cv-rank"> {fmtRankParen(r) || '(—)'}</span>;
  const cells = (side: Side, name: string) => !note && (
    <span aria-hidden="true" style={{ display: 'contents' }}>
      <Line score={parsed} side={side} columns={n} second={second != null && name === second} />
    </span>
  );
  return (
    <div
      className={size === 'card' ? 'cv-sets cv-sets--card' : 'cv-sets'}
      style={{ '--n': n, ...(lead && { '--lead': lead.width }) } as CSSProperties}
    >
      <span className="cv-visually-hidden">{winner} d. {loser} {score}</span>
      {lead && <span className="cv-lead">{lead.winner}</span>}
      <span className="cv-sets-w"><PlayerLink name={winner} />{rank(winnerRank)}</span>
      {note && <span className="cv-c cv-c--note">{note}</span>}
      {cells('winner', winner)}
      {lead && <span className="cv-lead">{lead.loser}</span>}
      <span className="cv-sets-l"><PlayerLink name={loser} />{rank(loserRank)}</span>
      {cells('loser', loser)}
    </div>
  );
}

/** The cells alone, without names. */
export function SetShape({ score }: { score: string }) {
  const parsed = parseScore(score);
  const n = parsed.sets.length + (parsed.ending ? 1 : 0);
  if (!parsed.sets.length) return <span>{scoreNote(score)}</span>;
  return (
    <span className="cv-sets cv-sets--bare" style={{ '--n': n } as CSSProperties}>
      <span className="cv-visually-hidden">{score}</span>
      <span aria-hidden="true" style={{ display: 'contents' }}>
        <Line score={parsed} side="winner" columns={n} />
        <Line score={parsed} side="loser" columns={n} />
      </span>
    </span>
  );
}
