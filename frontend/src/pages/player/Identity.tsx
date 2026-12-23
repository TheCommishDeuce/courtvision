/** The Player page's field: who this is, their best surface, and the career in three figures. Never filtered. */
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import type { DirectoryPlayer } from '../../api/directory';
import CopyButton from '../../components/CopyButton';
import { Glyph } from '../../components/Icons';
import { BlockError, SkelBar, Skeleton } from '../../components/States';
import { countryName } from '../../lib/country';
import type { Tour } from '../../lib/filters';
import { fmtDate, fmtInt, fmtRank, record, tourLabel } from '../../lib/format';
import { displayName, firstAtOrBetter, RANKINGS_BEGIN } from '../../lib/playerCharts';
import { fillSearch } from '../../lib/searchBus';
import { playerPath } from '../../lib/slug';
import { bestSurface, type Surface } from '../../lib/surface';
import type { PlayerSummary, RankHistoryPoint, WinPctRow } from '../../types/tennis';
import { useCareerMatches, useCareerSummary, useRankHistory, type Who } from './data';

const HAND: Record<string, string> = { R: 'right-handed', L: 'left-handed' };

function PlayerName({ name }: { name: string }) {
  const { lines, long } = displayName(name);
  return (
    <h1 className={long ? 'pl-name pl-name--long' : 'pl-name'}>
      {lines.map((l, i) => <Fragment key={l}>{i > 0 && ' '}<span>{l}</span></Fragment>)}
    </h1>
  );
}

/** Why the page has this colour: the best surface, or the one filtered to. */
function SurfaceLine({ rows, filtered }: { rows: WinPctRow[]; filtered: Surface | null }) {
  const records = rows.map(r => ({ ...r, surface: r.surface ?? null }));
  const shown = filtered ? records.find(r => r.surface === filtered) : bestSurface(records);
  if (!shown) return filtered ? <p><b><Glyph surface={filtered} /> Never played on {filtered.toLowerCase()}</b></p> : null;
  const surface = filtered ?? (shown.surface as Surface);
  const r = record(shown.wins, shown.total - shown.wins);
  return <p><b><Glyph surface={surface} /> {filtered ? 'On' : 'Best on'} {surface.toLowerCase()}: {r.low ? r.wl : `${r.pct} · ${r.wl}`}</b></p>;
}

function Titles({ s }: { s: PlayerSummary }) {
  const all = [
    { n: s.gs_titles, label: s.gs_titles === 1 ? 'Grand Slam' : 'Grand Slams' },
    { n: s.tour_titles, label: s.tour_titles === 1 ? 'Tour title' : 'Tour titles' },
    { n: s.challenger_titles, label: 'Challenger' },
    { n: s.itf_titles, label: 'ITF' },
  ].filter(t => t.n > 0);
  const shown = all.length ? all : [{ n: 0, label: 'Titles' }];
  return (
    <dl
      className="pl-titles"
      data-few={shown.length < 3}
      style={{ gridTemplateColumns: shown.length < 3 ? '1.25fr 1fr' : shown.map((_, i) => (!i ? '1.6fr' : i === 3 ? '0.6fr' : '1fr')).join(' ') }}
    >
      {shown.map(t => <div key={t.label}><dt>{t.label}</dt><dd className="cv-d">{t.n}</dd></div>)}
    </dl>
  );
}

function Rank({ s, history, tour, lastMatch }: { s: PlayerSummary; history: RankHistoryPoint[]; tour: Tour; lastMatch?: string }) {
  const ranked = history.filter(p => p.rank > 0);
  const last = ranked[ranked.length - 1];
  const high = s.career_high_rank;
  const reached = high != null ? firstAtOrBetter(ranked, high) : undefined;
  return (
    <div>
      <dt>Latest rank</dt>
      <dd className="cv-d pl-figure">{last ? fmtRank(last.rank) : '—'}</dd>
      <dd>{last ? <>at their last {lastMatch && lastMatch.slice(0, 10) !== last.date.slice(0, 10) && 'ranked '}match, <span className="cv-nowrap">{fmtDate(last.date)}</span></> : `no ranking on record since they began on ${fmtDate(RANKINGS_BEGIN[tour])}`}</dd>
      {high != null && reached && (
        <dd className="cv-quiet">Career high {fmtRank(high)}, first reached <span className="cv-nowrap">{fmtDate(reached.date)}</span></dd>
      )}
    </div>
  );
}

/** A finished career: how long it lasted says more than the rank at the last match. */
function Seasons({ s, rows, first, tour }: { s: PlayerSummary; rows: WinPctRow[]; first: number | null; tour: Tour }) {
  const years = rows.map(r => r.year ?? 0).filter(Boolean);
  const begins = RANKINGS_BEGIN[tour];
  const early = first != null && first < Number(begins.slice(0, 4));
  return (
    <div>
      <dt>Seasons</dt>
      <dd className="cv-d pl-figure">{years.length || '—'}</dd>
      {years.length > 0 && <dd>{Math.min(...years)}–{Math.max(...years)}</dd>}
      <dd className="cv-quiet">
        {s.career_high_rank != null ? `Career high ${fmtRank(s.career_high_rank)}` : 'No ranking on record'}
        {early && <>, but rankings only begin on <span className="cv-nowrap">{fmtDate(begins)}</span></>}
      </dd>
    </div>
  );
}

export default function Identity({ who, namesakes, finished, surface }: {
  who: Who; namesakes: DirectoryPlayer[]; finished: boolean; surface: Surface | null;
}) {
  const summary = useCareerSummary(who);
  const ranks = useRankHistory(who);
  const career = useCareerMatches(who);
  const s = summary.data;
  const rec = s && record(s.wins, s.losses);
  const facts = s && [
    s.birthdate && (finished || s.age == null ? `Born ${fmtDate(s.birthdate)}` : `Age ${s.age} (born ${fmtDate(s.birthdate)})`),
    s.hand && HAND[s.hand] && `Plays ${HAND[s.hand]}`,
    s.height && `${Math.round(s.height)} cm`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="pl-hero">
      <div className="pl-who">
        <p>{[tourLabel(who.tour), s?.country && countryName(s.country)].filter(Boolean).join(' · ')}</p>
        <PlayerName name={who.player} />
        {career.data && <SurfaceLine rows={career.data.by_surface} filtered={surface} />}
        {facts && <p className="cv-quiet">{facts}</p>}
        <div className="cv-btns pl-actions">
          <button type="button" className="cv-btn cv-btn--solid" onClick={() => fillSearch('header', `${who.player} vs `)}>Compare with…</button>
          <CopyButton />
          <CopyButton what="citation" />
        </div>
        {namesakes.length > 0 && (
          <p className="pl-namesake">
            Also on record under this name:{' '}
            {namesakes.map((n, i) => (
              <span key={n.tour}>{i > 0 && ', '}<Link className="cv-n cv-tall" to={playerPath(n.name, n.tour)}>{n.name} ({tourLabel(n.tour)})</Link></span>
            ))}
          </p>
        )}
      </div>
      <div className="pl-career">
        {summary.isPending && (
          <Skeleton label="Loading the career" style={{ padding: 26 }}>
            <SkelBar width="40%" /><SkelBar width="70%" height={56} style={{ margin: '14px 0' }} /><SkelBar width="55%" />
          </Skeleton>
        )}
        {summary.isError && <div style={{ padding: 26 }}><BlockError message="The career summary did not load" onRetry={() => summary.refetch()} /></div>}
        {s && rec && (
          <>
            <dl className="pl-figures">
              <div>
                <dt>Career record</dt>
                <dd className="cv-d pl-figure">{rec.low ? rec.wl : rec.pct}</dd>
                <dd>{fmtInt(s.wins)}–{fmtInt(s.losses)} · {fmtInt(s.total)} matches</dd>
              </div>
              {finished
                ? <Seasons s={s} rows={career.data?.by_year ?? []} first={career.data?.by_year[0]?.year ?? null} tour={who.tour} />
                : <Rank s={s} history={ranks.data ?? []} tour={who.tour} lastMatch={career.data?.last20[0]?.date} />}
            </dl>
            <Titles s={s} />
          </>
        )}
      </div>
    </div>
  );
}
