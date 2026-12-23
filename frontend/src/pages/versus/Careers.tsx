/** The two careers, mirrored around their labels. Whole careers, never filtered. */
import { useQuery } from '@tanstack/react-query';
import { fetchPlayerReturnStats, fetchPlayerServeStats, fetchPlayerSummary, fetchTopNRecords } from '../../api/client';
import type { DirectoryPlayer } from '../../api/directory';
import Section from '../../components/Section';
import { BlockError, SkeletonRows } from '../../components/States';
import { useIsPhone } from '../../hooks/useViewport';
import { fmtInt, fmtPct, fmtRank, record } from '../../lib/format';
import { careerLine, shortNames, type CareerFigure, type CareerLine } from '../../lib/versus';

function useCareer(p: DirectoryPlayer) {
  const who = { player: p.name, tour: p.tour };
  const summary = useQuery({ queryKey: ['pl-summary', who], queryFn: () => fetchPlayerSummary(who) });
  const topn = useQuery({ queryKey: ['pl-topn', who], queryFn: () => fetchTopNRecords(who) });
  const serve = useQuery({ queryKey: ['pl-serve', who], queryFn: () => fetchPlayerServeStats(who) });
  const ret = useQuery({ queryKey: ['pl-return', who], queryFn: () => fetchPlayerReturnStats(who) });
  const all = [summary, topn, serve, ret];
  return {
    summary: summary.data, topn: topn.data, serve: serve.data, ret: ret.data,
    pending: all.some(q => q.isPending), failed: all.some(q => q.isError),
    retry: () => all.filter(q => q.isError).forEach(q => void q.refetch()),
  };
}
type Career = ReturnType<typeof useCareer>;

const fromRecord = (wins: number, losses: number): CareerFigure =>
  Number.isFinite(wins + losses) && wins + losses > 0
    ? { value: (wins / (wins + losses)) * 100, record: record(wins, losses).wl }
    : { value: null };
const topTen = (c: Career) => {
  const [w, l] = (c.topn?.top10?.['W-L'] ?? '').split('-').map(Number);
  return fromRecord(w, l);
};

function careerLines(A: Career, B: Career): CareerLine[] {
  const pct = (label: string, of: (c: Career) => number | null | undefined) => careerLine(label, 'pct', { value: of(A) }, { value: of(B) });
  const count = (label: string, of: (c: Career) => number | undefined) => careerLine(label, 'count', { value: of(A) }, { value: of(B) });
  const total = (c: Career) => (c.summary ? fromRecord(c.summary.wins, c.summary.losses) : { value: null });
  return [
    careerLine('Career record', 'pct', total(A), total(B)),
    careerLine('Against the top 10', 'pct', topTen(A), topTen(B)),
    count('Grand Slams', c => c.summary?.gs_titles),
    count('Tour titles', c => c.summary?.tour_titles),
    careerLine('Career high', 'rank', { value: A.summary?.career_high_rank }, { value: B.summary?.career_high_rank }),
    pct('Ace %', c => c.serve?.['ace%']),
    pct('1st serve won', c => c.serve?.['1st_win%']),
    pct('2nd serve won', c => c.serve?.['2nd_win%']),
    pct('Break points saved', c => c.serve?.['bp_saved%']),
    pct('1st-serve return won', c => c.ret?.['1st_return_win%']),
    pct('2nd-serve return won', c => c.ret?.['2nd_return_win%']),
    pct('Break points converted', c => c.ret?.['bp_converted%']),
  ];
}

const shown = (kind: CareerLine['kind'], v: number | null | undefined) =>
  kind === 'pct' ? fmtPct(v) : kind === 'rank' ? fmtRank(v) : fmtInt(v);

export default function Careers({ a, b }: { a: DirectoryPlayer; b: DirectoryPlayer }) {
  const phone = useIsPhone();
  const A = useCareer(a);
  const B = useCareer(b);
  const [sa, sb] = shortNames(a.name, b.name);
  const failed = A.failed || B.failed;
  const pending = !failed && (A.pending || B.pending);
  const lines = pending || failed ? [] : careerLines(A, B);
  // A point is as wide as the widest gap allows.
  const widest = Math.max(1, ...lines.map(l => l.gap ?? 0));
  const point = Math.min(phone ? 9 : 22, (phone ? 76 : 160) / widest);

  const cell = (l: CareerLine, side: 'a' | 'b') => {
    const f = l[side];
    const ahead = l.ahead === side;
    return (
      <td>
        <span className="vs-career" data-side={side}>
          <span className="cv-d" data-ahead={ahead}>{shown(l.kind, f.value)}</span>
          {f.record && <span className="cv-num cv-quiet">{f.record}</span>}
          {ahead && l.gap != null && (
            <span className="vs-gap"><i data-tone={side} aria-hidden="true" style={{ width: l.gap * point }} /><span className="cv-num">+{l.gap.toFixed(1)}</span></span>
          )}
          {ahead && l.gap == null && <span className="cv-visually-hidden">better</span>}
        </span>
      </td>
    );
  };
  const covered = (s: string, c: Career) => c.serve && c.summary && `${fmtInt(c.serve.matches_with_stats)} of ${s}’s ${fmtInt(c.summary.total)} matches`;

  return (
    <Section id="careers" title="The two careers" question="How do they compare against everyone else?" scope={`${sa} and ${sb} · whole careers`}>
      {pending && <SkeletonRows rows={8} height={54} label="Loading both careers" />}
      {failed && <BlockError message="The career comparison did not load" onRetry={() => { A.retry(); B.retry(); }} />}
      {lines.length > 0 && (
        <>
          <table className="vs-careers" aria-label="Career comparison">
            <thead><tr><th scope="col" className="cv-d">{sa}</th><th scope="col">Whole career</th><th scope="col" className="cv-d">{sb}</th></tr></thead>
            <tbody>
              {lines.map(l => <tr key={l.label}>{cell(l, 'a')}<th scope="row">{l.label}</th>{cell(l, 'b')}</tr>)}
            </tbody>
          </table>
          <p className="cv-note vs-note" style={{ maxWidth: '56em' }}>
            Bars show the gap in percentage points, on the leader’s side. Gaps under 1.0 point are left unmarked.
            {' '}Point statistics cover {covered(sa, A)} and {covered(sb, B)}.
          </p>
        </>
      )}
    </Section>
  );
}
