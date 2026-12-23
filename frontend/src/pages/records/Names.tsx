import { PlayerLink } from '../../components/Tags';
import { surname } from '../../lib/format';
import type { Row } from '../../lib/records';

/** Everyone on one figure: "Alcaraz and Sinner", "Daniil Medvedev and 3 more". */
export default function Names({ rows, link = false, short = false }: { rows: Row[]; link?: boolean; short?: boolean }) {
  const one = (r: Row) => (link
    ? <PlayerLink name={r.player_name} />
    : <span>{short && rows.length === 2 ? surname(r.player_name) : r.player_name}</span>);
  if (rows.length === 1) return one(rows[0]);
  if (rows.length === 2) return <>{one(rows[0])} and {one(rows[1])}</>;
  return <>{one(rows[0])} and {rows.length - 1} more</>;
}
