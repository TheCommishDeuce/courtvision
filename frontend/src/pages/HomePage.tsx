/**
 * Home. The field holds the search, the newest final and four season leaders;
 * below it, evidence comes first: an answer beside its question, a pair of
 * ranks beside their match. Every block loads and fails on its own.
 */
import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api/http';
import SearchBox from '../components/SearchBox';
import Section from '../components/Section';
import SetBlock, { SetShape } from '../components/SetCells';
import { BlockError, SkelBar, Skeleton } from '../components/States';
import { EventLink, PlayerLink, SurfaceTag } from '../components/Tags';
import { useMetaStats, useRecentUpsets, useStorylines } from '../hooks';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useIsPhone } from '../hooks/useViewport';
import { LAB_EXAMPLES, type LabExample } from '../lab/examples';
import type { Tour } from '../lib/filters';
import { began, fmtDate, fmtDayMonth, fmtInt, levelLabel, tourLabel } from '../lib/format';
import { legacyRedirect } from '../lib/legacy';
import { parseScore, setColumns, upsetGap } from '../lib/score';
import { playerPath, tournamentPath, versusPath } from '../lib/slug';
import { fieldOf } from '../lib/surface';
import type { RecentChampion, RecentUpset, Storyline } from '../types/tennis';
import './home.css';

const TRY: { label: string; to: string }[] = [
  { label: 'Sinner vs Alcaraz', to: versusPath('Jannik Sinner', 'Carlos Alcaraz') },
  { label: 'Iga Swiatek', to: playerPath('Iga Swiatek') },
  { label: 'Wimbledon 2025', to: tournamentPath('Wimbledon', 2025, 'M') },
  { label: 'Roland Garros', to: '/tournament/roland-garros' },
];
const TOURS: readonly Tour[] = ['M', 'F'];

/** The latest tour-level finals across weeks, newest first, so a quiet week still fills the column. */
const useLatestChampions = (tour: Tour) => useQuery({
  queryKey: ['champions', 'recent', tour],
  queryFn: () => get<RecentChampion[]>('/tournament/recent-champions', { tour, limit: 8, span: 'recent' }),
});

/** The newest final of either tour; ATP when both began the same day. */
function useNewestFinal() {
  const m = useLatestChampions('M');
  const f = useLatestChampions('F');
  const a = m.data?.[0];
  const b = f.data?.[0];
  const pending = m.isPending || f.isPending;
  if (pending || (!a && !b)) return { pending, final: null };
  const tour: Tour = !b || (a && a.date >= b.date) ? 'M' : 'F';
  return { pending, final: { tour, c: (tour === 'M' ? a : b)! } };
}

function FinalPanel({ c, tour, kicker }: { c: RecentChampion; tour: Tour; kicker?: string }) {
  return (
    <div className="home-final on-field cv-court" data-field={fieldOf(c.surface)}>
      <div>
        <p className="cv-quiet">{kicker && `${kicker} · `}<SurfaceTag surface={c.surface} /></p>
        <h3 className="cv-d"><EventLink name={c.tournament} year={c.year} tour={tour} /></h3>
        <p className="cv-quiet">{levelLabel(c.level_name, tour)} · {began(c.date)}</p>
      </div>
      <div><SetBlock size="card" winner={c.winner_name} loser={c.loser_name} score={c.score} /></div>
    </div>
  );
}

function Hero() {
  const { pending, final } = useNewestFinal();
  return (
    <div className="cv-wrap home-hero">
      <div className="home-ask">
        <h1 className="cv-h1">Find the story in a century of tennis results</h1>
        <div>
          <SearchBox look="hero" channel="hero" slashFocus placeholder="A player, a tournament, or two names" />
          <p className="home-try">
            <span className="cv-quiet">Try</span>
            {TRY.map(t => <Link key={t.to} to={t.to} className="cv-n cv-tall">{t.label}</Link>)}
          </p>
        </div>
      </div>
      {pending && <Skeleton label="Loading the newest final"><SkelBar height={300} /></Skeleton>}
      {final && <FinalPanel c={final.c} tour={final.tour} kicker={`Newest final · ${tourLabel(final.tour)}`} />}
    </div>
  );
}

/** Storyline links predate v1 (`?tab=…&y0=…`); send them to the current address. */
const storyHref = (link: string): string => {
  const [path, search = ''] = link.split('?');
  return legacyRedirect(path, search ? `?${search}` : '') ?? link;
};

/** What each storyline measures, in words. */
const STORY_LABEL: Record<string, string> = {
  most_wins: 'Wins', best_win_pct: 'Win rate', most_tb_won: 'Tiebreaks won', most_upsets: 'Upsets',
  most_comebacks: 'Comebacks', most_aces: 'Aces', best_ace_pct: 'Ace rate', best_first_win: '1st serve won',
  best_bp_saved: 'Break points saved', best_return: '1st-serve return won', best_bp_conv: 'Break points converted',
  longest_streak: 'Win streak',
};

function Leader({ s }: { s: Storyline }) {
  const label = `${tourLabel(s.tour)} · ${STORY_LABEL[s.type] ?? s.label}`;
  const rest = s.headline.startsWith(s.player_name) ? s.headline.slice(s.player_name.length) : null;
  return (
    <article>
      <p><Link to={storyHref(s.link)} className="cv-n cv-quiet home-leader-board">{label}</Link></p>
      <p className="cv-d home-leader-value">{s.value}</p>
      <p className="home-leader-name">{rest == null ? s.headline : <><PlayerLink name={s.player_name} />{rest}</>}</p>
      <p className="cv-quiet home-leader-detail">{s.detail}</p>
    </article>
  );
}

function Leading() {
  const q = useStorylines();
  return (
    <section aria-labelledby="lead-h">
      <div className="cv-line" />
      <div className="cv-wrap home-lead-head">
        <h2 id="lead-h">Leading this season</h2>
        <span className="cv-quiet">Tour level · {new Date().getFullYear()} · today’s four</span>
        <Link to="/records" className="cv-a">All records</Link>
      </div>
      <div className="cv-line" />
      {q.isError ? (
        <div className="cv-wrap" style={{ paddingBlock: 24 }}>
          <BlockError message="This season’s leaders did not load" onRetry={() => q.refetch()} />
        </div>
      ) : (
        <div className="home-leaders">
          {q.isPending
            ? [0, 1, 2, 3].map(i => (
              <article key={i}>
                <Skeleton label="Loading this season’s leaders">
                  <SkelBar width="55%" />
                  <SkelBar width="70%" height={46} style={{ margin: '16px 0' }} />
                  <SkelBar width="85%" />
                </Skeleton>
              </article>
            ))
            : q.data.map(s => <Leader key={`${s.type}-${s.tour}`} s={s} />)}
        </div>
      )}
    </section>
  );
}

function Facts() {
  const { data } = useMetaStats();
  return (
    <div className="cv-surround on-field">
      <p className="cv-wrap home-facts">
        {data && (
          <>
            {data.data_through && <b>Data through {fmtDate(data.data_through)}</b>}
            <span>{fmtInt(data.total_matches)} matches</span>
            <span>{data.year_min}–{data.year_max}</span>
            {data.total_matches_atp != null && <span>ATP {fmtInt(data.total_matches_atp)} · WTA {fmtInt(data.total_matches_wta)}</span>}
            {!!data.total_players && <span>{fmtInt(data.total_players)} players</span>}
          </>
        )}
      </p>
    </div>
  );
}

/** "17 years old" → a large 17 and quiet words; a score is drawn as set cells. */
function Evidence({ e }: { e: LabExample }) {
  if (parseScore(e.evidence).sets.length) return <SetShape score={e.evidence} />;
  const parts = e.evidence.split(/(\d[\d,.]*)/).map(p => p.trim()).filter(Boolean);
  return (
    <span className="home-evidence">
      {parts.map((p, i) => (
        <Fragment key={i}>{/^\d/.test(p) ? <span className="cv-d">{p}</span> : <span className="cv-quiet">{p}</span>}{' '}</Fragment>
      ))}
    </span>
  );
}

function TryAsking() {
  return (
    <Section
      id="ask"
      title="Try asking"
      question="Six questions the database can answer. Each opens in the Lab with its SQL."
      scope="An example answer first"
      extra={<Link to="/lab" className="cv-a">Open the Lab</Link>}
    >
      <ol className="home-questions">
        {LAB_EXAMPLES.map(e => (
          <li key={e.id}>
            <div><Evidence e={e} /></div>
            <div>
              <Link to={`/lab?example=${e.id}`} className="cv-n home-question">{e.question}</Link>
              <p className="cv-quiet">{e.teaser}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function RowsSkeleton() {
  return (
    <Skeleton>
      {[62, 48, 55, 44].map(w => (
        <div key={w} style={{ padding: '18px 0', borderTop: '1px solid var(--rule)', display: 'grid', gridTemplateColumns: '70px 1fr 98px', gap: 14 }}>
          <SkelBar height={48} />
          <div style={{ display: 'grid', gap: 12, alignContent: 'center' }}><SkelBar width={`${w}%`} /><SkelBar width={`${w - 12}%`} /></div>
          <SkelBar height={48} />
        </div>
      ))}
    </Skeleton>
  );
}

function Upset({ u, columns }: { u: RecentUpset; columns: number }) {
  const phone = useIsPhone();
  const width = phone ? '74px' : '84px';
  return (
    <li>
      <SetBlock
        winner={u.winner_name}
        loser={u.loser_name}
        score={u.score}
        columns={columns}
        lead={{ winner: Math.round(u.winner_rank!), loser: Math.round(u.loser_rank!), width }}
      />
      <p className="cv-quiet home-upset-note" style={{ paddingLeft: width }}>
        upset +{fmtInt(upsetGap(u.winner_rank, u.loser_rank))} ·{' '}
        <EventLink name={u.tournament} year={Number(u.date.slice(0, 4))} tour={u.tour} /> · {u.round} · {began(u.date)}
      </p>
    </li>
  );
}

function UpsetColumn({ tour }: { tour: Tour }) {
  const q = useRecentUpsets(tour);
  const rows = (q.data ?? [])
    .filter(u => upsetGap(u.winner_rank, u.loser_rank) != null)
    .sort((a, b) => (b.rank_diff ?? 0) - (a.rank_diff ?? 0))
    .slice(0, 4);
  const columns = setColumns(rows.map(u => u.score));
  return (
    <div>
      <h3>{tourLabel(tour)}</h3>
      {q.isPending && <RowsSkeleton />}
      {q.isError && <BlockError message={`${tourLabel(tour)} upsets did not load`} onRetry={() => q.refetch()} />}
      {q.data && !rows.length && <p className="cv-quiet">No upsets in recent weeks.</p>}
      <ol className="home-upsets">{rows.map(u => <Upset key={`${u.date}-${u.winner_name}-${u.loser_name}`} u={u} columns={columns} />)}</ol>
    </div>
  );
}

function ChampionColumn({ tour }: { tour: Tour }) {
  const q = useLatestChampions(tour);
  const phone = useIsPhone();
  const { final } = useNewestFinal();
  // The newest final already leads the page.
  const rows = (q.data ?? []).filter(c => c !== final?.c).slice(0, phone ? 4 : 5);
  const [first, ...rest] = rows;
  const columns = setColumns(rest.map(c => c.score));
  return (
    <div>
      <h3>{tourLabel(tour)}</h3>
      {q.isPending && <RowsSkeleton />}
      {q.isError && <BlockError message={`${tourLabel(tour)} champions did not load`} onRetry={() => q.refetch()} />}
      {first && <FinalPanel c={first} tour={tour} />}
      <ol className="home-champions">
        {rest.map(c => (
          <li key={`${c.tournament}-${c.year}`}>
            <p className="cv-quiet">
              <EventLink name={c.tournament} year={c.year} tour={tour} className="cv-tall" />{' '}
              <span><SurfaceTag surface={c.surface} /> · {levelLabel(c.level_name, tour)} · began {fmtDayMonth(c.date)}</span>
            </p>
            <SetBlock winner={c.winner_name} loser={c.loser_name} score={c.score} columns={columns} />
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function HomePage() {
  useDocumentTitle(null);
  return (
    <main>
      <div className="cv-court on-field">
        <Hero />
        <Leading />
      </div>
      <Facts />
      <TryAsking />
      <Section id="upsets" title="Recent upsets" question="Who has just beaten the rankings?" scope="Rank of the winner over rank of the loser">
        <div className="home-cols">{TOURS.map(t => <UpsetColumn key={t} tour={t} />)}</div>
      </Section>
      <Section
        id="champions"
        title="Latest champions"
        question="Who won the most recent tour-level events?"
        scope={`Tour level · ${new Date().getFullYear()}`}
        extra={<Link to="/tournament" className="cv-a">All tournaments</Link>}
      >
        <div className="home-cols">{TOURS.map(t => <ChampionColumn key={t} tour={t} />)}</div>
      </Section>
    </main>
  );
}
