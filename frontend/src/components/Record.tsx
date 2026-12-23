/**
 * "80.1% · 286–71". Under 10 matches the record leads and the percentage is
 * quiet; charts draw the same case hollow.
 */
import { record } from '../lib/format';

export default function Record({ wins, losses }: { wins: number; losses: number }) {
  const r = record(wins, losses);
  if (r.low) return <span className="cv-num cv-nowrap cv-rec">{r.wl}<i> · </i><span className="cv-quiet">{r.pct}</span></span>;
  return <span className="cv-num cv-nowrap cv-rec"><b>{r.pct}</b><i> · </i>{r.wl}</span>;
}
