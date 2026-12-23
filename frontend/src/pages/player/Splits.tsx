/**
 * Splits: the record against kinds of opponent, in situations and at stages.
 * Each row sets three windows against the overall rate on one scale, and
 * opens the matches behind it.
 */
import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SplitGroup, SplitRow, SplitSummary } from '../../api/player';
import { Chevron } from '../../components/Icons';
import MatchList from '../../components/MatchRow';
import Record from '../../components/Record';
import Section from '../../components/Section';
import { BlockError, SkeletonRows } from '../../components/States';
import { CARD_ROWS_MAX, useIsPhone, useViewportWidth } from '../../hooks/useViewport';
import { fmtDate, fmtInt, fmtPct, LOW_SAMPLE } from '../../lib/format';
import { labHref } from '../../lib/labSql';
import { fromRelationalRow } from '../../lib/matches';
import { useFilteredSummary, useMatches, useSplitMatches, useSplits, type Subject } from './data';

type Span = 'career' | 'y5' | 'w52';

function figures(s: SplitSummary, span: Span): { wins: number; losses: number; total: number } {
  if (span === 'career') return { wins: s.wins, losses: s.losses, total: s.total };
  return span === 'y5'
    ? { wins: s.y5_wins, losses: s.y5_losses, total: s.y5_total }
    : { wins: s.w52_wins, losses: s.w52_losses, total: s.w52_total };
}

function Marks({ s, spans, overall }: { s: SplitSummary; spans: Span[]; overall: number | null }) {
  return (
    <span aria-hidden="true" className="pl-marks">
      {overall != null && <i className="pl-mark-overall" style={{ left: `${overall}%` }} />}
      {spans.map(span => {
        const { wins, total } = figures(s, span);
        if (!total) return null;
        // With one window left, it takes the strong mark.
        return <i key={span} data-span={spans.length === 1 ? 'w52' : span} data-low={total < LOW_SAMPLE} style={{ left: `${(wins / total) * 100}%` }} />;
      })}
    </span>
  );
}

function SplitMatches({ subject, row }: { subject: Subject; row: SplitRow }) {
  const q = useSplitMatches(subject.params, row.params);
  const n = q.data?.matches.length ?? 0;
  return (
    <div className="pl-split-open">
      {q.isPending && <SkeletonRows rows={3} />}
      {q.isError && <BlockError message="These matches did not load" onRetry={() => q.refetch()} />}
      {n > 0 && <MatchList matches={q.data!.matches.map(fromRelationalRow)} />}
      <p className="pl-split-foot">
        <span className="cv-quiet">{n ? `Latest ${n} of ${fmtInt(row.summary.total)} matches in this split` : q.data && 'No matches in this split.'}</span>
        <Link to={labHref(row.lab_sql)} className="cv-a">Open in the Lab</Link>
      </p>
    </div>
  );
}

interface GroupProps {
  g: SplitGroup;
  spans: Span[];
  overall: number | null;
  subject: Subject;
  open: string | null;
  setOpen: (id: string | null) => void;
}

function SplitTable({ g, spans, overall, subject, open, setOpen }: GroupProps) {
  const head: Record<Span, React.ReactNode> = {
    career: 'Career', y5: 'Last 5 years', w52: <>52 weeks to<br />{fmtDate(today())}</>,
  };
  return (
    <table className="pl-splits" aria-label={`Splits: ${g.title}`} data-spans={spans.length}>
      <thead>
        <tr>
          <th scope="col"><b>{g.title}</b></th>
          <th scope="col"><span aria-hidden="true" className="pl-scale"><span>0</span><span>50</span><span>100%</span></span><span className="cv-visually-hidden">Chart</span></th>
          {spans.map(s => <th scope="col" key={s}>{head[s]}</th>)}
          <th scope="col"><span className="cv-visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {g.rows.map(row => {
          const isOpen = open === row.id;
          return (
            <Fragment key={row.id}>
              <tr>
                <th scope="row">{row.label}</th>
                <td><Marks s={row.summary} spans={spans} overall={overall} /></td>
                {spans.map(s => <td key={s}><Record {...figures(row.summary, s)} /></td>)}
                <td>
                  <button type="button" className="cv-a" aria-expanded={isOpen} aria-label={`Show matches: ${row.label}`} onClick={() => setOpen(isOpen ? null : row.id)}>Matches</button>
                  <Link to={labHref(row.lab_sql)} className="cv-a" aria-label={`Open in the Lab: ${row.label}`}>Lab</Link>
                </td>
              </tr>
              {isOpen && <tr><td colSpan={spans.length + 3}><SplitMatches subject={subject} row={row} /></td></tr>}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function SplitCards({ g, spans, overall, subject, open, setOpen, collapsed }: GroupProps & { collapsed: boolean }) {
  const [shown, setShown] = useState(!collapsed);
  const rows = (
    <ol className="pl-splitcards">
      {g.rows.map(row => {
        const isOpen = open === row.id;
        return (
          <li key={row.id}>
            <div>
              <b>{row.label}</b>
              <Record {...figures(row.summary, 'career')} />
              <button type="button" className="cv-icon-btn" aria-expanded={isOpen} aria-label={`Show matches: ${row.label}`} onClick={() => setOpen(isOpen ? null : row.id)}>
                <span className="cv-chev"><Chevron /></span>
              </button>
            </div>
            <Marks s={row.summary} spans={spans} overall={overall} />
            {spans.length > 1 && (
              <p className="cv-note">
                <span>5 years <Record {...figures(row.summary, 'y5')} /></span>
                <span>52 weeks <Record {...figures(row.summary, 'w52')} /></span>
              </p>
            )}
            {isOpen && <SplitMatches subject={subject} row={row} />}
          </li>
        );
      })}
    </ol>
  );
  if (!collapsed) return <div role="group" aria-label={g.title}><h3>{g.title}</h3>{rows}</div>;
  return (
    <div role="group" aria-label={g.title}>
      <button type="button" className="pl-splitgroup" aria-expanded={shown} onClick={() => setShown(s => !s)}>
        <span><b>{g.title}</b> <span className="cv-quiet">· {g.rows.length} splits</span></span>
        <span className="cv-chev"><Chevron /></span>
      </button>
      {shown && rows}
    </div>
  );
}

/** The five-year and 52-week windows count back from today, unlike Form's. */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Leading or trailing 2–0 in sets needs best of five, so on the WTA those rows would only ever read 0–0. */
const possible = (row: SplitRow) => row.summary.total > 0 || !/2_0|0_2/.test(String(row.params.situation ?? ''));

export default function Splits({ subject }: { subject: Subject }) {
  const { params, scope, finished, surname } = subject;
  const q = useSplits(params);
  const summary = useFilteredSummary(params);
  const matches = useMatches(params);
  const cards = useViewportWidth() <= CARD_ROWS_MAX;
  const phone = useIsPhone();
  const [open, setOpen] = useState<string | null>(null);

  const groups = q.data?.groups.map(g => ({ ...g, rows: g.rows.filter(possible) })) ?? [];
  const all = groups.flatMap(g => g.rows);
  const recent = all.some(r => r.summary.y5_total > 0);
  const spans: Span[] = recent ? ['career', 'y5', 'w52'] : ['career'];
  const s = summary.data;
  const overall = s?.total ? (s.wins / s.total) * 100 : null;
  const last = matches.data?.last20[0]?.date;
  const key = (
    <p className="cv-note pl-key">
      {recent && (
        <>
          <span><i data-span="career" />Career</span>
          <span><i data-span="y5" />5 years</span>
          <span><i data-span="w52" />52 weeks to {fmtDate(today())}</span>
          <span><i data-span="w52" data-low="true" />under {LOW_SAMPLE} matches</span>
        </>
      )}
      {overall != null && <span><i className="pl-mark-overall" />overall {fmtPct(overall)}</span>}
    </p>
  );

  return (
    <Section id="splits" title="Splits" question={`Where ${finished ? 'did' : 'does'} the record change?`} scope={scope} extra={key}>
      {q.isPending && <SkeletonRows rows={8} height={48} label="Loading splits" />}
      {q.isError && <BlockError message="Splits did not load" onRetry={() => q.refetch()} />}
      {groups.map((g, i) => {
        const props = { g, spans, overall, subject, open, setOpen };
        return cards ? <SplitCards key={g.id} {...props} collapsed={phone && i > 0} /> : <SplitTable key={g.id} {...props} />;
      })}
      {q.data && !recent && last && (
        <p className="cv-note pl-under">Career only. The five-year and 52-week columns are left out: {surname}’s last match here {`began on ${fmtDate(last)}`}.</p>
      )}
    </Section>
  );
}
