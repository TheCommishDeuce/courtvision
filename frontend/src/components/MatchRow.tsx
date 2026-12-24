/**
 * Match row + statistics panel. The score sits on two lines under each other,
 * winner first, with the winner of each set in bold; one grid serves wide
 * screens and, below 1000px, cards (styles.css). MatchList adds the header and
 * works out the shared set columns; a page that lays out rows itself passes
 * scoreLayout() of its list.
 */
import { useState, type CSSProperties, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtDuration, fmtRankParen, roundName } from '../lib/format';
import { hasPointStats, statLines, type MatchRowData, type MatchSide } from '../lib/matches';
import { parseScore, scoreLayout, scoreNote, upsetGap } from '../lib/score';
import { playerPath, tournamentPath } from '../lib/slug';
import SetCells from './SetCells';
import { ResultChip, SurfaceTag, UpsetTag } from './Tags';

const stop = (e: MouseEvent) => e.stopPropagation();

function StatsPanel({ m }: { m: MatchRowData }) {
  if (!hasPointStats(m)) return <p className="cv-no-stats">No point statistics for this match.</p>;
  return (
    <div role="table" aria-label="Match statistics" className="cv-stats-table">
      <div role="row" className="cv-stats-row cv-stats-row--head">
        <span role="columnheader"><span className="cv-visually-hidden">Statistic</span></span>
        <span role="columnheader">{m.winner.name}</span>
        <span role="columnheader">{m.loser.name}</span>
      </div>
      {statLines(m).map(l => (
        <div role="row" key={l.label} className="cv-stats-row">
          <span role="rowheader" className="cv-muted">{l.label}</span>
          <span role="cell">{l.winner}</span>
          <span role="cell">{l.loser}</span>
        </div>
      ))}
    </div>
  );
}

function EventLink({ m }: { m: MatchRowData }) {
  if (!m.tournament) return <span className="cv-match-event">—</span>;
  if (!m.year) return <span className="cv-match-event">{m.tournament}</span>;
  return (
    <span className="cv-match-event">
      <Link to={tournamentPath(m.tournament, m.year, m.tour)} onClick={stop}>{m.tournament}</Link>
    </span>
  );
}

type Layout = ReturnType<typeof scoreLayout>;

const Mark = ({ mark }: { mark: NonNullable<MatchRowData['mark']> }) => (
  <span role="img" className="cv-match-mark" title={mark.label} aria-label={mark.label}>{mark.glyph}</span>
);

function ScoreLines({ m, layout, marked }: { m: MatchRowData; layout: Layout; marked: boolean }) {
  const { sets, ending } = parseScore(m.score);
  const upset = upsetGap(m.winner.rank, m.loser.rank) != null;
  const line = (side: 'winner' | 'loser') => {
    const p: MatchSide = m[side];
    const rank = fmtRankParen(p.rank);
    return (
      <>
        <span className="cv-sets-name">
          {marked && side === 'winner' && m.mark && <><Mark mark={m.mark} /> </>}
          <Link to={playerPath(p.name)} onClick={stop} className={side === 'winner' ? 'cv-match-winner' : undefined}>{p.name}</Link>
          {rank && <> <span className="cv-match-rank">{rank}</span></>}
          {side === 'winner' && upset && <> <UpsetTag /></>}
        </span>
        {sets.length > 0
          ? <SetCells sets={sets} side={side} columns={layout.columns} />
          : <span aria-hidden="true" className="cv-sets-note">{side === 'winner' && scoreNote(m.score)}</span>}
        {sets.length > 0 && <span aria-hidden="true" className="cv-sets-end">{side === 'winner' && ending}</span>}
      </>
    );
  };
  return (
    <div className="cv-sets" style={{ '--n': layout.columns, '--end': layout.ending ? '34px' : '0px' } as CSSProperties}>
      {line('winner')}
      <span className="cv-visually-hidden"> beat </span>
      {line('loser')}
      <span className="cv-visually-hidden"> {sets.length ? m.score : scoreNote(m.score)}</span>
    </div>
  );
}

const LOOK = { full: 'cv-match-row', round: 'cv-match-row cv-match-row--round', plain: 'cv-match-row cv-match-row--plain' };

/**
 * `look`: 'full' for a list of its own; 'round' under a heading that already
 * names the event, so the row gives only the round, spelled out; 'plain' under
 * one that names the round too, so it gives only the players and the score.
 */
export function MatchRow({ m, layout, look = 'full' }: { m: MatchRowData; layout: Layout; look?: keyof typeof LOOK }) {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen(o => !o);
  return (
    <div className="cv-match">
      <div className={LOOK[look]} onClick={toggle}>
        {look !== 'plain' && (
          <div className="cv-match-meta">
            <span>
              {m.result && <ResultChip result={m.result} />}
              {!m.result && m.mark && <Mark mark={m.mark} />}
            </span>
            {look === 'round' ? <span>{roundName(m.round)}</span> : (
              <>
                <span className="cv-match-date">{fmtDate(m.date)}</span>
                <EventLink m={m} />
                <abbr title={roundName(m.round)} className="cv-match-round">{m.round}</abbr>
                <span className="cv-match-surface"><SurfaceTag surface={m.surface} /></span>
              </>
            )}
          </div>
        )}
        <ScoreLines m={m} layout={layout} marked={look === 'plain'} />
        <span className="cv-match-time">{m.time ? fmtDuration(m.time) : ''}</span>
        <button
          type="button"
          className="cv-match-toggle"
          aria-expanded={open}
          aria-label={`Match statistics: ${m.winner.name} vs ${m.loser.name}`}
          onClick={e => {
            e.stopPropagation();
            toggle();
          }}
        >
          {open ? '▲' : '▼'}
        </button>
      </div>
      {open && (
        <div className="cv-match-stats">
          <StatsPanel m={m} />
        </div>
      )}
    </div>
  );
}

/** Column names over full rows; hidden where rows become cards. */
export const MatchHead = () => (
  <div className="cv-match-head" aria-hidden="true">
    <span /><span>Date</span><span>Event</span><span>Rd</span><span>Surface</span><span>Winner over loser, set by set</span>
    <span className="cv-match-time">Time</span><span />
  </div>
);

export default function MatchList({ matches, showHeader = true }: { matches: MatchRowData[]; showHeader?: boolean }) {
  const layout = scoreLayout(matches.map(m => m.score));
  return (
    <div>
      {showHeader && <MatchHead />}
      {matches.map(m => <MatchRow key={m.key} m={m} layout={layout} />)}
    </div>
  );
}
