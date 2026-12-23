/** The Matchup page's sections about the meetings: tallies, the running lead, and every match. */
import { useState, type ReactNode } from 'react';
import { Chevron, Glyph } from '../../components/Icons';
import { StatsPanel } from '../../components/MatchRow';
import Section from '../../components/Section';
import SetBlock from '../../components/SetCells';
import { EventLink, SurfaceTag } from '../../components/Tags';
import { CARD_ROWS_MAX, useIsPhone, useViewportWidth } from '../../hooks/useViewport';
import { began, fmtDate, fmtDuration, levelLabel, roundName } from '../../lib/format';
import { fromWinnerLoser, hasPointStats } from '../../lib/matches';
import { asSurface, SURFACES } from '../../lib/surface';
import { pivotWins, runningLead, type SplitLine } from '../../lib/versus';
import type { H2HResponse, H2HRow } from '../../types/tennis';

export interface Pair {
  a: string;
  b: string;
  /** Surnames, for everything after the heading. */
  sa: string;
  sb: string;
}

const LEVEL_ORDER = ['Grand Slam', 'Tour Finals', 'Olympics', 'Masters 1000', 'ATP 250/500', 'WTA 500', 'WTA 250', 'WTA', 'Davis Cup', 'BJK Cup', 'Challenger', 'ITF'];

/** More meetings than this and the lead gets the full width, or on a phone its own side. */
export const MANY = 24;

// ── Tallies ──────────────────────────────────────────────────────────────────

/** One block per match, in rows short enough to count. */
function Blocks({ n, per, tone }: { n: number; per: number; tone: 'a' | 'b' }) {
  const rows = Array.from({ length: Math.ceil(n / per) }, (_, r) => Math.min(per, n - r * per));
  return (
    <span data-tone={tone}>
      {rows.map((k, r) => <span key={r}>{Array.from({ length: k }, (_, i) => <i key={i} />)}</span>)}
    </span>
  );
}

function Tally({ title, lines, pair, per, label }: { title: string; lines: SplitLine[]; pair: Pair; per: number; label: (l: string) => ReactNode }) {
  return (
    <div className="vs-tallies">
      <h3><span>{title}</span><span>{pair.sa}–{pair.sb}</span></h3>
      <ol aria-label={`Meetings by ${title.toLowerCase()}`}>
        {lines.map(l => (
          <li key={l.label}>
            <span>{label(l.label)}</span>
            <span className="vs-blocks" aria-hidden="true"><Blocks n={l.a} per={per} tone="a" /><Blocks n={l.b} per={per} tone="b" /></span>
            <b className="cv-num">{l.a}–{l.b}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── Running lead ─────────────────────────────────────────────────────────────

const said = (m: H2HRow, winner: string) => `${m.date.slice(0, 4)} ${m.tournament} ${m.round}: ${winner} won ${m.score}`;

function Glyphs({ meetings }: { meetings: H2HRow[] }) {
  const met = SURFACES.filter(s => meetings.some(m => asSurface(m.surface) === s));
  return <>{met.map(s => <span key={s}> <SurfaceTag surface={s} /></span>)}</>;
}

/** `reveal` puts a meeting's row on the page before the browser follows the link to it. */
type Reveal = (index: number) => void;

function LeadChart({ pair, meetings, reveal }: { pair: Pair; meetings: H2HRow[]; reveal: Reveal }) {
  const phone = useIsPhone();
  const viewport = useViewportWidth();
  const n = meetings.length;
  const lead = runningLead(meetings, pair.a);
  const hi = Math.max(0, ...lead) + 1;
  const lo = Math.min(0, ...lead) - 1;
  const now = lead[n - 1];
  const leader = (v: number) => (v > 0 ? `${pair.sa} +${v}` : v < 0 ? `${pair.sb} +${-v}` : 'Level');
  // The largest lead the side now behind (or level) ever had, if it is worth a label.
  const peak = now > 0 ? Math.min(...lead) : Math.max(...lead);
  const other = Math.abs(peak) > 2 && Math.sign(peak) !== Math.sign(now) ? { at: lead.indexOf(peak), v: peak } : null;
  const at = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const lying = phone && n > MANY;
  const label = `Running lead over ${n} meetings, ending at ${leader(now)}.${other ? ` ${leader(other.v)} at most.` : ''}`;
  const winner = (m: H2HRow) => (m.winner_name === pair.a ? pair.sa : pair.sb);
  const years = meetings.map((m, i) => ({ year: m.date.slice(0, 4), i })).filter((y, k, all) => !k || all[k - 1].year !== y.year);
  const key = (tone: 'a' | 'b') => <span className="vs-key"><i data-tone={tone} />{tone === 'a' ? pair.sa : pair.sb} ahead</span>;
  const line = (d: string) => (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
  const mark = (m: H2HRow, i: number, style: { left?: string; top?: string }) => {
    const surface = asSurface(m.surface);
    return (
      <a key={i} href={`#meeting-${n - 1 - i}`} title={said(m, winner(m))} aria-label={said(m, winner(m))} onClick={() => reveal(n - 1 - i)}>
        <span style={style}>{surface ? <Glyph surface={surface} size={n > MANY ? 9 : phone ? 11 : 15} /> : <i className="vs-dot" />}</span>
      </a>
    );
  };

  if (lying) {
    // The chart on its side: one row per meeting, A to the left.
    const row = 14;
    return (
      <>
        <p className="vs-lying-keys">{key('a')}{key('b')}</p>
        <div className="vs-lying" role="group" aria-label={label} style={{ height: row * n }}>
          {years.map((y, k) => (
            <span key={y.year} className="vs-lying-year" style={{ top: y.i * row }}>
              {((years[k + 1]?.i ?? n) - y.i > 1 || k === years.length - 1) && <span>{y.year}</span>}
            </span>
          ))}
          <div className="vs-lying-plot">
            <span className="vs-level" style={{ left: `${at(0)}%` }} />
            {line(`M${at(0).toFixed(2)} 0${lead.map((v, i) => `H${at(v).toFixed(2)}V${(((i + 1) / n) * 100).toFixed(3)}`).join('')}`)}
            <div className="vs-marks" style={{ gridTemplateRows: `repeat(${n}, 1fr)` }}>{meetings.map((m, i) => mark(m, i, { left: `${at(lead[i])}%` }))}</div>
            {other && <b className="cv-d" style={{ top: (other.at + 0.5) * row, [other.v > 0 ? 'left' : 'right']: `${(other.v > 0 ? at(other.v) : 100 - at(other.v)) + 7}%` }}>{leader(other.v)}</b>}
          </div>
        </div>
        <p className="cv-d vs-lying-end">{leader(now)}</p>
        <p className="cv-note vs-note">
          One row per meeting, oldest first: a step left when {pair.sa} won, right when {pair.sb} won. The thick line is level.<Glyphs meetings={meetings} />
        </p>
      </>
    );
  }

  const height = Math.round(Math.min(phone ? 250 : 400, Math.max(phone ? 120 : 160, (hi - lo) * (phone ? 28 : 44))));
  // About as wide as the plot is: the page less its margins, the label gutter and the side column.
  const plot = phone ? viewport - 32 : Math.min(1248, viewport * 0.875) * (n > MANY || viewport <= CARD_ROWS_MAX ? 1 : 0.79) - 132;
  const column = plot / n;
  // On a phone the final lead is written over the plot, clear of the steps it spans.
  const spanned = lead.slice(-Math.ceil(110 / column));
  const nowAt = phone ? (now < 0 ? Math.min(...spanned) : Math.max(...spanned)) : now;
  return (
    <>
      <div className="vs-lead">
        {key('a')}
        <div className="vs-plot" role="group" aria-label={label} style={{ height }}>
          <span className="vs-level" style={{ top: `${at(0)}%` }} />
          {now !== 0 && <span className="vs-level-name" style={{ top: `${at(0)}%` }}>Level</span>}
          {line(`M0 ${at(0).toFixed(2)}${lead.map((v, i) => `V${at(v).toFixed(2)}H${(((i + 1) / n) * 100).toFixed(3)}`).join('')}`)}
          <div className="vs-marks" data-many={n > MANY} style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{meetings.map((m, i) => mark(m, i, { top: `${at(lead[i])}%` }))}</div>
          <b className="cv-d vs-now" data-below={phone && now < 0} style={{ top: `${at(nowAt)}%` }}>{leader(now)}</b>
          {other && !phone && <b className="cv-d" style={{ top: `${at(other.v)}%`, left: `${((other.at + 1.4) / n) * 100}%` }}>{leader(other.v)}</b>}
        </div>
        {key('b')}
        <p className="vs-years" aria-hidden="true">
          {years.map((y, k) => {
            const room = ((years[k + 1]?.i ?? n) - y.i) * column;
            // The last year reads leftwards when nothing fits to its right.
            const end = phone && k > 0 && k === years.length - 1 && room < 40;
            return (
              <span key={y.year} data-end={end} style={end ? { right: 0 } : { left: `${(y.i / n) * 100}%` }}>
                {end || room >= 40 ? y.year : room >= 24 ? `’${y.year.slice(2)}` : ''}
              </span>
            );
          })}
        </p>
      </div>
      <p className="cv-note vs-note">
        One step per meeting, oldest first: up when {pair.sa} won, down when {pair.sb} won.<Glyphs meetings={meetings} />
      </p>
    </>
  );
}

// ── First and last ───────────────────────────────────────────────────────────

function Edge({ title, m, pair }: { title: string; m: H2HRow; pair: Pair }) {
  return (
    <div>
      <p>
        <b>{title}</b> · {m.winner_name === pair.a ? pair.sa : pair.sb} won<br />
        <span className="cv-quiet"><SurfaceTag surface={m.surface} /> · {m.tournament}, {roundName(m.round)} · {began(m.date)}</span>
      </p>
      <SetBlock winner={m.winner_name} loser={m.loser_name} winnerRank={m.winner_rank} loserRank={m.loser_rank} ranks score={m.score} columns={3} second={pair.b} />
    </div>
  );
}

const LEAD_QUESTION = 'Who has been ahead, and since when?';

export function WhereTheyMet({ pair, data, meetings, scope, reveal }: {
  pair: Pair; data: H2HResponse; meetings: H2HRow[]; scope: string; reveal: Reveal;
}) {
  const many = meetings.length > MANY;
  const tour = meetings[0].tour;
  const known = (l: SplitLine) => l.label !== '';
  const tallies = (
    <div className={many ? 'vs-where vs-where--many' : 'vs-where'}>
      <Tally
        title="Surface" pair={pair} per={many ? 10 : 8} label={l => <SurfaceTag surface={l} />}
        lines={pivotWins(data.by_surface, r => r.surface, pair.a, pair.b, [...SURFACES]).filter(known)}
      />
      <Tally
        title="Level" pair={pair} per={many ? 10 : 8} label={l => levelLabel(l, tour)}
        lines={pivotWins(data.by_level, r => r.level_name, pair.a, pair.b, LEVEL_ORDER).filter(known)}
      />
    </div>
  );
  const edges = (
    <div className="vs-edges">
      {meetings.length > 1 && <Edge title="First meeting" m={meetings[0]} pair={pair} />}
      <Edge title={meetings.length > 1 ? 'Last meeting' : 'Only meeting'} m={meetings[meetings.length - 1]} pair={pair} />
    </div>
  );
  if (many) {
    return (
      <Section id="met" title="Where they’ve met" question="Who wins on each surface and at each level? One block per match, in rows of ten." scope={scope}>
        {tallies}{edges}
      </Section>
    );
  }
  return (
    <Section id="met" title="Where they’ve met" question="Who wins on each surface and at each level? One block per match." scope={scope} side extra={tallies}>
      {meetings.length > 1 && (
        <div id="lead" className="vs-inner">
          <h2>Running lead</h2>
          <p className="cv-quiet">{LEAD_QUESTION}</p>
          <LeadChart pair={pair} meetings={meetings} reveal={reveal} />
        </div>
      )}
      {edges}
    </Section>
  );
}

export function RunningLead({ pair, meetings, scope, reveal }: { pair: Pair; meetings: H2HRow[]; scope: string; reveal: Reveal }) {
  return (
    <Section id="lead" title="Running lead" question={LEAD_QUESTION} scope={scope}>
      <LeadChart pair={pair} meetings={meetings} reveal={reveal} />
    </Section>
  );
}

// ── Every meeting ────────────────────────────────────────────────────────────

function Meeting({ m, index, pair, card }: { m: H2HRow; index: number; pair: Pair; card: boolean }) {
  const [open, setOpen] = useState(false);
  const row = fromWinnerLoser(m);
  const side = m.winner_name === pair.a ? 'a' : 'b';
  const event = <EventLink name={m.tournament} year={m.year} tour={m.tour} className={card ? 'cv-tall' : ''} />;
  const time = m.time ? ` · ${fmtDuration(m.time)}` : '';
  const toggle = hasPointStats(row) && (
    <button type="button" className="cv-icon-btn" aria-expanded={open} aria-label={`Match statistics: ${m.tournament} ${m.date.slice(0, 4)}, ${roundName(m.round).toLowerCase()}`} onClick={() => setOpen(o => !o)}>
      <span className="cv-chev"><Chevron /></span>
    </button>
  );
  const sets = (
    <SetBlock winner={m.winner_name} loser={m.loser_name} winnerRank={m.winner_rank} loserRank={m.loser_rank} ranks score={m.score} columns={5} second={pair.b} />
  );
  const stats = open && <div className="vs-stats"><StatsPanel m={row} /></div>;
  if (card) {
    return (
      <li id={`meeting-${index}`} className="vs-meeting--card" data-side={side}>
        <div>
          <div className="cv-match-meta">
            <p><b>{event}</b> {roundName(m.round)} · <SurfaceTag surface={m.surface} /> · {fmtDate(m.date)}{time}</p>
            {toggle}
          </div>
          {sets}
          {stats}
        </div>
      </li>
    );
  }
  return (
    <li id={`meeting-${index}`} className="vs-meeting" data-side={side}>
      <div className="vs-meeting-sets">{sets}</div>
      <div className="vs-meeting-event">
        <p><b>{event}</b> {roundName(m.round)}</p>
        <p className="cv-note"><SurfaceTag surface={m.surface} /> · {began(m.date)}{time}</p>
      </div>
      <div className="vs-meeting-more">{toggle}</div>
      {stats}
    </li>
  );
}

/** Rows before "Show all". */
export const SHOWN = 8;

export function Meetings({ pair, meetings, scope, all, setAll, question = 'Each match sits on the winner’s side.' }: {
  pair: Pair; meetings: H2HRow[]; scope: string; all: boolean; setAll: (all: boolean) => void; question?: string;
}) {
  const card = useViewportWidth() <= CARD_ROWS_MAX;
  const n = meetings.length;
  const newest = [...meetings].reverse();
  // Not worth a button for one or two more.
  const whole = all || n <= SHOWN + 2;
  const key = (
    <p className="cv-note vs-setkeys">
      <span><span className="cv-c cv-c--won">6</span>set to {pair.sa}</span>
      <span><span className="cv-c cv-c--won cv-c--b">6</span>set to {pair.sb}</span>
    </p>
  );
  return (
    <Section id="meetings" title={n === 1 ? 'The meeting' : 'Every meeting'} question={card ? `${question} Dates are the day the event began.` : question} scope={scope} extra={key}>
      {!card && <div className="vs-meeting-heads cv-d" aria-hidden="true"><span>{pair.sa} won</span><span /><span>{pair.sb} won</span></div>}
      <ol>
        {newest.slice(0, whole ? n : SHOWN).map((m, i) => <Meeting key={`${m.date}${m.round}${i}`} m={m} index={i} pair={pair} card={card} />)}
      </ol>
      {n > SHOWN + 2 && (
        <p className="vs-all"><button type="button" className="cv-btn" onClick={() => setAll(!all)}>{all ? `Show the last ${SHOWN}` : `Show all ${n} meetings`}</button></p>
      )}
    </Section>
  );
}
