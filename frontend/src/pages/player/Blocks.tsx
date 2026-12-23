/** The smaller Player sections: record against ranked opponents, serve and return, recent matches. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import MatchList, { MatchRow } from '../../components/MatchRow';
import Record from '../../components/Record';
import Section from '../../components/Section';
import { BlockError, SkelBar, Skeleton, SkeletonRows } from '../../components/States';
import { EventLink, SurfaceTag } from '../../components/Tags';
import { CARD_ROWS_MAX, useViewportWidth } from '../../hooks/useViewport';
import type { Filters } from '../../lib/filters';
import { began, fmtDate, fmtInt, fmtPct, levelLabel, LOW_SAMPLE, roundName, tourLabel } from '../../lib/format';
import { labHref, playerMatchesSql } from '../../lib/labSql';
import { fromPlayerRow } from '../../lib/matches';
import { RANKINGS_BEGIN } from '../../lib/playerCharts';
import { setColumns } from '../../lib/score';
import type { PlayerMatchRow } from '../../types/tennis';
import {
  useCareerMatches, useFilteredSummary, useMatches, useReturn, useReturnPct, useServe, useServePct, useTopN, type Subject,
} from './data';

export function Ranked({ subject }: { subject: Subject }) {
  const { params, surname, finished, scope, who } = subject;
  const q = useTopN(params);
  const summary = useFilteredSummary(params);
  const career = useCareerMatches(who);
  const rows = ([5, 10, 20, 50, 100] as const).map(n => {
    const [wins, losses] = (q.data?.[`top${n}`]?.['W-L'] ?? '0-0').split('-').map(Number);
    return { n, wins, losses, total: wins + losses };
  });
  const known = rows[4].total;
  const begins = RANKINGS_BEGIN[who.tour];
  const early = (career.data?.by_year[0]?.year ?? 9999) < Number(begins.slice(0, 4));
  return (
    <Section
      id="ranked"
      title="Ranked opponents"
      question={`How ${finished ? 'did' : 'does'} ${surname} do against the best?`}
      scope={scope}
      side
      extra={<p className="cv-note">Each group includes the one above.</p>}
    >
      {q.isPending && <Skeleton label="Loading the record against ranked opponents"><SkelBar height={220} /></Skeleton>}
      {q.isError && <BlockError message="The record against ranked opponents did not load" onRetry={() => q.refetch()} />}
      {q.data && (
        <>
          <ol className="pl-ranked">
            {rows.map(r => (
              <li key={r.n}>
                <b>Top {r.n}</b>
                <span className="cv-bar" aria-hidden="true"><i data-low={r.total < LOW_SAMPLE} style={{ width: `${r.total ? (r.wins / r.total) * 100 : 0}%` }} /></span>
                <Record wins={r.wins} losses={r.losses} />
              </li>
            ))}
          </ol>
          <p aria-hidden="true" className="cv-note pl-axis"><span>0</span><span>50%</span><span>100%</span></p>
          {early && known > 0 && summary.data && (
            <p className="pl-under">
              <b>{fmtInt(known)} of {surname}’s {fmtInt(summary.data.total)} matches</b> were against an opponent with a known top-100 rank,
              all after rankings began on {fmtDate(begins)}.
            </p>
          )}
        </>
      )}
    </Section>
  );
}

interface RateRow {
  label: string;
  note?: string;
  value: number | null | undefined;
  /** Percentile on the tour; undefined where none is computed. */
  pct?: number | null;
}

function Rates({ title, rows }: { title: string; rows: RateRow[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ol className="pl-rates">
        {rows.map(r => {
          const p = r.pct == null ? null : Math.floor(r.pct);
          return (
            <li key={r.label}>
              <span><b>{r.label}</b>{r.note && <> <span className="cv-note cv-num cv-nowrap">{r.note}</span></>}</span>
              <span aria-hidden="true">{p != null && <span className="pl-pctl"><i style={{ left: `${p}%` }} /></span>}</span>
              <b className="cv-num">{fmtPct(r.value)}</b>
              <span className="cv-num cv-quiet">{p ?? '—'}<span className="cv-visually-hidden">{p == null ? ' no percentile' : ' percentile'}</span></span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function ServeReturn({ subject }: { subject: Subject }) {
  const { params, who, surname, scope, finished } = subject;
  const serve = useServe(params);
  const ret = useReturn(params);
  const sp = useServePct(who);
  const rp = useReturnPct(who);
  const summary = useFilteredSummary(params);
  const tour = tourLabel(who.tour);
  const n = serve.data?.matches_with_stats ?? 0;
  const total = summary.data?.total;
  const s = serve.data;
  const r = ret.data;

  return (
    <Section id="serve" title="Serve and return" question={n || serve.isPending ? `How ${finished ? 'did' : 'does'} ${surname} compare with the tour?` : undefined} scope={scope}>
      {(serve.isPending || ret.isPending) && <SkeletonRows rows={6} height={48} label="Loading serve and return" />}
      {(serve.isError || ret.isError) && (
        <BlockError message="Serve and return did not load" onRetry={() => { void serve.refetch(); void ret.refetch(); }} />
      )}
      {s && r && n === 0 && (
        <div className="pl-nostats">
          <h3>No point statistics</h3>
          <p className="cv-quiet">
            {total ? `None of these ${fmtInt(total)} matches has` : 'These matches have no'} serve or return figures in the data. They are recorded
            mainly for tour-level matches from the 1990s on.
          </p>
        </div>
      )}
      {s && r && n > 0 && (
        <>
          <div className="pl-pair pl-pair--wide">
            <Rates title="Serving" rows={[
              { label: 'Ace %', value: s['ace%'], pct: sp.data?.['ace%'] },
              { label: 'Double-fault %', value: s['df%'] },
              { label: '1st serve in', value: s['1st_in%'], pct: sp.data?.['1st_in%'] },
              { label: '1st serve won', value: s['1st_win%'], pct: sp.data?.['1st_win%'] },
              { label: '2nd serve won', value: s['2nd_win%'], pct: sp.data?.['2nd_win%'] },
              { label: 'Break points saved', value: s['bp_saved%'], pct: sp.data?.['bp_saved%'] },
              { label: 'Tiebreaks won', note: `${s.tb_won}–${s.tb_lost}`, value: s['tb_win%'], pct: sp.data?.['tb_win%'] },
            ]} />
            <Rates title="Returning" rows={[
              { label: '1st-serve return won', value: r['1st_return_win%'], pct: rp.data?.['1st_return_win%'] },
              { label: '2nd-serve return won', value: r['2nd_return_win%'], pct: rp.data?.['2nd_return_win%'] },
              { label: 'Break points converted', value: r['bp_converted%'], pct: rp.data?.['bp_converted%'] },
            ]} />
          </div>
          <p className="cv-note pl-under" style={{ maxWidth: '54em' }}>
            {sp.data?.tour_size
              ? `The mark and the last figure are ${surname}’s percentile among ${fmtInt(sp.data.tour_size)} ${tour} players: 99 is better than 99%. Percentiles always cover the whole career and ignore the filters above. `
              : ''}
            {total ? `${fmtInt(n)} of ${fmtInt(total)} matches have point statistics.` : `${fmtInt(n)} matches have point statistics.`}
          </p>
        </>
      )}
    </Section>
  );
}

/** Rows under their event's heading, for matches that come in runs from one event. */
function ByEvent({ rows }: { rows: PlayerMatchRow[] }) {
  const card = useViewportWidth() <= CARD_ROWS_MAX;
  const columns = setColumns(rows.map(r => r.score));
  const events: PlayerMatchRow[][] = [];
  for (const r of rows) {
    const run = events[events.length - 1];
    if (run && run[0].tournament === r.tournament && run[0].date === r.date) run.push(r);
    else events.push([r]);
  }
  return events.map(run => {
    const e = run[0];
    return (
      <div key={`${e.date}${e.tournament}`} className="pl-event">
        <p className="cv-quiet">
          <b><EventLink name={e.tournament} year={Number(e.date.slice(0, 4))} tour={e.tour} className="cv-tall" /> {e.date.slice(0, 4)}</b>
          <span><SurfaceTag surface={e.surface} /> · {levelLabel(e.level_name, e.tour)} · {began(e.date)}</span>
        </p>
        <ol>
          {run.map(fromPlayerRow).map(m => (
            <li key={m.key}><MatchRow m={m} card={card} columns={columns} heading={<b>{roundName(m.round)}</b>} /></li>
          ))}
        </ol>
      </div>
    );
  });
}

const SHOWN = 5;

export function RecentMatches({ subject, filters }: { subject: Subject; filters: Filters }) {
  const { params, who, finished, scope } = subject;
  const q = useMatches(params);
  const [all, setAll] = useState(false);
  const rows = (finished ? q.data?.last20 : q.data?.recent52w) ?? [];
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <Section
      id="matches"
      title={finished ? 'Last matches' : 'Recent matches'}
      question={finished ? 'How did it end?' : 'What happened, set by set?'}
      scope={scope}
      side
      extra={rows.some(r => !r.player_rank || !r.opponent_rank) && <p className="cv-note">A dash is a rank the data does not have.</p>}
    >
      {q.isPending && <SkeletonRows rows={5} height={90} label="Loading matches" />}
      {q.isError && <BlockError message="Matches did not load" onRetry={() => q.refetch()} />}
      {q.data && !rows.length && <p className="cv-quiet">No matches to show.</p>}
      {shown.length > 0 && (finished ? <MatchList matches={shown.map(fromPlayerRow)} /> : <ByEvent rows={shown} />)}
      <div className="pl-more">
        {rows.length > SHOWN && (
          <button type="button" className="cv-btn" onClick={() => setAll(a => !a)}>
            {all ? 'Show fewer' : finished ? `Show the last ${rows.length}` : `Show all ${rows.length} from these 52 weeks`}
          </button>
        )}
        {q.data && <Link to={labHref(playerMatchesSql(who.player, who.tour, filters))} className="cv-a">All {fmtInt(q.data.total)} matches in the Lab</Link>}
      </div>
    </Section>
  );
}
