/** Career: ranking above wins and losses on one shared line of years, then the record by surface and level. */
import type { ReactNode } from 'react';
import { Glyph } from '../../components/Icons';
import Record from '../../components/Record';
import Section from '../../components/Section';
import { BlockError, SkelBar, Skeleton } from '../../components/States';
import { SurfaceTag } from '../../components/Tags';
import { useIsPhone, useViewportWidth } from '../../hooks/useViewport';
import { began, fmtDate, fmtInt, fmtPct, levelLabel, LOW_SAMPLE } from '../../lib/format';
import {
  byLevelOrder, placeFlags, rankByYear, rankLine, rankMilestones, RANKINGS_BEGIN, seasons, surfaceLevelGrid,
  yearPosition, type Flag, type GridCell, type Season,
} from '../../lib/playerCharts';
import { asSurface } from '../../lib/surface';
import type { RankHistoryPoint, WinPctRow } from '../../types/tennis';
import { useHeatmap, useMatches, useMilestones, useRankHistory, type Subject } from './data';

const monthYear = (iso: string) => fmtDate(iso).replace(/^\d+ /, '');

function RankPlot({ history, list, subject }: { history: RankHistoryPoint[]; list: Season[]; subject: Subject }) {
  const phone = useIsPhone();
  const width = useViewportWidth();
  const first = list[0].year;
  const n = list.length;
  const line = rankLine(history, first, n);
  const inside = history.filter(p => p.rank > 0 && Number(p.date.slice(0, 4)) >= first && Number(p.date.slice(0, 4)) < first + n);
  if (!line.path) return <p className="cv-quiet" style={{ marginBottom: 26 }}>No ranking on record for these years.</p>;

  // Close enough to the drawn size to keep labels off each other.
  const gutter = phone ? 16 : Math.min(80, width * 0.0625);
  const plot = (Math.min(1248, width - 2 * gutter) * (phone ? 1 : 60 / 78)) - (phone ? 38 : 48);
  const inRange = rankMilestones(history).filter(m => Number(m.date.slice(0, 4)) >= first && Number(m.date.slice(0, 4)) < first + n);
  const begins = RANKINGS_BEGIN[subject.who.tour];
  const start = Number(begins.slice(0, 4)) >= first ? yearPosition(begins, first, n) : 0;
  const late = start > 12;
  const height = late ? 130 : phone ? 170 : 200;
  const { flags, rest } = placeFlags(inRange, line, inside, first, n, plot, height, late ? (start / 100) * plot : 0);

  return (
    <>
      <p className="cv-note">Ranking at each event, log scale</p>
      <div className={late ? 'pl-rank pl-rank--late' : 'pl-rank'} style={{ height }}>
        {line.gridlines.map(g => (
          <span key={g.rank} aria-hidden="true" className="pl-rank-line" style={{ top: `${g.top}%`, left: late ? `${start}%` : 0 }}><span>{fmtInt(g.rank)}</span></span>
        ))}
        {late && (
          <p className="pl-rank-none" style={{ width: `${start}%` }}>
            <span><b>No rankings before {fmtDate(begins)}</b><br />
              {subject.surname} was #{fmtInt(inside[0].rank)} on {inside[0].date.slice(0, 10) === begins ? 'the first list' : `their first, ${fmtDate(inside[0].date)}`}
            </span>
          </p>
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={line.path} fill="none" stroke="var(--ink)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>
        {flags.map((f: Flag) => (
          <span
            key={f.label}
            aria-hidden="true"
            className="pl-flag"
            data-above={f.above}
            data-before={f.before}
            style={{ top: `${f.top}%`, ...(f.before ? { right: `${100 - f.left}%` } : { left: `${f.left}%` }) }}
          >
            <b>{f.label}</b><br />{monthYear(f.date)}
          </span>
        ))}
      </div>
      {rest.length > 0 && <p className="cv-note pl-rank-rest">Also {rest.map(m => `${m.label.replace('Top', 'top').replace('Best', 'best')} in ${monthYear(m.date)}`).join(', ')}.</p>}
    </>
  );
}

/** Seasons that still have room for their figures; past it the table below carries them. */
const FIGURES_FIT = { phone: 10, wide: 26 };

function SeasonBars({ list }: { list: Season[] }) {
  const phone = useIsPhone();
  const n = list.length;
  const figures = n <= (phone ? FIGURES_FIT.phone : FIGURES_FIT.wide);
  const wide = !phone && n <= 12;
  const step = figures ? 1 : Math.ceil(n / (phone ? 8 : 16));
  const scale = Math.min(1.5, 112 / Math.max(1, ...list.map(s => s.wins)), 74 / Math.max(1, ...list.map(s => s.losses)));
  const deepest = Math.max(...list.map(s => s.losses)) * scale;
  return (
    <>
      <p className="cv-note">Wins above the line, losses below{figures && ', win % on top'}</p>
      <ol
        className={wide ? 'pl-seasons' : 'pl-seasons pl-seasons--tight'}
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, columnGap: wide ? 8 : n > 30 ? 2 : 4 }}
      >
        {list.map((s, i) => {
          const total = s.wins + s.losses;
          const low = total < LOW_SAMPLE;
          return (
            <li key={s.year} title={total ? `${s.year}: ${s.wins}–${s.losses}, ${fmtPct((s.wins / total) * 100)}` : `${s.year}: no matches`}>
              <span className="pl-season-won">
                {figures && <span className={low ? 'cv-quiet' : 'pl-season-pct'}>{total ? (low ? '—' : fmtPct((s.wins / total) * 100).slice(0, wide ? undefined : -1)) : ''}</span>}
                <i style={{ height: s.wins * scale }} />
              </span>
              <span className="pl-season-lost" style={{ height: Math.max(12, deepest) + 8 }}>
                {total > 0 && <i style={{ height: Math.max(s.losses * scale, 5) }} />}
              </span>
              {figures && (wide
                ? <span className="cv-num cv-note">{total ? `${s.wins}–${s.losses}` : ' '}</span>
                : <><span className="cv-num cv-note pl-season-w">{total ? s.wins : ' '}</span><span className="cv-num cv-note">{total ? s.losses : ' '}</span></>)}
              <b>{i % step === 0 ? (wide ? s.year : `’${String(s.year).slice(2)}`) : ' '}</b>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function SeasonTable({ list, history }: { list: Season[]; history: RankHistoryPoint[] }) {
  const ranks = rankByYear(history);
  return (
    <details className="cv-details">
      <summary>Show as a table</summary>
      <table className="cv-table">
        <thead><tr><th scope="col">Season</th><th scope="col">Record</th><th scope="col">Best rank</th><th scope="col">Last rank</th></tr></thead>
        <tbody>
          {[...list].reverse().filter(s => s.wins + s.losses > 0).map(s => (
            <tr key={s.year}>
              <th scope="row">{s.year}</th>
              <td><Record wins={s.wins} losses={s.losses} /></td>
              <td>{ranks.has(s.year) ? `#${fmtInt(ranks.get(s.year)!.best)}` : '—'}</td>
              <td>{ranks.has(s.year) ? `#${fmtInt(ranks.get(s.year)!.last)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function CareerFigure({ subject }: { subject: Subject }) {
  const { params, who } = subject;
  const matches = useMatches(params);
  const ranks = useRankHistory(who);
  const miles = useMilestones(who);
  const list = matches.data ? seasons(matches.data.by_year) : [];
  const m = miles.data;
  const title = m?.first_title_date && `First title: ${m.first_title_tournament}, ${began(m.first_title_date)}.`;
  const tourTitle = m?.first_tour_title_date && m.first_tour_title_date !== m.first_title_date
    && `First tour-level title: ${m.first_tour_title_tournament}, ${began(m.first_tour_title_date)}.`;
  if (matches.isPending || ranks.isPending) return <Skeleton label="Loading the career"><SkelBar height={420} /></Skeleton>;
  if (matches.isError || ranks.isError) {
    return <BlockError message="The career figure did not load" onRetry={() => { void matches.refetch(); void ranks.refetch(); }} />;
  }
  if (!list.length) return null;
  return (
    <figure aria-label={`Ranking and results by season, ${list[0].year} to ${list[list.length - 1].year}`}>
      <RankPlot history={ranks.data} list={list} subject={subject} />
      <SeasonBars list={list} />
      <p className="cv-note pl-under">
        {[ranks.data.length > 0 && 'Milestones are dated by the first event played at that rank.', title, tourTitle].filter(Boolean).join(' ')}
      </p>
      <SeasonTable list={list} history={ranks.data} />
    </figure>
  );
}

function Bar({ wins, total }: GridCell) {
  return <span aria-hidden="true" className="pl-thinbar"><i data-low={total < LOW_SAMPLE} style={{ width: `${(wins / total) * 100}%` }} /></span>;
}

function SurfaceLevelTable({ subject }: { subject: Subject }) {
  const q = useHeatmap(subject.params);
  if (q.isPending) return <Skeleton label="Loading the record by surface and level" style={{ marginTop: 36 }}><SkelBar height={300} /></Skeleton>;
  if (q.isError) return <div style={{ marginTop: 36 }}><BlockError message="The record by surface and level did not load" onRetry={() => q.refetch()} /></div>;
  const { surface, level } = subject.params;
  const cells = q.data.filter(c => (!level || level === 'All Tour' || c.level_name === level));
  const g = surfaceLevelGrid(cells, surface);
  if (!g.rows.length) return null;
  const cell = (c: GridCell | null, key: string) => (
    <td key={key}>{c ? <><Record wins={c.wins} losses={c.total - c.wins} /><Bar {...c} /></> : <span className="cv-visually-hidden">no matches</span>}</td>
  );
  return (
    <>
      <h3 className="pl-subhead">Record by surface and level</h3>
      <table className="pl-grid" aria-label="Record by surface and level">
        <thead>
          <tr><th scope="col">Level</th>{g.surfaces.map(s => <th scope="col" key={s}><SurfaceTag surface={s} /></th>)}</tr>
        </thead>
        <tbody>
          {g.rows.map(r => (
            <tr key={r.level}><th scope="row">{levelLabel(r.level, subject.who.tour)}</th>{r.cells.map((c, i) => cell(c, g.surfaces[i]))}</tr>
          ))}
          <tr className="pl-grid-total"><th scope="row">All levels</th>{g.totals.map((c, i) => cell(c, g.surfaces[i]))}</tr>
        </tbody>
      </table>
    </>
  );
}

function RecordList({ title, rows }: { title: string; rows: { key: string; label: ReactNode; wins: number; total: number }[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ol className="pl-reclist">
        {rows.map(r => <li key={r.key}><b>{r.label}</b><Bar wins={r.wins} total={r.total} /><Record wins={r.wins} losses={r.total - r.wins} /></li>)}
      </ol>
    </div>
  );
}

/** Older careers: many matches are on wood or canvas, or on a surface nobody wrote down. */
function RecordLists({ subject, surfaces, levels }: { subject: Subject; surfaces: WinPctRow[]; levels: WinPctRow[] }) {
  // Several raw codes can share one name.
  const named = new Map<string, { raw: string; wins: number; total: number }>();
  for (const l of levels) {
    const label = levelLabel(l.level_name, subject.who.tour) || 'Not recorded';
    const e = named.get(label);
    named.set(label, { raw: e?.raw ?? l.level_name ?? '', wins: (e?.wins ?? 0) + l.wins, total: (e?.total ?? 0) + l.total });
  }
  const rate = (r: { wins: number; total: number }) => r.wins / r.total;
  const known = surfaces.filter(s => s.surface).sort((a, b) => (asSurface(b.surface) ? 1 : 0) - (asSurface(a.surface) ? 1 : 0) || rate(b) - rate(a));
  return (
    <>
      <div className="pl-pair pl-subhead">
        <RecordList
          title="By surface"
          rows={[...known, ...surfaces.filter(s => !s.surface)].map(s => ({
            key: s.surface ?? '', wins: s.wins, total: s.total,
            label: asSurface(s.surface) ? <><Glyph surface={asSurface(s.surface)!} /> {asSurface(s.surface)}</> : s.surface || 'Not recorded',
          }))}
        />
        <RecordList
          title="By level"
          rows={[...named].sort((a, b) => byLevelOrder(a[1].raw, b[1].raw)).map(([label, r]) => ({ key: label, label, wins: r.wins, total: r.total }))}
        />
      </div>
      <p className="cv-note pl-under">Levels use today’s names for the events of the time.</p>
    </>
  );
}

export default function Career({ subject }: { subject: Subject }) {
  const { params, surname, finished, scope, who } = subject;
  const matches = useMatches(params);
  const ranks = useRankHistory(who);
  const best = Math.min(...(ranks.data ?? []).map(p => p.rank).filter(r => r > 0));
  const data = matches.data;
  const elsewhere = data ? data.by_surface.filter(s => !asSurface(s.surface)).reduce((a, s) => a + s.total, 0) / Math.max(1, data.total) : 0;
  const count = data ? seasons(data.by_year).filter(s => s.wins + s.losses > 0).length : 0;
  const question = finished && count
    ? `How did ${surname}’s ${count === 1 ? 'season' : `${count} seasons`} go?`
    : best === 1 && params.year_min == null ? `How did ${surname} get to No. 1?` : `How has ${surname}’s career unfolded?`;
  return (
    <Section id="career" title="Career" question={question} scope={scope} side>
      <CareerFigure subject={subject} />
      {data && elsewhere > 0.05
        ? <RecordLists subject={subject} surfaces={data.by_surface} levels={data.by_level} />
        : <SurfaceLevelTable subject={subject} />}
    </Section>
  );
}
