/** What a query returned: sortable by any column, with names and events linked and scores drawn as sets. */
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { QueryResult } from '../../api/client';
import { Chevron } from '../../components/Icons';
import { EventLink, PlayerLink } from '../../components/Tags';
import { NAME_COLUMNS } from '../../lab/schemaText';
import { fmtInt } from '../../lib/format';
import { parseScore } from '../../lib/score';

type Cell = string | number | boolean | null;
const FIRST = 25;
const MORE = 100;
/** Whole numbers that are not amounts: "2025", never "2,025". */
const LABEL_NUMBERS = /(^|_)(year|season|id)$/i;

/** One block per set: solid went to the match winner, open to the loser, a dash is unfinished. */
function Sets({ score }: { score: string }) {
  const { sets } = parseScore(score);
  return (
    <span className="lab-sets" aria-hidden="true">
      {sets.map((s, i) => <i key={i} data-taken={s.taken ?? 'none'} />)}
    </span>
  );
}

const compare = (a: Cell, b: Cell) =>
  (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)));

export default function Results({ result, csvRows }: { result: QueryResult; csvRows: number }) {
  const { columns, rows } = result;
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [count, setCount] = useState(FIRST);
  const numeric = useMemo(() => columns.map((_, i) => rows.some(r => typeof r[i] === 'number')), [columns, rows]);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const { col, dir } = sort;
    // Missing values last, whichever way it is sorted.
    return [...rows].sort((a, b) => (a[col] == null || b[col] == null
      ? Number(a[col] == null) - Number(b[col] == null)
      : compare(a[col], b[col]) * dir));
  }, [rows, sort]);

  const at = (name: string) => columns.indexOf(name);
  const [date, year, tour] = [at('date'), at('year'), at('tour')];
  const cell = (r: Cell[], i: number): ReactNode => {
    const v = r[i];
    const col = columns[i];
    if (v == null) return <span className="cv-quiet">—</span>;
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) return String(Math.round(v * 1000) / 1000);
      return LABEL_NUMBERS.test(col) ? String(v) : fmtInt(v);
    }
    if (typeof v !== 'string') return String(v);
    if (NAME_COLUMNS.has(col)) return <PlayerLink name={v} />;
    if (col === 'tournament') {
      const y = year >= 0 ? Number(r[year]) : date >= 0 ? Number(String(r[date]).slice(0, 4)) : null;
      return <EventLink name={v} year={y} tour={tour >= 0 ? String(r[tour]) : null} />;
    }
    if (col === 'score') return <span className="lab-score"><Sets score={v} /><span>{v.split(' ').map((set, k) => <Fragment key={k}>{k > 0 && ' '}<span className="cv-nowrap">{set}</span></Fragment>)}</span></span>;
    return v;
  };
  const shown = sorted.slice(0, count);
  const next = Math.min(MORE, rows.length - shown.length);

  return (
    <>
      <div className="lab-results" role="region" aria-label="Results" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {columns.map((c, i) => {
                const on = sort?.col === i;
                return (
                  <th key={`${c}${i}`} scope="col" data-num={numeric[i]} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" onClick={() => setSort({ col: i, dir: on ? (sort.dir === 1 ? -1 : 1) : numeric[i] ? -1 : 1 })}>
                      {c}{on && <span data-up={sort.dir === 1}><Chevron /></span>}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>{r.map((_, j) => <td key={j} data-num={numeric[j]} data-strong={columns[j] === 'winner_name'} data-wrap={columns[j] === 'tournament'}>{cell(r, j)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lab-under cv-note">
        <p>
          Rows 1–{fmtInt(shown.length)} of {fmtInt(rows.length)}. The screen shows up to {fmtInt(result.limit)} rows, a CSV up to {fmtInt(csvRows)}.
        </p>
        {at('score') >= 0 && (
          <p className="lab-key">
            <span><i data-taken="winner" />set to the winner</span>
            <span><i data-taken="loser" />set to the loser</span>
            <span><i data-taken="none" />unfinished</span>
          </p>
        )}
      </div>
      {next > 0 && <button type="button" className="cv-btn" style={{ marginTop: 14 }} onClick={() => setCount(c => c + MORE)}>Show {fmtInt(next)} more</button>}
    </>
  );
}
