/**
 * Records: /records. An index of 24 boards, one line each, that opens in
 * place; or with ?board=<id> one board's whole table (Board.tsx). Filters
 * default to ATP · tour level · current season.
 */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import CopyButton from '../../components/CopyButton';
import FilterBar from '../../components/FilterBar';
import { Chevron } from '../../components/Icons';
import PageStrip from '../../components/PageStrip';
import Section from '../../components/Section';
import { BlockError, SkelBar, Skeleton } from '../../components/States';
import { PlayerLink } from '../../components/Tags';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useFilters } from '../../hooks/useFilters';
import { useIsPhone } from '../../hooks/useViewport';
import { MIN_COUNT_MATCHES, MIN_RATE_MATCHES } from '../../lib/constants';
import { countActive, describeFilters, type Filters } from '../../lib/filters';
import { surname, tourLabel } from '../../lib/format';
import {
  BOARDS, GROUPS, boardById, formatValue, leadOf, places, ranked, rowDetail, unbroken,
  type BoardDef, type GroupDef, type Lead, type Row, type SourceId,
} from '../../lib/records';
import BoardPage from './Board';
import Names from './Names';
import { useSources, type Source } from './sources';
import './records.css';

const SEASON = new Date().getFullYear();
const TOP = 10;

/** A board's own address, with the filters kept. */
function useBoardPath() {
  const [params] = useSearchParams();
  return (id: string) => {
    const next = new URLSearchParams(params);
    next.set('board', id);
    return `/records?${next}`;
  };
}

// ── The field ────────────────────────────────────────────────────────────────

const HEROES: { board: string; group: string; what: string; short: string }[] = [
  { board: 'streak', group: 'Winning', what: 'straight wins', short: 'longest streak' },
  { board: 'ace_pct', group: 'On serve', what: 'of serves are aces', short: 'ace %' },
  { board: 'second_return_win_pct', group: 'On return', what: 'of 2nd-serve returns won', short: '2nd return %' },
];

function Hero({ sources }: { sources: Record<SourceId, Source> }) {
  const phone = useIsPhone();
  return (
    <div className="rc-heroes">
      {HEROES.map(h => {
        const board = boardById(h.board)!;
        const source = sources[board.source];
        const best = ranked(source.rows, board)[0];
        return (
          <article key={h.board}>
            {!phone && <p className="cv-quiet">{h.group}</p>}
            {source.pending
              ? <Skeleton label={`Loading: ${board.title}`}><SkelBar width="60%" height={phone ? 26 : 46} style={{ margin: '12px 0' }} /><SkelBar width="80%" /></Skeleton>
              : (
                <>
                  <p className="cv-d rc-hero-value">{best ? formatValue(best[board.key], board.fmt) : '—'}</p>
                  <p className="rc-hero-name">{best ? (phone ? surname(best.player_name) : <PlayerLink name={best.player_name} />) : 'Nobody qualifies'}</p>
                  <p className="cv-quiet">{phone ? h.short : `${h.what}${best ? ` · ${rowDetail(board, best)}` : ''}`}</p>
                </>
              )}
          </article>
        );
      })}
    </div>
  );
}

// ── The index ────────────────────────────────────────────────────────────────

/** A board's best ten, with shared places. */
function TopTen({ board, rows }: { board: BoardDef; rows: Row[] }) {
  const path = useBoardPath();
  const top = rows.slice(0, TOP);
  const place = places(top, board.key);
  const best = Number(top[0][board.key]);
  const last = top[top.length - 1][board.key];
  const more = rows.slice(TOP).filter(r => r[board.key] === last).length;
  return (
    <div className="rc-top">
      <ol>
        {top.map((r, i) => (
          <li key={`${r.player_name}${rowDetail(board, r)}`}>
            <span className="cv-num">{place[i]}</span>
            <span>
              <PlayerLink name={r.player_name} />
              {(board.source === 'streaks' || board.source === 'draw') && <small>{rowDetail(board, r)}</small>}
            </span>
            {board.dir === 'asc' ? <span /> : <i aria-hidden="true" style={{ width: `${(Number(r[board.key]) / best) * 100}%` }} />}
            <b className="cv-num">{formatValue(r[board.key], board.fmt)}</b>
          </li>
        ))}
      </ol>
      <p className="rc-foot">
        <span>{board.foot}{more > 0 && `; ${more} more on ${formatValue(last, board.fmt)}`}</span>
        <Link to={path(board.id)} className="cv-a" aria-label={`Full table: ${board.title}`}>Full table</Link>
      </p>
    </div>
  );
}

const barOf = (lead: Lead) => (lead.nextValue == null || !lead.value ? null : (lead.nextValue / lead.value) * 100);

/** One measure on one line: who leads, on what, and who is next. Opens in place. */
function Line({ board, source }: { board: BoardDef; source: Source }) {
  const phone = useIsPhone();
  const path = useBoardPath();
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => ranked(source.rows, board), [source.rows, board]);
  const lead = leadOf(rows, board.key);
  const list = open && rows.length > 0 && <TopTen board={board} rows={rows} />;

  if (source.error || !lead) {
    return (
      <li className="rc-line rc-line--none">
        <h3>{board.title}</h3>
        {source.pending
          ? <Skeleton label={`Loading: ${board.title}`}><SkelBar width="70%" /></Skeleton>
          : source.error
            ? <p role="alert">Did not load <button type="button" className="cv-a" onClick={source.retry}>Retry</button></p>
            : <p>Nobody qualifies</p>}
      </li>
    );
  }
  const figure = formatValue(lead.value, board.fmt);
  if (phone) {
    return (
      <li>
        <button type="button" className="rc-row" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <span><small>{board.title}</small><b><Names rows={lead.leaders} short /></b></span>
          <span className="cv-d">{figure}</span>
          <span className="cv-chev"><Chevron /></span>
        </button>
        {list}
      </li>
    );
  }
  const bar = board.dir === 'asc' ? null : barOf(lead);
  return (
    <li>
      <div className="rc-line">
        <h3><Link to={path(board.id)} className="cv-n cv-tall">{unbroken(board.title)}</Link></h3>
        <span className="cv-d">{figure}</span>
        <div>
          <p><Names rows={lead.leaders} link /></p>
          <p>
            {lead.leaders.length > 1 ? 'tied' : rowDetail(board, lead.leaders[0])}
            {lead.nextValue != null && <> · next {formatValue(lead.nextValue, board.fmt)}, <Names rows={lead.next} /></>}
          </p>
        </div>
        {bar != null ? <span className="rc-lead" aria-hidden="true"><i style={{ flexBasis: `${bar}%` }} /><i /></span> : <span />}
        <button type="button" className="cv-icon-btn" aria-expanded={open} aria-label={`Top ten: ${board.title}`} onClick={() => setOpen(o => !o)}>
          <span className="cv-chev"><Chevron /></span>
        </button>
      </div>
      {list}
    </li>
  );
}

function Group({ group, sources, scope }: { group: GroupDef; sources: Record<SourceId, Source>; scope: string }) {
  const phone = useIsPhone();
  const boards = BOARDS.filter(b => b.group === group.id);
  const [first, ...others] = boards;
  const source = sources[first.source];
  const rows = ranked(source.rows, first);
  const lines = (list: BoardDef[]) => <ol className="rc-lines">{list.map(b => <Line key={b.id} board={b} source={sources[b.source]} />)}</ol>;
  if (phone) return <Section id={group.id} title={group.title} scope={scope}>{lines(boards)}</Section>;
  return (
    <Section id={group.id} title={group.title} question={group.question} scope={scope}>
      <div className="rc-group">
        <div>
          <h3 className="rc-first">{first.title}</h3>
          {source.pending && <Skeleton label={`Loading: ${first.title}`}>{Array.from({ length: TOP }, (_, i) => <SkelBar key={i} height={22} style={{ margin: '0 0 25px' }} />)}</Skeleton>}
          {source.error && <BlockError message={`${first.title} did not load`} onRetry={source.retry} />}
          {!source.pending && !source.error && (rows.length ? <TopTen board={first} rows={rows} /> : <p className="cv-quiet">Nobody qualifies.</p>)}
        </div>
        <div>
          <p className="rc-legend cv-note" aria-hidden="true"><span><i />second place</span><span><i />the lead over it</span></p>
          {lines(others)}
        </div>
      </div>
    </Section>
  );
}

export default function RecordsPage() {
  const defaults = useMemo<Filters>(() => ({ tour: 'M', surface: 'All', level: 'All Tour', from: SEASON, to: SEASON }), []);
  const { filters, setFilters, resetFilters } = useFilters(defaults);
  const [params] = useSearchParams();
  const phone = useIsPhone();
  const board = boardById(params.get('board'));
  useDocumentTitle(board ? board.title : 'Records');
  const sources = useSources(filters);

  const words = describeFilters(filters, 'All matches', [1968, SEASON]);
  const summary = `${tourLabel(filters.tour)} · ${words}`;
  const all = Object.values(sources);
  const empty = all.every(s => !s.pending && !s.error && !s.rows.length);
  const oneSeason = filters.from != null && filters.from === filters.to;

  const bar = (
    <div className="cv-wrap rc-filters">
      <FilterBar
        value={filters}
        onChange={setFilters}
        onReset={resetFilters}
        active={countActive(filters, defaults)}
        showTour
        summary={phone ? words : summary}
        detail={board ? board.foot : `${BOARDS.length} measures`}
        yearMin={1968}
        yearMax={SEASON}
      >
        <span className="rc-copy"><CopyButton /></span>
      </FilterBar>
    </div>
  );
  if (board) return <BoardPage key={board.id} board={board} source={sources[board.source]} scope={summary} filters={bar} onReset={resetFilters} />;

  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap rc-intro">
          <h1 className="cv-h1">Records</h1>
          <p>Who leads {oneSeason ? 'the season' : 'the tour'}, on {BOARDS.length} measures</p>
        </div>
        <div className="cv-line" />
        {empty ? (
          <div className="cv-wrap rc-empty" role="status">
            <div>
              <h2>Nobody qualifies</h2>
              <p>No player has enough matches under these filters: {summary}. Widen the years or the level.</p>
            </div>
            <button type="button" className="cv-btn cv-btn--solid" onClick={resetFilters}>Clear filters</button>
          </div>
        ) : <Hero sources={sources} />}
        <div className="cv-line" />
        {bar}
      </div>
      {!empty && (
        <>
          <PageStrip name={summary} items={GROUPS.map(g => ({ id: g.id, label: g.title, short: g.short }))} inline />
          {GROUPS.map(g => <Group key={g.id} group={g} sources={sources} scope={summary} />)}
          {phone && (
            <p className="cv-wrap cv-note rc-note">
              Counting boards need {MIN_COUNT_MATCHES} matches; rate boards need {MIN_RATE_MATCHES} matches with point data. Open a line for its top ten.
            </p>
          )}
        </>
      )}
    </main>
  );
}
