/**
 * Tournament: /tournament (browse) and /tournament/:slug/:year (one edition).
 * URL state: ?tour=M|F, ?qualifying=1, ?round=QF, and ?began=2024-01-01 where
 * one name holds several editions in a year.
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { resolveTournament } from '../../api/directory';
import { get } from '../../api/http';
import CopyButton from '../../components/CopyButton';
import { Select } from '../../components/FilterBar';
import { Arrow } from '../../components/Icons';
import Missing from '../../components/Missing';
import PageStrip from '../../components/PageStrip';
import Section from '../../components/Section';
import SetBlock from '../../components/SetCells';
import { BlockError, PageWait, SkelBar, Skeleton, SkeletonRows } from '../../components/States';
import { SurfaceTag } from '../../components/Tags';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { usePageField } from '../../hooks/usePageField';
import { useIsPhone } from '../../hooks/useViewport';
import type { Tour } from '../../lib/filters';
import { began, fmtDate, fmtDuration, fmtInt, levelLabel, tourLabel } from '../../lib/format';
import { tournamentPath } from '../../lib/slug';
import { fieldOf } from '../../lib/surface';
import { buildDraw, nearestYears, openingRound, starts, startingOn } from '../../lib/tournament';
import type { DrawStrengthRow, TournamentRecap } from '../../types/tennis';
import Browse, { TourSwitch } from './Browse';
import DrawMap, { RoundList } from './Draw';
import Final from './Final';
import { StatLeaders, Storylines } from './Storylines';
import { useQueryState } from './queryState';
import './tournament.css';

const asTour = (v: string | null): Tour | undefined => (v === 'M' || v === 'F' ? v : undefined);
const statusOf = (e: unknown) => (e as { response?: { status?: number } } | null)?.response?.status;

interface EditionProps {
  name: string;
  tour: Tour;
  year: number;
  years: number[];
  tours: Tour[];
}

const recapOf = (p: { name: string; tour: Tour }, year: number, qualifying: boolean) => ({
  queryKey: ['recap', p.name, year, p.tour, qualifying],
  queryFn: () => get<TournamentRecap>('/tournament/recap', { tournament: p.name, year, tour: p.tour, main_draw_only: !qualifying }),
});

/** Which event, which tour, which year. */
function EditionBar({ name, tour, year, years, tours }: EditionProps) {
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [params] = useQueryState();
  const held = years.includes(year);
  const prev = years.filter(y => y < year).at(-1);
  const next = years.find(y => y > year);
  const go = (y: number, t: Tour = tour) => navigate(tournamentPath(name, y, t) + (params.get('qualifying') === '1' ? '&qualifying=1' : ''));
  const step = (y: number | undefined, back: boolean) => (
    <button type="button" className="cv-icon-btn" disabled={!y} aria-label={y ? `${y} edition` : back ? 'No earlier edition' : 'No later edition'} onClick={() => y && go(y)}>
      <Arrow back={back} />
    </button>
  );
  const all = [...years].reverse().map(y => ({ value: String(y), label: String(y) }));
  return (
    <div className="tn-bar">
      <Link to={`/tournament${tour === 'F' ? '?tour=F' : ''}`} className="cv-n cv-tall" aria-label="All tournaments">{phone ? 'All' : 'All tournaments'}</Link>
      {tours.length > 1 && <TourSwitch tour={tour} onChange={t => navigate(tournamentPath(name, year, t))} />}
      <span className="tn-years">
        {step(prev, true)}
        <Select
          label="Year"
          value={String(year)}
          onChange={y => go(Number(y))}
          options={held ? all : [{ value: String(year), label: String(year) }, ...all]}
        />
        {step(next, false)}
      </span>
    </div>
  );
}

/** A year without this event: the editions on either side, with their finals. */
function NoEdition(p: EditionProps) {
  const near = nearestYears(p.years, p.year);
  const recaps = useQueries({ queries: near.map(y => recapOf(p, y, false)) });
  const surface = recaps.find(r => r.data)?.data?.meta.surface;
  usePageField(fieldOf(surface));
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap">
          <EditionBar {...p} />
          <h1 className="tn-title" data-long={p.name.length > 14}>{p.name} <span>{p.year}</span></h1>
          <div role="status" className="tn-none">
            <h2>No {p.year} edition</h2>
            <p>The data has no {p.name} matches for {p.year}{near.length > 0 && `. The nearest ${near.length > 1 ? 'editions are' : 'edition is'} ${near.join(' and ')}`}.</p>
          </div>
        </div>
        <div className="cv-line" />
        <div className="tn-near">
          {near.map((y, i) => {
            const { data, isPending } = recaps[i];
            const final = data?.matches_by_round.find(g => g.round === 'F')?.matches[0];
            return (
              <section key={y} aria-label={`${y} edition`}>
                <div>
                  <p><b className="cv-d">{y}</b> {final && <span className="cv-quiet">final{final.time ? ` · ${fmtDuration(final.time)}` : ''}</span>}</p>
                  <Link to={tournamentPath(p.name, y, p.tour)} className={i ? 'cv-btn' : 'cv-btn cv-btn--solid'}>Go to {y}</Link>
                </div>
                {isPending && <Skeleton><SkelBar height={70} /></Skeleton>}
                {final && <SetBlock size="card" winner={final.winner_name} loser={final.loser_name} score={final.score} />}
              </section>
            );
          })}
        </div>
        <div className="cv-line" />
      </div>
      <Section id="editions" title="Every edition" question={`Years with ${p.name} matches in the data.`} scope={`${p.name} · ${tourLabel(p.tour)}`}>
        <ul className="tn-editions">
          {[...p.years].reverse().map(y => <li key={y}><Link to={tournamentPath(p.name, y, p.tour)} className="cv-n cv-tall cv-num">{y}</Link></li>)}
        </ul>
      </Section>
    </main>
  );
}

function Edition(p: EditionProps) {
  const { name, tour, year } = p;
  const [params, set] = useQueryState();
  const showQ = params.get('qualifying') === '1';
  const recapQ = useQuery(recapOf(p, year, showQ));
  const strengthQ = useQuery({
    queryKey: ['draw-strength', name, year, tour, showQ],
    queryFn: () => get<DrawStrengthRow[]>('/tournament/draw-strength', { tournament: name, year, tour, main_draw_only: !showQ }),
  });
  const recap = recapQ.data;
  usePageField(fieldOf(recap?.meta.surface));

  const began_ = starts(recap?.matches_by_round ?? []);
  const several = began_.length > 1;
  const start = several ? (began_.includes(params.get('began') ?? '') ? params.get('began')! : began_[0]) : undefined;
  const groups = recap ? (start ? startingOn(recap.matches_by_round, start) : recap.matches_by_round) : [];
  const draw = buildDraw(groups, showQ);
  const finals = draw.final ? [{ round: 'F', cells: [], matches: [draw.final] }] : [];
  // Everything that can be listed, latest round first.
  const lists = [...finals, ...draw.rounds];
  const asked = params.get('round');
  const opening = openingRound(draw.rounds) ?? lists[0]?.round;
  const current = lists.find(r => r.round === asked)?.round ?? opening;
  const pick = (round: string) => set({ round: round === opening ? null : round });

  const meta = recap?.meta;
  const main = groups.reduce((n, g) => n + (/^(Q\d|ER)$/.test(g.round) ? 0 : g.matches.length), 0);
  const qualifying = meta?.qualifying_matches ?? 0;
  const drawScope = `${name} ${year} · ${tourLabel(tour)} ${showQ ? 'with qualifying' : 'main draw'}`;
  const listScope = several ? `${drawScope}, all ${began_.length} editions of the year` : drawScope;
  const facts: ReactNode[] = meta ? [
    levelLabel(meta.level_name, tour),
    meta.surface && <SurfaceTag surface={meta.surface} />,
    (start ?? meta.date) && began(start ?? meta.date),
    main > 0 && <span className="cv-nowrap">{fmtInt(main)} main-draw {main === 1 ? 'match' : 'matches'}</span>,
  ].filter(Boolean) : [];

  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap">
          <EditionBar {...p} />
          <h1 className="tn-title" data-long={name.length > 14}>{name} <span>{year}</span></h1>
          <div className="tn-meta">
            {!recap && (recapQ.isError ? tourLabel(tour) : <Skeleton label="Loading the event"><SkelBar width={280} /></Skeleton>)}
            {facts.map((f, i) => <Fragment key={i}>{i > 0 && ' · '}{f}</Fragment>)}
          </div>
        </div>
        <div className="cv-line" />
        {recapQ.isPending && <div className="cv-wrap" style={{ paddingBlock: 28 }}><Skeleton label="Loading the final"><SkelBar height={150} /></Skeleton></div>}
        {recapQ.isError && <div className="cv-wrap" style={{ paddingBlock: 28 }}><BlockError message="This recap did not load" onRetry={() => recapQ.refetch()} /></div>}
        {draw.final && <><Final m={draw.final} /><div className="cv-line" /></>}
        <div className="cv-wrap tn-end">
          {several && (
            <Select
              label="Edition"
              value={start!}
              onChange={d => set({ began: d === began_[0] ? null : d, round: null })}
              options={began_.map(d => ({ value: d, label: `Began ${fmtDate(d)}` }))}
            />
          )}
          {qualifying > 0 && (
            <label className="cv-check">
              <input type="checkbox" checked={showQ} onChange={e => set({ qualifying: e.target.checked ? '1' : null, round: null })} />
              Show qualifying ({fmtInt(qualifying)} {qualifying === 1 ? 'match' : 'matches'})
            </label>
          )}
          <span className="tn-copy"><CopyButton /><CopyButton what="citation" /></span>
        </div>
      </div>
      <PageStrip name={`${name} ${year}`} items={[{ id: 'draw', label: 'Draw' }, { id: 'stories', label: 'Storylines' }, { id: 'leaders', label: 'Stat leaders' }]} />
      {recapQ.isPending && <div className="cv-wrap" style={{ paddingTop: 64 }}><SkeletonRows rows={6} label="Loading the draw" /></div>}
      {recap && (
        <>
          <Section id="draw" title="The draw" question={draw.final && draw.rounds.length ? 'Who came through whose section? Choose a round to list it.' : 'Choose a round to list it.'} scope={drawScope}>
            {draw.rounds.length > 0 && <DrawMap draw={draw} current={current} onPick={pick} />}
            {current && <RoundList rounds={lists} current={current} onPick={pick} event={{ tournament: name, tour, year, date: start ?? meta?.date ?? '', surface: meta?.surface }} />}
          </Section>
          <Storylines recap={recap} strength={strengthQ} scope={listScope} />
          <StatLeaders recap={recap} scope={listScope} />
        </>
      )}
    </main>
  );
}

function EditionRoute() {
  const { slug = '', year = '' } = useParams();
  const [params] = useSearchParams();
  const tour = asTour(params.get('tour'));
  const q = useQuery({ queryKey: ['resolveTournament', slug], queryFn: () => resolveTournament(slug), retry: false });
  const y = Number(year);
  const all = q.data?.tournaments;
  // The requested tour; else the tour that held this year; else the first.
  const t = all && ((tour && all.find(x => x.tour === tour)) || all.find(x => x.years.includes(y)) || all[0]);
  useDocumentTitle(t ? `${t.name} ${year}` : 'Tournament');

  if ((q.isError && statusOf(q.error) === 404) || !Number.isInteger(y)) return <Missing slug={slug} kind="tournament" />;
  if (!t) return <PageWait failed={q.isError} message="This tournament did not load" onRetry={() => q.refetch()} />;
  const props = { name: t.name, tour: t.tour, year: y, years: t.years, tours: all!.map(x => x.tour) };
  const key = `${t.tour}:${t.name}:${y}`;
  return t.years.includes(y) ? <Edition key={key} {...props} /> : <NoEdition key={key} {...props} />;
}

export default function TournamentPage() {
  const { slug } = useParams();
  return slug ? <EditionRoute /> : <Browse />;
}
