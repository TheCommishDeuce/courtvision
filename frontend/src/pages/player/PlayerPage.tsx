/**
 * Player: /player/:slug. `?tour=` picks between two players who share a slug;
 * filters are surface / level / from / to in the query string. The page opens
 * in the player's best surface, and in the filtered one while filtering.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { fetchPlayerSummary } from '../../api/client';
import { resolvePlayer, type DirectoryPlayer } from '../../api/directory';
import type { PlayerFilterParams } from '../../api/player';
import FilterBar from '../../components/FilterBar';
import Missing from '../../components/Missing';
import PageStrip from '../../components/PageStrip';
import { BlockError, EmptyState, SkelBar, Skeleton } from '../../components/States';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useFilters, type FilterKey } from '../../hooks/useFilters';
import { usePageField } from '../../hooks/usePageField';
import { useMetaStats } from '../../hooks';
import { countActive, describeFilters, toApiParams, type Filters, type Tour } from '../../lib/filters';
import { record, surname as surnameOf } from '../../lib/format';
import { isFinished } from '../../lib/playerCharts';
import { bestSurface, fieldOf, SURFACES } from '../../lib/surface';
import { RecentMatches, Ranked, ServeReturn } from './Blocks';
import Career from './Career';
import { useCareerMatches, useFilteredSummary, type Subject } from './data';
import Form from './Form';
import Identity from './Identity';
import Splits from './Splits';
import './player.css';

const FILTER_KEYS: readonly FilterKey[] = ['surface', 'level', 'from', 'to'];
const CURRENT_YEAR = new Date().getFullYear();

const asTour = (v: string | null): Tour | undefined => (v === 'M' || v === 'F' ? v : undefined);
const statusOf = (e: unknown) => (e as { response?: { status?: number } } | null)?.response?.status;

const RECENT = [
  { id: 'form', label: 'Form' }, { id: 'ranked', label: 'Ranked opponents' }, { id: 'splits', label: 'Splits' },
  { id: 'career', label: 'Career' }, { id: 'serve', label: 'Serve and return' }, { id: 'matches', label: 'Matches' },
];
const LOOKING_BACK = [
  { id: 'career', label: 'Career' }, { id: 'ranked', label: 'Ranked opponents' }, { id: 'splits', label: 'Splits' },
  { id: 'serve', label: 'Serve and return' }, { id: 'matches', label: 'Last matches' },
];

const paramsFor = (player: DirectoryPlayer, f: Filters): PlayerFilterParams => ({ player: player.name, ...toApiParams(f), tour: player.tour });

function PlayerBody({ player, namesakes }: { player: DirectoryPlayer; namesakes: DirectoryPlayer[] }) {
  useDocumentTitle(player.name);
  const who = useMemo(() => ({ player: player.name, tour: player.tour }), [player.name, player.tour]);
  const defaults = useMemo<Filters>(() => ({ tour: player.tour, surface: 'All', level: 'All', from: null, to: null }), [player.tour]);
  const { filters, setFilters, resetFilters } = useFilters(defaults, FILTER_KEYS);
  const active = countActive(filters, defaults);
  const params = useMemo(() => paramsFor(player, filters), [player, filters]);
  const filtered = useFilteredSummary(params, active > 0);
  const career = useCareerMatches(who);
  const meta = useMetaStats();

  const surface = filters.surface === 'All' ? null : filters.surface;
  const records = (career.data?.by_surface ?? []).map(r => ({ ...r, surface: r.surface ?? null }));
  usePageField(fieldOf(surface ?? bestSurface(records)?.surface));

  const surname = surnameOf(player.name);
  const span: [number, number] = [player.first_year ?? 1968, player.last_year ?? CURRENT_YEAR];
  const finished = isFinished(career.data?.last20[0]?.date, meta.data?.data_through);
  const whole = finished ? `whole career, ${span[0]}–${span[1]}` : 'whole career';
  const words = describeFilters(filters, '', span);
  const subject: Subject = { who, params, surname, finished, scope: `${player.name} · ${words || whole}` };
  const f = filtered.data;
  const empty = active > 0 && f?.total === 0;
  const surfaceNotes = career.data && Object.fromEntries(SURFACES.map(s => {
    const r = records.find(x => x.surface === s);
    if (!r) return [s, null];
    const rec = record(r.wins, r.total - r.wins);
    return [s, rec.low ? rec.wl : `${rec.pct} · ${rec.wl}`];
  }));

  const blocks = {
    form: <Form key="form" subject={subject} />,
    ranked: <Ranked key="ranked" subject={subject} />,
    splits: <Splits key="splits" subject={subject} />,
    career: <Career key="career" subject={subject} />,
    serve: <ServeReturn key="serve" subject={subject} />,
    matches: <RecentMatches key="matches" subject={subject} filters={filters} />,
  };
  const items = finished ? LOOKING_BACK : RECENT;

  return (
    <main>
      <div className="cv-court on-field">
        <Identity who={who} namesakes={namesakes} finished={finished} surface={surface} />
        <div className="cv-line" />
        <div className="cv-wrap">
          <FilterBar
            value={filters}
            onChange={setFilters}
            onReset={resetFilters}
            active={active}
            summary={words || `All surfaces, all levels, ${span[0]}–${span[1]}`}
            detail={f ? `${f.total} matches` : undefined}
            yearMin={span[0]}
            yearMax={span[1]}
            surfaceNotes={surfaceNotes}
            count={{ key: player.name, of: async d => (await fetchPlayerSummary(paramsFor(player, d))).total }}
          />
        </div>
      </div>
      <PageStrip name={player.name} items={empty ? items.filter(i => i.id === 'career') : items} />
      {filtered.isError && (
        <div className="cv-wrap" style={{ paddingTop: 32 }}><BlockError message="The filtered record did not load" onRetry={() => filtered.refetch()} /></div>
      )}
      {empty ? (
        <>
          <div className="cv-wrap" style={{ paddingTop: 40 }}>
            <EmptyState
              title={`No matches: ${words}`}
              action={<button type="button" className="cv-btn cv-btn--solid" onClick={resetFilters}>Clear filters</button>}
            >
              {surface && filters.level === 'All' && filters.from == null && filters.to == null
                ? `${player.name} has never played a match on ${surface.toLowerCase()}.`
                : `${player.name} has no matches for this combination.`}{' '}
              The career below is not filtered.
            </EmptyState>
          </div>
          <Career subject={{ ...subject, params: who, scope: `${player.name} · ${whole}` }} />
        </>
      ) : items.map(i => blocks[i.id as keyof typeof blocks])}
    </main>
  );
}

export default function PlayerPage() {
  const { slug = '' } = useParams();
  const [search] = useSearchParams();
  const tour = asTour(search.get('tour'));
  const q = useQuery({ queryKey: ['resolvePlayer', slug], queryFn: () => resolvePlayer(slug), retry: false });

  if (q.isError && statusOf(q.error) === 404) return <Missing slug={slug} kind="player" />;
  if (!q.data) {
    return (
      <main>
        <div className="cv-court on-field">
          <div className="cv-wrap" style={{ paddingBlock: 40, minHeight: 420 }}>
            {q.isError ? <BlockError message="This player did not load" onRetry={() => q.refetch()} /> : (
              <Skeleton label="Loading player">
                <SkelBar width={90} /><SkelBar width="min(420px, 80%)" height={150} style={{ margin: '20px 0' }} /><SkelBar width="min(360px, 70%)" />
              </Skeleton>
            )}
          </div>
        </div>
      </main>
    );
  }
  const all = q.data.players;
  const player = (tour && all.find(p => p.tour === tour)) || all[0];
  // Re-key on the player so filter state and open rows never leak between players.
  return <PlayerBody key={`${player.tour}:${player.name}`} player={player} namesakes={all.filter(p => p !== player)} />;
}
