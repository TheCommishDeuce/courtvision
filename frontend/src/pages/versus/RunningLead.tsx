/**
 * The head-to-head over time: a line that goes up a step when player A won a
 * meeting and down when player B did. Each point is a link to that meeting in
 * the list below.
 */
import type { CSSProperties } from 'react';
import Section from '../../components/Section';
import { SurfaceGlyph, SurfaceTag } from '../../components/Tags';
import { PHONE_MAX, useViewportWidth } from '../../hooks/useViewport';
import { fmtDate } from '../../lib/format';
import { isSurface, SURFACES } from '../../lib/surface';
import { runningLead, spacedYears } from '../../lib/versus';
import type { H2HRow } from '../../types/tennis';

/** What a year needs on the axis, in px. */
const YEAR = 36;

export default function RunningLead({ meetings, a, sa, sb }: {
  /** Newest first, as listed below the chart. */
  meetings: H2HRow[];
  a: string;
  sa: string;
  sb: string;
}) {
  const width = useViewportWidth();
  const n = meetings.length;
  const old = [...meetings].reverse();
  const lead = runningLead(old, a);
  const hi = Math.max(0, ...lead) + 1;
  const lo = Math.min(0, ...lead) - 1;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const line = `M0 ${y(0)}${old.map((_, i) => `H${x(i)}V${y(lead[i])}`).join('')}H100`;
  const now = lead[n - 1];
  const state = now === 0 ? 'Level' : `${now > 0 ? sa : sb} +${Math.abs(now)}`;
  // The plot's width without measuring it: the window, less gutters and labels (versus.css).
  const plot = Math.min(width, 1200) - (width <= PHONE_MAX ? 118 : 188);
  // Closer together than this, the marks would only blur the line.
  const marks = plot / n >= 6;
  const other = marks && meetings.some(m => !isSurface(m.surface));

  return (
    <Section id="lead" title="Running lead" question="Who has been ahead, and since when?">
      <div className="vs-lead" style={{ '--n': n } as CSSProperties}>
        <span className="vs-lead-side">↑ {sa} ahead</span>
        <div className="vs-lead-plot" role="group" aria-label={`Running lead over ${n} ${n === 1 ? 'meeting' : 'meetings'}, now: ${state}`}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={`M0 ${y(0)}H100`} className="vs-lead-level" />
            <path d={line} className="vs-lead-line" />
          </svg>
          {old.map((m, i) => {
            const label = `${fmtDate(m.date)}, ${m.tournament} ${m.round}: ${m.winner_name === a ? sa : sb} won ${m.score}`;
            return (
              <a key={i} href={`#meeting-${n - 1 - i}`} style={{ left: `${x(i)}%`, top: `${y(lead[i])}%` }} aria-label={label} title={label}>
                {marks && (isSurface(m.surface) ? <SurfaceGlyph surface={m.surface} /> : <span className="cv-glyph">○</span>)}
              </a>
            );
          })}
        </div>
        <div className="vs-lead-now" aria-hidden="true">
          {Math.abs(y(now) - y(0)) > 9 && <span className="cv-muted" style={{ top: `${y(0)}%` }}>Level</span>}
          <span style={{ top: `${y(now)}%`, fontWeight: 700 }}>{state}</span>
        </div>
        <span className="vs-lead-side">↓ {sb} ahead</span>
        <div className="vs-lead-x" aria-hidden="true">
          {spacedYears(old, (YEAR / plot) * n).map(([year, i]) => <span key={year} style={{ left: `${(i / n) * 100}%` }}>{year}</span>)}
        </div>
      </div>
      <p className="vs-lead-note">
        <span>One step per meeting, oldest first: up when {sa} won, down when {sb} won. Select one to go to that match.</span>
        {marks && SURFACES.filter(s => meetings.some(m => m.surface === s)).map(s => <SurfaceTag key={s} surface={s} />)}
        {other && <span className="cv-surface"><span aria-hidden="true" className="cv-glyph">○</span>Other surface or unknown</span>}
      </p>
    </Section>
  );
}
