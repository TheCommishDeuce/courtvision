/** The draw as a map: every round a row, every match a cell under the final, and the chosen round listed below. */
import { useState, type CSSProperties } from 'react';
import { StatsPanel } from '../../components/MatchRow';
import SetBlock from '../../components/SetCells';
import { Chevron } from '../../components/Icons';
import { useIsPhone } from '../../hooks/useViewport';
import { fmtDuration, fmtRankParen, roundTitle, surname } from '../../lib/format';
import { fromWinnerLoser, hasPointStats } from '../../lib/matches';
import { parseScore, setColumns, upsetGap } from '../../lib/score';
import { isQualifying, type Draw, type DrawRound } from '../../lib/tournament';
import type { TournamentMatchRow } from '../../types/tennis';

const ranked = (name: string, rank: number | null) => `${name} ${fmtRankParen(rank) || '(—)'}`;
const matches = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;

/** A result small enough for a cell of the map. */
function Mini({ m, champion }: { m: TournamentMatchRow; champion: boolean }) {
  const { sets, ending } = parseScore(m.score);
  const line = (side: 'winner' | 'loser') => (
    <>
      <span>{surname(side === 'winner' ? m.winner_name : m.loser_name)}</span>
      {sets.map((s, i) => (
        <i key={i} data-won={s.taken === side}>{s[side]}{s.tiebreak && s.taken && s.taken !== side && <sup>{s.tiebreak}</sup>}</i>
      ))}
    </>
  );
  if (!sets.length) return <span className="tn-cell-name">{surname(m.winner_name)}{ending && ` · ${ending}`}</span>;
  return <span className="tn-mini" data-champion={champion} style={{ '--n': sets.length } as CSSProperties}>{line('winner')}{line('loser')}</span>;
}

/** What a row of `n` cells has room for. */
const contents = (n: number, phone: boolean): 'score' | 'name' | 'narrow' | 'none' => {
  if (n <= (phone ? 2 : 4)) return 'score';
  if (n <= (phone ? 4 : 8)) return 'name';
  return n <= 16 && !phone ? 'narrow' : 'none';
};

function Row({ r, champion, current, onPick, phone }: { r: DrawRound; champion?: string; current: boolean; onPick: () => void; phone: boolean }) {
  const n = r.cells.length;
  const shows = contents(n, phone);
  return (
    <button
      type="button"
      className="tn-round"
      aria-pressed={current}
      aria-label={`${roundTitle(r.round)}: list ${matches(r.matches.length)}`}
      data-shows={shows}
      onClick={onPick}
    >
      <span className="tn-round-name">
        {phone ? r.round : roundTitle(r.round)}
        {current && <small>{phone ? 'below' : 'listed below'}</small>}
      </span>
      {n > 64
        ? <span className="tn-cells tn-cells--many">{matches(n)}</span>
        : (
          <span className="tn-cells" data-n={n > 16 ? 'many' : undefined} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {r.cells.map((m, i) => {
              if (!m) return <span key={i} />;
              const mine = m.winner_name === champion;
              return (
                <span
                  key={i}
                  className="tn-cell"
                  data-champion={mine}
                  data-upset={upsetGap(m.winner_rank, m.loser_rank) != null}
                  title={`${r.round}: ${ranked(m.winner_name, m.winner_rank)} d. ${ranked(m.loser_name, m.loser_rank)} ${m.score}`}
                >
                  {shows === 'score' && <Mini m={m} champion={mine} />}
                  {(shows === 'name' || shows === 'narrow') && <span className="tn-cell-name">{surname(m.winner_name)}</span>}
                </span>
              );
            })}
          </span>
        )}
    </button>
  );
}

export default function DrawMap({ draw, current, onPick }: { draw: Draw; current?: string; onPick: (round: string) => void }) {
  const phone = useIsPhone();
  const champion = draw.final?.winner_name;
  return (
    <>
      <div className="tn-map" role="group" aria-label="Rounds">
        {draw.rounds.map(r => <Row key={r.round} r={r} champion={champion} current={r.round === current} onPick={() => onPick(r.round)} phone={phone} />)}
      </div>
      <p className="cv-note tn-map-note">
        Each cell is a match, named by its winner.
        {champion && (
          <>
            {' '}The draw is arranged by path to the final, not by official draw position.{' '}
            <i className="tn-key" /> = {surname(champion)}’s path.
          </>
        )}{' '}
        <i className="tn-key tn-key--upset" /> = upset: the winner’s rank number was at least double the loser’s, and 20 or more higher.
      </p>
    </>
  );
}

interface EventFacts {
  tournament: string;
  tour: string;
  year: number;
  date: string;
  surface?: string | null;
}

function ListedMatch({ m, columns, event }: { m: TournamentMatchRow; columns: number; event: EventFacts }) {
  const [open, setOpen] = useState(false);
  const row = fromWinnerLoser({ ...m, ...event, date: m.date ?? event.date });
  return (
    <li>
      <div className="tn-match">
        <SetBlock winner={m.winner_name} loser={m.loser_name} winnerRank={m.winner_rank} loserRank={m.loser_rank} ranks score={m.score} columns={columns} />
        <span className="cv-num tn-match-time">{m.time ? fmtDuration(m.time) : ''}</span>
        {hasPointStats(row) ? (
          <button type="button" className="cv-icon-btn" aria-expanded={open} aria-label={`Match statistics: ${m.winner_name} against ${m.loser_name}`} onClick={() => setOpen(o => !o)}>
            <span className="cv-chev"><Chevron /></span>
          </button>
        ) : <span />}
      </div>
      {open && <div className="tn-match-stats"><StatsPanel m={row} /></div>}
    </li>
  );
}

export function RoundList({ rounds, current, onPick, event }: {
  rounds: DrawRound[]; current: string; onPick: (round: string) => void; event: EventFacts;
}) {
  const at = rounds.findIndex(r => r.round === current);
  const shown = rounds[at];
  if (!shown) return null;
  // Earlier round first, as play went.
  const near = [rounds[at + 1], rounds[at - 1]].filter(r => r != null);
  const columns = setColumns(shown.matches.map(m => m.score));
  return (
    <div role="region" aria-label={`Matches: ${roundTitle(current)}`}>
      <div className="tn-list-head">
        <h3 className="cv-d">{roundTitle(current)} <small>· {matches(shown.matches.length)}{isQualifying(current) && ' · qualifying'}</small></h3>
        <span>{near.map(r => <button key={r.round} type="button" className="cv-btn" onClick={() => onPick(r.round)}>{roundTitle(r.round)}</button>)}</span>
      </div>
      <ol className="tn-list">
        {shown.matches.map((m, i) => <ListedMatch key={`${m.winner_name}${m.loser_name}${i}`} m={m} columns={columns} event={event} />)}
      </ol>
    </div>
  );
}
