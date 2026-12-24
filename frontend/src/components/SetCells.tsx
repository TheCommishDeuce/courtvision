/** One player's games, a cell per set: bold where the set was won, the tiebreak's points on the line of who lost it. */
import type { SetScore } from '../lib/score';

export default function SetCells({ sets, side, columns = sets.length }: {
  sets: SetScore[]; side: 'winner' | 'loser'; columns?: number;
}) {
  return Array.from({ length: columns }, (_, i) => {
    const set = sets[i];
    return (
      <span key={i} aria-hidden="true" className="cv-set" data-won={set?.taken === side || undefined}>
        {set?.[side]}
        {set?.tiebreak && set.taken && set.taken !== side && <sup>{set.tiebreak}</sup>}
      </span>
    );
  });
}
