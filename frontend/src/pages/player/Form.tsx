/** Form: the three windows, the year's tournaments, recent notable wins and losses. */
import { Link } from 'react-router-dom';
import type { PlayerFormMatchRow } from '../../types/tennis';
import Section from '../../components/Section';
import { BlockError, Skeleton } from '../../components/States';
import { fmtDayMonth, fmtPct, fmtRankParen } from '../../lib/format';
import { playerPath } from '../../lib/slug';
import type { PlayerFilterParams } from '../../api/player';
import { useForm, useShapeMatches } from './data';
import Tournaments from './Tournaments';

function NotableRow({ r }: { r: PlayerFormMatchRow }) {
  return (
    <div className="cv-list-row">
      <span className="pl-date">{fmtDayMonth(r.date)}</span>
      <span className="pl-row-opp">
        <Link to={playerPath(r.opponent_name)}>{r.opponent_name}</Link>{' '}
        <span className="cv-muted">{fmtRankParen(r.opponent_rank)}</span>
      </span>
      <span className="pl-row-meta">{r.tournament} · <span className="cv-mono">{r.round}</span></span>
    </div>
  );
}

export default function Form({ params, surname, scope }: { params: PlayerFilterParams; surname: string; scope: string }) {
  const form = useForm(params);
  const matches = useShapeMatches(params);
  return (
    <Section id="form" title="Form" question={`How has ${surname} played lately?`} note={`${scope} · always the most recent matches`} first>
      {form.isPending && <Skeleton><div className="cv-block-skel" style={{ height: 260 }} /></Skeleton>}
      {form.isError && <BlockError message="Form didn’t load." onRetry={() => form.refetch()} />}
      {form.data && (
        <>
          <div className="pl-windows">
            {([['Last 10', form.data.last10], ['Last 20', form.data.last20], ['Last 52 weeks', form.data.last52w]] as const).map(([label, w]) => {
              const total = w.wins + w.losses;
              return (
                <div key={label} className="cv-ruled-figure">
                  <div className="cv-figure-label-sm">{label}</div>
                  <div className="cv-figure-big">{w.wins}–{w.losses}</div>
                  <div className="cv-figure-label-sm">{total ? fmtPct((w.wins / total) * 100) : 'No matches'}</div>
                </div>
              );
            })}
          </div>
          {matches.data && matches.data.recent52w.length > 0 && <Tournaments rows={matches.data.recent52w} />}
          <div className="pl-two">
            <div>
              <h3 className="cv-h3">Recent wins over top-50 players</h3>
              {form.data.top_wins_recent.length
                ? form.data.top_wins_recent.map(r => <NotableRow key={`${r.date}${r.opponent_name}${r.round}`} r={r} />)
                : <p className="cv-muted">None in the last 52 weeks.</p>}
            </div>
            <div>
              <h3 className="cv-h3">Recent losses to lower-ranked players</h3>
              {form.data.upset_losses_recent.length
                ? form.data.upset_losses_recent.map(r => <NotableRow key={`${r.date}${r.opponent_name}${r.round}`} r={r} />)
                : <p className="cv-muted">None in the last 52 weeks.</p>}
            </div>
          </div>
        </>
      )}
    </Section>
  );
}
