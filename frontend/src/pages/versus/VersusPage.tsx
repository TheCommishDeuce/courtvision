/**
 * Matchup: /versus and /versus/:a/:b. Two halves of a court, one per player.
 * Filters apply to the meetings; the career comparison is always the whole
 * career. Player A is ink throughout, player B the second tone.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useParams, useSearchParams } from 'react-router-dom';
import { fetchH2H, fetchPlayerSummary } from '../../api/client';
import { resolvePlayer, type DirectoryPlayer } from '../../api/directory';
import CopyButton from '../../components/CopyButton';
import FilterBar from '../../components/FilterBar';
import PageStrip from '../../components/PageStrip';
import Record from '../../components/Record';
import Section from '../../components/Section';
import { BlockError, SkelBar, Skeleton, SkeletonRows } from '../../components/States';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useFilters, type FilterKey } from '../../hooks/useFilters';
import { usePageField } from '../../hooks/usePageField';
import { countActive, describeFilters, toApiParams, type Filters, type Tour } from '../../lib/filters';
import { fmtInt, LOW_SAMPLE } from '../../lib/format';
import { fieldOf, mostCommonSurface } from '../../lib/surface';
import { oldestFirst, shortNames } from '../../lib/versus';
import type { H2HResponse } from '../../types/tennis';
import Careers from './Careers';
import { Names, PairPicker, Rivalries, Score } from './Hero';
import { MANY, Meetings, RunningLead, SHOWN, WhereTheyMet, type Pair } from './Meetings';
import './versus.css';

const FILTER_KEYS: readonly FilterKey[] = ['surface', 'level', 'from', 'to'];

const asTour = (v: string | null): Tour | undefined => (v === 'M' || v === 'F' ? v : undefined);
const statusOf = (e: unknown) => (e as { response?: { status?: number } } | null)?.response?.status;

/** Resolve a slug to one player, preferring `tour`. undefined while loading; null if unknown. */
function useResolved(slug: string | undefined, tour?: Tour) {
  const q = useQuery({ queryKey: ['resolvePlayer', slug], queryFn: () => resolvePlayer(slug!), enabled: !!slug, retry: false });
  const player = q.data ? (tour && q.data.players.find(p => p.tour === tour)) || q.data.players[0] : undefined;
  return { q, player: q.isError && statusOf(q.error) === 404 ? null : player };
}

const h2hParams = (a: DirectoryPlayer, b: DirectoryPlayer, f: Filters) => ({ ...toApiParams(f), player_a: a.name, player_b: b.name, tour: a.tour });
const meetingsOf = (d: H2HResponse) => d.summary.wins_a + d.summary.wins_b;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** "Sinner and Nadal played 3 times, all on clay. Nadal won all 3." */
function whatInstead(all: H2HResponse, sa: string, sb: string): string {
  const { wins_a: wa, wins_b: wb } = all.summary;
  const n = wa + wb;
  const surfaces = [...new Set(all.matches.map(m => m.surface))];
  const where = surfaces.length === 1 && surfaces[0] ? `, ${n === 1 ? '' : 'all '}on ${surfaces[0].toLowerCase()}` : '';
  const who = wa === wb ? `They won ${wa} each.` : `${wa > wb ? sa : sb} won ${Math.max(wa, wb) === n ? (n === 1 ? 'it' : `all ${n}`) : `${Math.max(wa, wb)} of ${n}`}.`;
  return `${sa} and ${sb} played ${times(n)}${where}. ${who}`;
}

/** No meeting to compare: how each did under the same filters against everyone. */
function Apart({ a, b, filters, words, title }: { a: DirectoryPlayer; b: DirectoryPlayer; filters: Filters; words: string; title: string }) {
  const of = (p: DirectoryPlayer) => ({ ...toApiParams(filters), player: p.name, tour: p.tour });
  const A = useQuery({ queryKey: ['pl-summary', of(a)], queryFn: () => fetchPlayerSummary(of(a)) });
  const B = useQuery({ queryKey: ['pl-summary', of(b)], queryFn: () => fetchPlayerSummary(of(b)) });
  return (
    <Section id="apart" title={title} question="How did each do under these filters against everyone?" scope={`${a.name} and ${b.name} · ${words}`}>
      <div className="vs-apart">
        {([[a, A], [b, B]] as const).map(([p, q], i) => (
          <div key={p.name}>
            {q.isPending && <Skeleton><SkelBar height={70} /></Skeleton>}
            {q.isError && <BlockError message={`${p.name}’s record did not load`} onRetry={() => q.refetch()} />}
            {q.data && (
              <>
                <p><b>{p.name}</b><Record wins={q.data.wins} losses={q.data.losses} /></p>
                <span className="cv-bar" aria-hidden="true">
                  <i data-tone={i ? 'b' : 'a'} data-low={q.data.total < LOW_SAMPLE} style={{ width: `${q.data.total ? (q.data.wins / q.data.total) * 100 : 0}%` }} />
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}

function PairBody({ a, b }: { a: DirectoryPlayer; b: DirectoryPlayer }) {
  const defaults = useMemo<Filters>(() => ({ tour: a.tour, surface: 'All', level: 'All', from: null, to: null }), [a.tour]);
  const { filters, setFilters, resetFilters } = useFilters(defaults, FILTER_KEYS);
  const params = h2hParams(a, b, filters);
  const h2h = useQuery({ queryKey: ['h2h', params], queryFn: () => fetchH2H(params) });
  const [all, setAll] = useState(false);
  const reveal = (index: number) => { if (index >= SHOWN) flushSync(() => setAll(true)); };
  const active = countActive(filters, defaults);
  const data = h2h.data;
  const total = data ? meetingsOf(data) : 0;
  const never = !!data && total === 0;
  // What there is without the filters: the years to choose from, and what to show when they leave nothing.
  const allParams = h2hParams(a, b, defaults);
  const everything = useQuery({ queryKey: ['h2h', allParams], queryFn: () => fetchH2H(allParams) });
  const allTotal = never && everything.data ? meetingsOf(everything.data) : 0;

  usePageField(fieldOf(filters.surface !== 'All' ? filters.surface : mostCommonSurface(data?.matches.map(m => m.surface) ?? [])));

  const year = new Date().getFullYear();
  const met = everything.data?.matches.map(m => m.year) ?? [];
  const chosen = [filters.from, filters.to].filter(y => y != null);
  const span: [number, number] = met.length
    ? [Math.min(...met, ...chosen), Math.max(...met, ...chosen)]
    : [Math.min(a.first_year ?? 1968, b.first_year ?? 1968), Math.max(a.last_year ?? year, b.last_year ?? year)];
  const words = describeFilters(filters, '', span);
  const [sa, sb] = shortNames(a.name, b.name);
  const pair: Pair = { a: a.name, b: b.name, sa, sb };
  const count = `${fmtInt(total)} ${total === 1 ? 'meeting' : 'meetings'}`;
  const scope = `${sa} v ${sb} · ${words ? `${words} · ${count}` : total === 1 ? 'their only meeting' : `all ${count}`}`;
  const meetings = data && total ? oldestFirst(data.matches) : [];

  // "Never met on grass", or, under more than a surface, "Never met: Grass · 2019–2021".
  const onlySurface = active === 1 && filters.surface !== 'All';
  const apartTitle = onlySurface ? `On ${filters.surface.toLowerCase()}, apart` : 'Apart';
  const neverTitle = !active ? 'Never met' : onlySurface ? `Never met on ${filters.surface.toLowerCase()}` : 'Never met under these filters';

  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-line" />
        {total > 0 || !data
          ? <Score a={a} b={b} meetings={meetings} wins={data && [data.summary.wins_a, data.summary.wins_b]} pending={h2h.isPending} />
          : (
            <>
              <Names a={a} b={b} />
              <div className="cv-line" />
              <div className="cv-wrap vs-never">
                <div role="status">
                  <h2 className="cv-h1">{neverTitle}</h2>
                  <p className="cv-lede">
                    {!active || (everything.data && !allTotal)
                      ? `The data has no match between ${a.name} and ${b.name}. Their careers are compared below.`
                      : everything.data ? whatInstead(everything.data, sa, sb) : words}
                  </p>
                </div>
                {active > 0 && (
                  <button type="button" className="cv-btn cv-btn--solid" onClick={resetFilters}>
                    Clear filters{allTotal > 0 && `, show ${allTotal === 1 ? 'the match' : `all ${allTotal}`}`}
                  </button>
                )}
              </div>
            </>
          )}
        {h2h.isError && <div className="cv-wrap" style={{ paddingBlock: 28 }}><BlockError message="The head-to-head did not load" onRetry={() => h2h.refetch()} /></div>}
        <div className="cv-line" />
        <div className="cv-wrap vs-filters">
          <FilterBar
            value={filters}
            onChange={setFilters}
            onReset={resetFilters}
            active={active}
            summary={words || (total ? `${total === 1 ? '1 meeting' : `All ${total} meetings`}, ${span[0] === span[1] ? span[0] : `${span[0]}–${span[1]}`}` : 'All surfaces, all levels')}
            detail={data ? count : undefined}
            yearMin={span[0]}
            yearMax={span[1]}
            count={{ key: `${a.name}|${b.name}`, of: async d => meetingsOf(await fetchH2H(h2hParams(a, b, d))) }}
          >
            <span className="vs-copy"><CopyButton /><CopyButton what="citation" /></span>
          </FilterBar>
        </div>
      </div>
      <PageStrip
        name={data && total ? `${sa} ${data.summary.wins_a}–${data.summary.wins_b} ${sb}` : `${sa} v ${sb}`}
        items={[
          ...(total ? [{ id: 'met', label: 'Where they’ve met' }] : []),
          ...(total > 1 ? [{ id: 'lead', label: 'Running lead' }] : []),
          ...(never && active ? [{ id: 'apart', label: 'Apart' }] : []),
          ...(total || allTotal ? [{ id: 'meetings', label: 'Every meeting' }] : []),
          { id: 'careers', label: 'Two careers' },
        ]}
      />
      {h2h.isPending && <div className="cv-wrap" style={{ paddingTop: 64 }}><SkeletonRows rows={6} label="Loading the meetings" /></div>}
      {data && total > 0 && (
        <>
          <WhereTheyMet pair={pair} data={data} meetings={meetings} scope={scope} reveal={reveal} />
          {meetings.length > MANY && <RunningLead pair={pair} meetings={meetings} scope={scope} reveal={reveal} />}
          <Meetings pair={pair} meetings={meetings} scope={scope} all={all} setAll={setAll} />
        </>
      )}
      {never && active > 0 && <Apart a={a} b={b} filters={filters} words={words} title={apartTitle} />}
      {never && everything.data && allTotal > 0 && (
        <Meetings
          pair={pair}
          meetings={oldestFirst(everything.data.matches)}
          scope={`${sa} v ${sb} · all ${allTotal} ${allTotal === 1 ? 'meeting' : 'meetings'}`}
          all={all}
          setAll={setAll}
          question="Outside these filters."
        />
      )}
      <Careers a={a} b={b} />
    </main>
  );
}

export default function VersusPage() {
  const { a: slugA, b: slugB } = useParams();
  const [search] = useSearchParams();
  const tour = asTour(search.get('tour'));
  const A = useResolved(slugA ?? search.get('a') ?? undefined, tour);
  const B = useResolved(slugB, A.player?.tour ?? tour);
  const a = A.player;
  const b = B.player;
  const pair = !!slugA && !!slugB;
  useDocumentTitle(a && b ? shortNames(a.name, b.name).join(' vs ') : 'Matchup');

  let problem: string | null = null;
  if (a === null || b === null) {
    problem = `No player called “${a === null ? slugA ?? search.get('a') : slugB}”`;
  } else if (a && b && a.tour !== b.tour) {
    problem = `${a.name} and ${b.name} play on different tours`;
  } else if (a && b && a.name === b.name) {
    problem = 'Pick two different players';
  }
  if (pair && a && b && !problem) return <PairBody key={`${a.name}|${b.name}`} a={a} b={b} />;

  const failed = (A.q.isError && a !== null) || (B.q.isError && b !== null);
  const waiting = pair && !problem && !failed;
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap vs-intro">
          <h1 className="cv-h1">{problem ?? 'Matchup'}</h1>
          <p className="cv-lede">
            {problem ? 'Choose the two players here.' : 'Pick two players from one tour for every meeting, who led when, and both careers side by side.'}
          </p>
          {failed && <div style={{ marginTop: 24 }}><BlockError message="These players did not load" onRetry={() => { void A.q.refetch(); void B.q.refetch(); }} /></div>}
        </div>
        <div className="cv-line" />
        {waiting
          ? <Skeleton label="Loading the matchup" style={{ padding: 28 }}><SkelBar height={150} /></Skeleton>
          : <PairPicker a={a} b={problem && a && b && a.tour !== b.tour ? undefined : b} />}
        <div className="cv-line" />
      </div>
      {!waiting && <Rivalries />}
    </main>
  );
}
