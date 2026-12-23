/** The final, on the court it was played on: the largest set cells on the site. */
import type { CSSProperties } from 'react';
import { Cup } from '../../components/Icons';
import { PlayerLink } from '../../components/Tags';
import { useIsPhone } from '../../hooks/useViewport';
import { fmtDuration, fmtRankParen } from '../../lib/format';
import { parseScore, scoreNote } from '../../lib/score';
import type { TournamentMatchRow } from '../../types/tennis';

export default function Final({ m }: { m: TournamentMatchRow }) {
  const phone = useIsPhone();
  const { sets, ending } = parseScore(m.score);
  const note = scoreNote(m.score);
  const columns = sets.length + (ending && sets.length ? 1 : 0);

  const name = (side: 'winner' | 'loser') => (
    <p className="tn-final-name">
      <PlayerLink name={side === 'winner' ? m.winner_name : m.loser_name} className="cv-d" />
      <span>{fmtRankParen(side === 'winner' ? m.winner_rank : m.loser_rank) || '(—)'}</span>
      {side === 'winner' && <b><Cup size={18} /> Champion</b>}
    </p>
  );
  const cells = (side: 'winner' | 'loser') => (
    <div className="tn-final-cells" aria-hidden="true" style={{ '--n': columns } as CSSProperties}>
      {sets.map((s, i) => (
        <span key={i} className="cv-d" data-won={s.taken === side}>
          {s[side]}{s.tiebreak && s.taken && s.taken !== side && <sup>{s.tiebreak}</sup>}
        </span>
      ))}
      {ending && sets.length > 0 && <span className="tn-final-ending">{side === 'loser' && ending}</span>}
      {note && side === 'winner' && <span className="tn-final-ending">{note}</span>}
    </div>
  );
  const time = m.time ? fmtDuration(m.time) : '';
  return (
    <section className="tn-final" aria-label="Final">
      <span className="cv-visually-hidden">Final: {m.winner_name} d. {m.loser_name} {m.score}</span>
      <div className="tn-final-head"><h2>Final</h2><p>{time}</p></div>
      <div className="tn-final-sides">
        <div>{name('winner')}{cells('winner')}</div>
        <div>{phone ? <>{cells('loser')}{name('loser')}</> : <>{name('loser')}{cells('loser')}</>}</div>
      </div>
    </section>
  );
}
