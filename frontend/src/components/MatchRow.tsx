/**
 * A match: its event, the set cells, its duration, and a chevron that opens
 * the point statistics. One line on wide screens, stacked below 1000 px with
 * nothing dropped. Use MatchList for a list; MatchRow alone takes `card`.
 */
import { useState, type ReactNode } from 'react';
import { useViewportWidth, CARD_ROWS_MAX } from '../hooks/useViewport';
import { began, fmtDuration, roundName, surname } from '../lib/format';
import { hasPointStats, statLines, type MatchRowData, type StatFigure } from '../lib/matches';
import { setColumns, upsetGap } from '../lib/score';
import { Chevron } from './Icons';
import SetBlock from './SetCells';
import { EventLink, SurfaceTag } from './Tags';

function Figure({ f, better }: { f: StatFigure; better: boolean }) {
  return <>{better ? <b>{f.text}</b> : f.text}{f.note && <> <small>{f.note}</small></>}</>;
}

export function StatsPanel({ m }: { m: MatchRowData }) {
  if (!hasPointStats(m)) return <p className="cv-quiet">No point statistics for this match.</p>;
  return (
    <table className="cv-stats" aria-label="Point statistics">
      <thead>
        <tr>
          <th scope="col">{surname(m.winner.name)}</th>
          <th scope="col">Point statistics</th>
          <th scope="col">{surname(m.loser.name)}</th>
        </tr>
      </thead>
      <tbody>
        {statLines(m).map(l => (
          <tr key={l.label}>
            <td><Figure f={l.winner} better={l.better === 'winner'} /></td>
            <th scope="row">{l.label}</th>
            <td><Figure f={l.loser} better={l.better === 'loser'} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface MatchRowProps {
  m: MatchRowData;
  card?: boolean;
  /** Set columns to keep across a list. */
  columns?: number;
  /** Replaces the event: for lists that sit under their event's own heading. */
  heading?: ReactNode;
  /** On Matchup: whose cells take the second tone. */
  second?: string;
  id?: string;
}

export function MatchRow({ m, card = false, columns, heading, second, id }: MatchRowProps) {
  const [open, setOpen] = useState(false);
  const time = m.time ? fmtDuration(m.time) : '';
  const gap = upsetGap(m.winner.rank, m.loser.rank);
  const upset = gap != null && <span className="cv-upset">upset +{gap}</span>;
  // Nothing to open without point statistics.
  const toggle = hasPointStats(m) && (
    <button
      type="button"
      className="cv-icon-btn"
      aria-expanded={open}
      aria-label={`Match statistics: ${m.winner.name} against ${m.loser.name}, ${[m.tournament, m.year, roundName(m.round).toLowerCase()].filter(Boolean).join(' ')}`}
      onClick={() => setOpen(o => !o)}
    >
      <span className="cv-chev"><Chevron /></span>
    </button>
  );
  const sets = (
    <SetBlock
      winner={m.winner.name}
      loser={m.loser.name}
      winnerRank={m.winner.rank}
      loserRank={m.loser.rank}
      score={m.score}
      columns={columns}
      second={second}
      ranks
    />
  );
  const stats = open && <div className="cv-match-stats"><StatsPanel m={m} /></div>;

  if (card) {
    return (
      <div className="cv-match cv-match--card" id={id}>
        <div className="cv-match-meta">
          <p>
            {heading ?? <><EventLink name={m.tournament} year={m.year} tour={m.tour} /> {roundName(m.round)} · <SurfaceTag surface={m.surface} /> · {began(m.date)}</>}
            {time && ` · ${time}`}
            {upset && <> · {upset}</>}
          </p>
          {toggle}
        </div>
        {sets}
        {stats}
      </div>
    );
  }
  return (
    <div className="cv-match" id={id}>
      <div className="cv-match-row">
        <div className="cv-match-event">
          {heading ?? (
            <>
              <p><EventLink name={m.tournament} year={m.year} tour={m.tour} /> {roundName(m.round)}</p>
              <p><SurfaceTag surface={m.surface} /> · {began(m.date)}{upset && <> · {upset}</>}</p>
            </>
          )}
        </div>
        {sets}
        <span className="cv-match-time">{time}</span>
        {toggle}
      </div>
      {stats}
    </div>
  );
}

/** Rows that share their set columns, stacked below 1000 px. */
export default function MatchList({ matches, heading, second }: {
  matches: MatchRowData[]; heading?: (m: MatchRowData) => ReactNode; second?: string;
}) {
  const card = useViewportWidth() <= CARD_ROWS_MAX;
  const columns = setColumns(matches.map(m => m.score));
  return (
    <ol className="cv-match-list">
      {matches.map(m => (
        <li key={m.key}><MatchRow m={m} card={card} columns={columns} heading={heading?.(m)} second={second} /></li>
      ))}
    </ol>
  );
}
