/** Form: the three windows, the season ladder, and the wins and losses that stand out. */
import type { ReactNode } from 'react';
import { Cup, Glyph } from '../../components/Icons';
import Section from '../../components/Section';
import { BlockError, SkelBar, Skeleton } from '../../components/States';
import { PlayerLink, SurfaceTag } from '../../components/Tags';
import { CARD_ROWS_MAX, useIsPhone, useViewportWidth } from '../../hooks/useViewport';
import { fmtDate, fmtDayMonth, record } from '../../lib/format';
import { seasonLadder, type LadderEvent } from '../../lib/playerCharts';
import { asSurface, SURFACES } from '../../lib/surface';
import type { PlayerFormMatchRow, PlayerFormWindow } from '../../types/tennis';
import { useForm, useLatestMatches, type Subject } from './data';

const shortEvent = (name: string) => name.replace(/ Masters$/, '');

function Block({ e }: { e: LadderEvent }) {
  return e.matches.map((m, i) => <i key={i} data-won={m.won} />);
}

function LadderSaid({ e }: { e: LadderEvent }) {
  const wins = e.matches.filter(m => m.won).length;
  const losses = e.matches.length - wins;
  return (
    <span className="cv-visually-hidden">
      {' '}{wins} {wins === 1 ? 'win' : 'wins'}, {losses} {losses === 1 ? 'loss' : 'losses'} on {e.surface?.toLowerCase() || 'an unknown surface'}, {e.year}
    </span>
  );
}

/** Columns that still fit an event's name; more events than this wrap onto further lines. */
const LADDER_COLUMNS = 18;

function Ladder({ events }: { events: LadderEvent[] }) {
  const lying = useViewportWidth() <= CARD_ROWS_MAX;
  const deepest = Math.max(7, ...events.map(e => e.matches.length));
  const lines = Math.ceil(events.length / LADDER_COLUMNS);
  const columns = Math.ceil(events.length / lines);
  const surfaces = SURFACES.filter(s => events.some(e => asSurface(e.surface) === s));
  const tone = (e: LadderEvent) => asSurface(e.surface)?.toLowerCase() ?? 'none';
  const mark = (e: LadderEvent) => {
    const s = asSurface(e.surface);
    return s ? <Glyph surface={s} /> : <span className="pl-noglyph" />;
  };
  return (
    <>
      {lying ? (
        <ol className="pl-ladder-rows">
          {events.map(e => (
            <li key={e.key} data-surface={tone(e)}>
              <span className="pl-ladder-event">{mark(e)}<span>{shortEvent(e.tournament)}</span></span>
              <span className="pl-ladder-blocks" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${deepest}, minmax(0, 1fr))` }}><Block e={e} /></span>
              <span>{e.title && <Cup />}</span>
              <b>{e.result}<LadderSaid e={e} /></b>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="pl-ladder" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 64px))` }}>
          {events.map((e, i) => (
            <li key={e.key} data-surface={tone(e)}>
              <span className="pl-ladder-blocks" aria-hidden="true" style={{ height: deepest * 16 + 26 }}>
                <Block e={e} />
                {e.title && <Cup />}
              </span>
              <span className="pl-ladder-event">{mark(e)}<span>{shortEvent(e.tournament)}</span></span>
              <b>{e.result}<LadderSaid e={e} /></b>
              <span className="pl-ladder-year">{i % columns === 0 || events[i - 1].year !== e.year ? e.year : ''}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="cv-note pl-under">
        {lying
          ? 'One row per event, oldest first; one block per match, first round on the left.'
          : 'One column per event, oldest first; one block per match, first round at the bottom.'}
        {' '}Solid = won, outline = lost, <Cup /> = title.{' '}
        {surfaces.map(s => <span key={s}><SurfaceTag surface={s} /> </span>)}
      </p>
    </>
  );
}

function Window({ label, w }: { label: ReactNode; w: PlayerFormWindow }) {
  const r = record(w.wins, w.losses);
  return <div><dt>{label}</dt><dd><b className="cv-d">{r.wl}</b> {r.total ? r.pct : 'no matches'}</dd></div>;
}

function Notable({ title, rows }: { title: string; rows: PlayerFormMatchRow[] }) {
  return (
    <div>
      <h3>{title}</h3>
      {!rows.length && <p className="cv-quiet">None in the 26 weeks before their latest match.</p>}
      <ol className="pl-notable">
        {rows.map(r => (
          <li key={`${r.date}${r.opponent_name}${r.round}`}>
            <b className="cv-d">{r.opponent_rank ? Math.round(r.opponent_rank) : '—'}</b>
            <PlayerLink name={r.opponent_name} className="cv-tall" />
            <span className="cv-note">{shortEvent(r.tournament)} {r.round}<br />{fmtDate(r.date)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function Form({ subject }: { subject: Subject }) {
  const { params, surname, who } = subject;
  const phone = useIsPhone();
  const form = useForm(params);
  const matches = useLatestMatches(params);
  const rows = matches.data?.recent52w ?? [];
  const latest = rows[0]?.date;
  const narrowed = [params.surface, params.level].filter(Boolean).join(' · ');
  const windows = form.data && (
    <dl className="pl-windows">
      <Window label="Last 10" w={form.data.last10} />
      <Window label="Last 20" w={form.data.last20} />
      <Window label={latest ? `52 weeks to ${phone ? fmtDayMonth(latest) : fmtDate(latest)}` : 'Last 52 weeks'} w={form.data.last52w} />
    </dl>
  );

  return (
    <Section
      id="form"
      title="Form"
      question={`How has ${surname} played lately?`}
      scope={[who.player, narrowed, latest && `52 weeks to ${fmtDate(latest)}`].filter(Boolean).join(' · ')}
      side
      extra={windows}
    >
      {matches.isPending && (
        <Skeleton label="Loading form">
          <div className="pl-ladder" style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', alignItems: 'end' }}>
            {[96, 112, 80, 48, 96, 80, 112, 64, 96, 48, 96, 112].map((h, i) => <SkelBar key={i} height={h} />)}
          </div>
        </Skeleton>
      )}
      {matches.isError && <BlockError message="The season ladder did not load" onRetry={() => matches.refetch()} />}
      {rows.length > 0 && <Ladder events={seasonLadder(rows)} />}
      {form.isPending && <Skeleton style={{ marginTop: 30 }}><SkelBar height={180} /></Skeleton>}
      {form.isError && <div style={{ marginTop: 30 }}><BlockError message="Form did not load" onRetry={() => form.refetch()} /></div>}
      {form.data && (
        <div className="pl-pair pl-notables">
          <Notable title="Recent wins over top-50 players" rows={form.data.top_wins_recent} />
          <Notable title="Recent losses to lower-ranked players" rows={form.data.upset_losses_recent} />
        </div>
      )}
    </Section>
  );
}
