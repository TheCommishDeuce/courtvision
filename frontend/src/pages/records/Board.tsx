/** One board on its own page: the leader, every qualifying player on one scale, and the whole table. */
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chevron } from '../../components/Icons';
import { Select } from '../../components/FilterBar';
import Section from '../../components/Section';
import { BlockError, SkelBar, Skeleton, SkeletonRows } from '../../components/States';
import { PlayerLink } from '../../components/Tags';
import { useIsPhone, useViewportWidth } from '../../hooks/useViewport';
import { MIN_COUNT_MATCHES, MIN_RATE_MATCHES } from '../../lib/constants';
import { fmtInt } from '../../lib/format';
import { COLUMNS, formatValue, leadOf, naturalDir, places, ranked, rowDetail, sortRows, spread, unbroken, type BoardDef } from '../../lib/records';
import Names from './Names';
import type { Source } from './sources';

const PAGE = 10;

function Spread({ board, source }: { board: BoardDef; source: Source }) {
  const rows = ranked(source.rows, board);
  const s = useMemo(() => spread(rows.map(r => Number(r[board.key]))), [rows, board.key]);
  const phone = useIsPhone();
  if (!s || rows.length < 2) return null;
  const at = (v: number) => ((v - s.lo) / (s.hi - s.lo)) * 100;
  const tick = (v: number) => `${Number.isInteger(v) ? fmtInt(v) : v}${board.fmt === 'pct' ? '%' : ''}`;
  const most = Math.max(...s.marks.map(m => m.count));
  const each = Math.min(20, 66 / most);
  const best = Number(rows[0][board.key]);
  const near = (v: number) => Math.abs(at(v) - at(s.median)) < (phone ? 22 : 9);
  // A run or a title can belong to the same player twice.
  const what = board.source === 'streaks' ? 'streaks' : board.source === 'draw' ? 'title runs' : 'players';
  const minimum = board.source === 'activity' ? `at least ${MIN_COUNT_MATCHES} matches` : `at least ${MIN_RATE_MATCHES} matches with point data`;
  return (
    <figure className="cv-wrap rc-spread">
      <figcaption>
        All {fmtInt(rows.length)} {what}{what === 'players' && ` with ${minimum}`}.
        {' '}A line is a {what === 'players' ? 'player' : what === 'streaks' ? 'streak' : 'title'}; it is taller where several share a figure.
      </figcaption>
      <div className="rc-marks" aria-hidden="true">
        {s.marks.map(m => (
          <i key={m.value} data-best={m.value === best} style={{ left: `${at(m.value)}%`, height: Math.max(3, m.count * each) }} />
        ))}
      </div>
      <div className="rc-axis">
        {s.ticks.map((t, i) => !near(t) && (
          <span key={t} aria-hidden="true" data-edge={i === 0 ? 'lo' : i === s.ticks.length - 1 ? 'hi' : undefined} style={{ left: `${at(t)}%` }}>{tick(t)}</span>
        ))}
        <b data-edge={at(s.median) < 6 ? 'lo' : at(s.median) > 94 ? 'hi' : undefined} style={{ left: `${at(s.median)}%` }}>median {board.fmt === 'count' ? s.median : formatValue(s.median, board.fmt)}</b>
      </div>
    </figure>
  );
}

function FullTable({ board, source }: { board: BoardDef; source: Source }) {
  const [params, setParams] = useSearchParams();
  const phone = useIsPhone();
  const viewport = useViewportWidth();
  const [page, setPage] = useState(0);
  const columns = COLUMNS[board.source];
  const sortKey = columns.some(c => c.key === params.get('sort')) ? params.get('sort')! : board.key;
  const best = naturalDir(board.source, sortKey);
  const dirParam = params.get('dir');
  const dir = dirParam === 'asc' || dirParam === 'desc' ? dirParam : best;
  const sorted = useMemo(() => sortRows(source.rows, sortKey, dir), [source.rows, sortKey, dir]);
  const place = useMemo(() => {
    const order = sortRows(source.rows, sortKey, best);
    const p = places(order, sortKey);
    return new Map(order.map((r, i) => [r, p[i]]));
  }, [source.rows, sortKey, best]);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const from = page * PAGE;
  const shown = sorted.slice(from, from + PAGE);

  const setSort = (key: string, next?: 'asc' | 'desc') => {
    const natural = naturalDir(board.source, key);
    const d = next ?? (key === sortKey ? (dir === 'asc' ? 'desc' : 'asc') : natural);
    setPage(0);
    setParams(prev => {
      const p = new URLSearchParams(prev);
      if (key === board.key) p.delete('sort'); else p.set('sort', key);
      if (d === natural) p.delete('dir'); else p.set('dir', d);
      return p;
    }, { replace: true, preventScrollReset: true });
  };

  if (source.pending) return <SkeletonRows rows={PAGE} height={50} label="Loading the table" />;
  if (source.error) return <BlockError message="This table did not load" onRetry={source.retry} />;

  // The sorted column always shows; the others as long as they fit.
  const room = Math.floor((Math.min(1248, viewport * 0.875) - 230) / 66);
  const visible = columns.length <= room ? columns : columns.filter((c, i) => c.key === sortKey || i < room - 1);
  const sortedColumn = columns.find(c => c.key === sortKey)!;
  const key = (r: (typeof shown)[number], i: number) => `${r.player_name}${rowDetail(board, r)}${i}`;
  const picker = (phone || visible.length < columns.length) && (
    <label className="rc-sort">
      <span>Sort by</span>
      <Select label="Sort by" value={sortKey} onChange={k => setSort(k, naturalDir(board.source, k))} options={columns.map(c => ({ value: c.key, label: c.label }))} />
    </label>
  );
  const pager = (
    <div className="rc-pager">
      <p>{pages > 1 ? `Places ${from + 1}–${Math.min(sorted.length, from + PAGE)} of ${fmtInt(sorted.length)}` : `${fmtInt(sorted.length)} in all`}</p>
      {pages > 1 && (
        <>
          <button type="button" className="cv-btn" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous {PAGE}</button>
          <button type="button" className="cv-btn" disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)}>Next {PAGE}</button>
        </>
      )}
    </div>
  );

  if (phone) {
    const others = columns.filter(c => c.key !== sortKey).slice(0, 6);
    return (
      <>
        {picker}
        <ol className="rc-cards">
          {shown.map((r, i) => (
            <li key={key(r, i)}>
              <p><span className="cv-num">{place.get(r)}</span><PlayerLink name={r.player_name} className="cv-tall" /><b className="cv-d">{formatValue(r[sortKey], sortedColumn.fmt)}</b></p>
              <dl>{others.map(c => <div key={c.key}><dt>{c.label}</dt><dd className="cv-num">{formatValue(r[c.key], c.fmt)}</dd></div>)}</dl>
            </li>
          ))}
        </ol>
        {pager}
      </>
    );
  }
  const text = (fmt: string) => fmt === 'text' || fmt === 'date' || fmt === 'year';
  return (
    <>
      {picker}
      <table className="rc-table" data-dense={visible.length > 8 || viewport < 1100}>
        <caption className="cv-visually-hidden">{board.title}, sorted by {sortedColumn.label}, {dir === 'asc' ? 'lowest' : 'highest'} first</caption>
        <thead>
          <tr>
            <th scope="col"><span className="cv-visually-hidden">Place</span></th>
            <th scope="col">Player</th>
            {visible.map(c => {
              const on = c.key === sortKey;
              return (
                <th key={c.key} scope="col" aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : undefined} data-text={text(c.fmt)}>
                  <button type="button" onClick={() => setSort(c.key)}>{c.label}{on && <span data-up={dir === 'asc'}><Chevron /></span>}</button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={key(r, i)}>
              <td className="cv-num">{place.get(r)}</td>
              <th scope="row"><PlayerLink name={r.player_name} className="cv-tall" /></th>
              {visible.map(c => <td key={c.key} className="cv-num" data-text={text(c.fmt)} data-sorted={c.key === sortKey}>{formatValue(r[c.key], c.fmt)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {pager}
    </>
  );
}

export default function BoardPage({ board, source, scope, filters, onReset }: {
  board: BoardDef; source: Source; scope: string; filters: ReactNode; onReset: () => void;
}) {
  const [params] = useSearchParams();
  const back = new URLSearchParams(params);
  ['board', 'sort', 'dir'].forEach(k => back.delete(k));
  const lead = leadOf(ranked(source.rows, board), board.key);
  const best = lead?.leaders[0];
  const empty = !source.pending && !source.error && !lead;
  // Said again only where the figure itself does not: "444 aces" beside an ace rate.
  const aces = board.key === 'ace_pct' && best ? `${fmtInt(Number(best.total_aces))} aces · ` : '';
  return (
    <main>
      <div className="cv-court on-field">
        <div className="rc-lead-row">
          <div>
            <Link to={`/records${back.size ? `?${back}` : ''}`} className="cv-n cv-tall">All records</Link>
            <h1 className="cv-h1">{unbroken(board.title)}</h1>
            <p>{board.about}</p>
          </div>
          <div>
            {source.pending && <Skeleton label="Loading the leader"><SkelBar width={220} height={52} /></Skeleton>}
            {lead && best && (
              <>
                <p className="cv-d rc-hero-value">{formatValue(lead.value, board.fmt)}</p>
                <div><p><Names rows={lead.leaders} link /></p><p className="cv-quiet">{lead.leaders.length > 1 ? 'tied' : aces + rowDetail(board, best)}</p></div>
              </>
            )}
            {empty && (
              <div role="status">
                <p><b>Nobody qualifies</b></p>
                <p className="cv-quiet">No player has enough matches under these filters.</p>
                <button type="button" className="cv-btn cv-btn--solid" style={{ marginTop: 14 }} onClick={onReset}>Clear filters</button>
              </div>
            )}
          </div>
        </div>
        <div className="cv-line" />
        {best && source.rows.length > 1 && <><Spread board={board} source={source} /><div className="cv-line" /></>}
        {filters}
      </div>
      {!empty && (
        <Section id="table" title="Full table" question="Choose a column to sort by it." scope={`${scope} · ${board.foot.charAt(0).toLowerCase()}${board.foot.slice(1)}`}>
          <FullTable board={board} source={source} />
        </Section>
      )}
    </main>
  );
}
