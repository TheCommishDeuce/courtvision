/**
 * The draw as a map, a row per round hanging from the final, and the matches
 * of the round chosen in it. Matches stand below the match they led to, since
 * the data has no draw positions.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { MatchRow } from '../../components/MatchRow';
import SetCells from '../../components/SetCells';
import { CARD_ROWS_MAX, PHONE_MAX, useViewportWidth } from '../../hooks/useViewport';
import { fmtInt, fmtRankParen, roundName, surname } from '../../lib/format';
import { fromWinnerLoser, type WinnerLoserRow } from '../../lib/matches';
import { parseScore, scoreLayout, scoreNote, upsetGap } from '../../lib/score';
import { isQualifying, type Draw, type DrawRound } from '../../lib/tournament';
import type { TournamentMatchRow } from '../../types/tennis';

const count = (n: number) => `${fmtInt(n)} ${n === 1 ? 'match' : 'matches'}`;
const isUpset = (m: TournamentMatchRow) => upsetGap(m.winner_rank, m.loser_rank) != null;

function MiniScore({ m }: { m: TournamentMatchRow }) {
  const { sets, ending } = parseScore(m.score);
  const note = ending ?? scoreNote(m.score);
  return (
    <span className="tn-mini" style={{ '--n': Math.max(1, sets.length) } as CSSProperties}>
      <b>{surname(m.winner_name)}</b><SetCells sets={sets} side="winner" /><small>{note}</small>
      <span>{surname(m.loser_name)}</span><SetCells sets={sets} side="loser" />
    </span>
  );
}

/** What fits in a match's cell: the score, the winner's name, or nothing. */
function Cell({ m, of, champion, width }: { m: TournamentMatchRow; of: number; champion: string; width: number }) {
  const score = of <= (width <= PHONE_MAX ? 2 : 4);
  const name = !score && of <= (width <= PHONE_MAX ? 4 : width <= CARD_ROWS_MAX ? 8 : 16);
  return (
    <span
      className="tn-cell"
      data-champion={m.winner_name === champion || undefined}
      data-upset={isUpset(m) || undefined}
      title={`${m.winner_name} ${fmtRankParen(m.winner_rank)} d. ${m.loser_name} ${fmtRankParen(m.loser_rank)} ${m.score}`}
    >
      {score && <MiniScore m={m} />}
      {name && <span className="tn-cell-name">{surname(m.winner_name)}</span>}
    </span>
  );
}

export function DrawMap({ draw, current, onPick }: { draw: Draw; current: string | undefined; onPick: (round: string) => void }) {
  const width = useViewportWidth();
  const phone = width <= PHONE_MAX;
  const champion = draw.final?.winner_name ?? '';
  const placed = draw.rounds.flatMap(r => r.cells?.filter(m => m != null) ?? []);
  return (
    <>
      <div className="tn-map">
        {draw.rounds.map(({ round, cells, matches }) => (
          <button
            key={round}
            type="button"
            className="tn-round"
            aria-pressed={round === current}
            aria-label={`${roundName(round)}: list ${count(matches.length)}`}
            onClick={() => onPick(round)}
          >
            <span className="tn-round-name">
              {phone ? round : roundName(round).replace('Qualifying round', 'Qualifying')}
              {!phone && round === current && <small>listed below</small>}
            </span>
            {cells ? (
              <span className="tn-cells" data-n={cells.length} data-many={cells.length > 16 || undefined}>
                {cells.map((m, i) => (m ? <Cell key={i} m={m} of={cells.length} champion={champion} width={width} /> : <span key={i} />))}
              </span>
            ) : <span className="tn-cells"><span className="tn-cell"><span className="tn-cell-name cv-muted">{count(matches.length)}</span></span></span>}
          </button>
        ))}
      </div>
      {placed.length > 0 && (
        <p className="tn-map-note">
          <span><i className="tn-key" /> {surname(champion)}’s path</span>{' '}
          {placed.some(isUpset) && (
            <span><i className="tn-key tn-key--upset" /> upset: the winner’s rank number was at least double the loser’s, and 20 or more higher.</span>
          )}{' '}
          The draw is arranged by path to the final, not by official draw position.
        </p>
      )}
    </>
  );
}

/** One round's matches. `event` is what they all share, so the rows leave it out. */
export function RoundList({ rounds, current, champion, event, onPick }: {
  /** Latest first, the final included. */
  rounds: DrawRound[];
  current: string;
  champion?: string;
  event: Pick<WinnerLoserRow, 'date' | 'tournament' | 'tour' | 'year' | 'surface'>;
  onPick: (round: string) => void;
}) {
  const at = rounds.findIndex(r => r.round === current);
  const { matches } = rounds[at];
  const layout = scoreLayout(matches.map(m => m.score));
  const nav = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  // At either end the pressed button is gone: the other one takes the focus.
  useEffect(() => {
    if (moved.current && !nav.current?.contains(document.activeElement)) nav.current?.querySelector('button')?.focus({ preventScroll: true });
    moved.current = false;
  }, [current]);
  const step = (to: DrawRound | undefined, back: boolean) => to && (
    <button
      key={back ? 'previous' : 'next'}
      type="button"
      className="cv-btn"
      aria-label={`${back ? 'Previous' : 'Next'} round: ${roundName(to.round)}`}
      onClick={() => {
        moved.current = true;
        onPick(to.round);
      }}
    >
      {back && '‹ '}{roundName(to.round)}{!back && ' ›'}
    </button>
  );
  return (
    <>
      <div className="tn-list-head">
        <h3 aria-live="polite">
          {roundName(current)} <span>· {count(matches.length)}{isQualifying(current) ? ' · qualifying' : ''}</span>
        </h3>
        <div ref={nav} className="tn-steps">{step(rounds[at + 1], true)}{step(rounds[at - 1], false)}</div>
      </div>
      <div className="tn-list">
        {matches.map(r => {
          const mark = champion && r.winner_name === champion ? { glyph: '◆', label: `${champion}’s match` } : undefined;
          const m = fromWinnerLoser({ ...r, ...event }, undefined, { mark });
          return <MatchRow key={m.key} m={m} layout={layout} look="plain" />;
        })}
      </div>
    </>
  );
}
