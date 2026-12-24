/**
 * The tournaments of the last 52 weeks and how far each one went: a column per
 * event on wide screens, a row per event below 1200px; one block per match.
 */
import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Cup } from '../../components/Icons';
import { SurfaceGlyph, SurfaceTag } from '../../components/Tags';
import { useViewportWidth } from '../../hooks/useViewport';
import { fmtDate, roundName } from '../../lib/format';
import { eventRuns, type EventRun } from '../../lib/playerCharts';
import { tournamentPath } from '../../lib/slug';
import { SURFACES } from '../../lib/surface';
import type { PlayerMatchRow } from '../../types/tennis';

const COLUMNS_FROM = 1200;
/** The most columns on one line; a fuller year takes several shorter ones, since ITF names need the room. */
const ONE_LINE = 18;
const PER_LINE = 14;
/** Rows before "Show all" on narrow screens: some players enter 60 events a year. */
const FIRST_ROWS = 20;

/** "Miami Masters" → "Miami", "Davis Cup Finals QF: ITA vs NED" → "Davis Cup Finals QF". */
const shortName = (name: string) => name.replace(/ Masters$/, '').replace(/: .*$/, '');

const Blocks = ({ e }: { e: EventRun }) => (
  <>
    {e.matches.map((m, i) => (
      <i key={i} className={m.won ? undefined : 'is-lost'} title={`${m.won ? 'Won' : 'Lost'} v ${m.opponent}, ${roundName(m.round)}`} />
    ))}
  </>
);

const Name = ({ e }: { e: EventRun }) => (
  <span className="pl-run-name">
    <SurfaceGlyph surface={e.surface} />
    <Link to={tournamentPath(e.tournament, e.year, e.tour)} title={`${e.tournament} ${e.year}`}>{shortName(e.tournament)}</Link>
  </span>
);

function Result({ e }: { e: EventRun }) {
  const wins = e.matches.filter(m => m.won).length;
  const losses = e.matches.length - wins;
  return (
    <b className={e.title ? undefined : 'is-out'}>
      {e.result}
      <span className="cv-visually-hidden">
        , {wins} {wins === 1 ? 'win' : 'wins'}, {losses} {losses === 1 ? 'loss' : 'losses'}{e.surface && `, ${e.surface.toLowerCase()}`}, {e.year}
      </span>
    </b>
  );
}

function Columns({ runs, deepest }: { runs: EventRun[]; deepest: number }) {
  const perLine = runs.length <= ONE_LINE ? runs.length : PER_LINE;
  return (
    <ol className={runs.length > ONE_LINE ? 'pl-runs pl-runs--lines' : 'pl-runs'} style={{ '--n': perLine, '--deep': deepest } as CSSProperties}>
      {runs.map((e, i) => (
        <li key={e.key}>
          <span className="pl-run-blocks"><Blocks e={e} />{e.title && <Cup />}</span>
          <Name e={e} />
          <Result e={e} />
          <span className="pl-run-year" aria-hidden="true">{i % perLine === 0 || runs[i - 1].year !== e.year ? e.year : ''}</span>
        </li>
      ))}
    </ol>
  );
}

function Rows({ runs, deepest }: { runs: EventRun[]; deepest: number }) {
  const [all, setAll] = useState(false);
  const newest = [...runs].reverse();
  const shown = all ? newest : newest.slice(0, FIRST_ROWS);
  return (
    <>
      <ol className="pl-run-rows" style={{ '--deep': deepest } as CSSProperties}>
        {shown.map((e, i) => (
          <li key={e.key}>
            {(i === 0 || shown[i - 1].year !== e.year) && <span className="pl-run-year" aria-hidden="true">{e.year}</span>}
            <Name e={e} />
            <span className="pl-run-blocks"><Blocks e={e} /></span>
            <span className="pl-run-cup">{e.title && <Cup />}</span>
            <Result e={e} />
          </li>
        ))}
      </ol>
      {newest.length > FIRST_ROWS && (
        <button type="button" className="cv-btn" style={{ marginTop: 14 }} onClick={() => setAll(a => !a)}>
          {all ? 'Show fewer' : `Show all ${newest.length} tournaments`}
        </button>
      )}
    </>
  );
}

const YEAR_MS = 52 * 7 * 86_400_000;

/** The API's 52 weeks end at the player's latest match, which can be long ago. */
function heading(latest: string): string {
  return Date.now() - Date.parse(latest) > YEAR_MS ? `Tournaments, 52 weeks to ${fmtDate(latest)}` : 'Tournaments, last 52 weeks';
}

export default function Tournaments({ rows }: { rows: PlayerMatchRow[] }) {
  const wide = useViewportWidth() >= COLUMNS_FROM;
  const runs = eventRuns(rows);
  const deepest = Math.max(...runs.map(e => e.matches.length));
  const titles = runs.filter(e => e.title).length;
  return (
    <>
      <div className="pl-runs-head">
        <h3 className="cv-h3">{heading(rows[0].date)}</h3>
        <span>{runs.length} played · {titles} won</span>
      </div>
      {wide ? <Columns runs={runs} deepest={deepest} /> : <Rows runs={runs} deepest={deepest} />}
      <p className="pl-small-note pl-runs-key">
        {wide
          ? 'One column per tournament, oldest first. One block per match, first round at the bottom.'
          : 'Newest first. One block per match, first round on the left.'}
        {' '}<span><i /> won</span> <span><i className="is-lost" /> lost</span> {titles > 0 && <span><Cup /> title</span>}
        {SURFACES.filter(s => runs.some(e => e.surface === s)).map(s => <SurfaceTag key={s} surface={s} />)}
      </p>
    </>
  );
}
