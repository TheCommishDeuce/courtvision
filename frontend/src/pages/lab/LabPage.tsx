/**
 * Lab: /lab (brief 03-screens/lab.md). A question from the list loads and runs
 * its SQL; the builder writes SQL into the editor; results sort client-side and
 * download as CSV. On phones the results come before the SQL. URL:
 * ?example=<id> or ?sql=<encoded>. The server's containment (api/routers/query.py) is the
 * real guard; the checks here only give faster, plainer messages.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { downloadQueryCsv, fetchQuerySchema, runQuery, type QueryResult, type QuerySchema } from '../../api/client';
import CopyButton from '../../components/CopyButton';
import { Chevron } from '../../components/Icons';
import Select from '../../components/Select';
import { BlockError, SkeletonRows } from '../../components/States';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useIsPhone } from '../../hooks/useViewport';
import { buildSql, RELATIONS, type BuilderState, type Relation } from '../../lab/builder';
import { LAB_EXAMPLES, labExample } from '../../lab/examples';
import { columnMeaning, NAME_COLUMNS, RELATION_TEXT } from '../../lab/schemaText';
import { MAX_SQL, precheck, tokenize } from '../../lab/sqlText';
import { LEVELS } from '../../lib/filters';
import { fmtInt } from '../../lib/format';
import { playerPath, tournamentPath } from '../../lib/slug';
import { SURFACES } from '../../lib/surface';
import './lab.css';

const DEFAULT_EXAMPLE = 'teens-beat-no1';
const SEASON = new Date().getFullYear();
type Cell = string | number | boolean | null;

const errorText = (e: unknown): string => {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail instanceof Blob) return 'The query failed.';
  return 'The query didn’t run. Check your connection and try again.';
};

function Highlighted({ sql }: { sql: string }) {
  return (
    <pre aria-hidden="true">
      {tokenize(sql).map((t, i) => (t.kind ? <span key={i} className={`tk-${t.kind}`}>{t.text}</span> : t.text))}
      {'\n'}
    </pre>
  );
}

const YEARS = [{ value: '', label: 'Any' }, ...Array.from({ length: SEASON - 1968 + 1 }, (_, i) => ({ value: String(SEASON - i), label: SEASON - i }))];
const year = (v: string) => (v ? Number(v) : null);

/** Open beside the editor on wide screens; folded on phones, where it comes last. */
function Builder({ phone, onWrite }: { phone: boolean; onWrite: (sql: string) => void }) {
  const id = useId();
  const [s, setS] = useState<BuilderState>({
    relation: 'player_match_view', tour: 'M', surface: 'All', level: 'All', from: SEASON - 5, to: SEASON,
    player: '', order: 'newest', limit: 100,
  });
  const set = (patch: Partial<BuilderState>) => setS(prev => ({ ...prev, ...patch }));
  const matches = s.relation !== 'players';
  const fields = (
    <div className="lab-build-grid">
      <label className="lab-wide">Rows
        <Select value={s.relation} options={RELATIONS} onChange={v => set({ relation: v as Relation })} />
      </label>
      <label>Tour
        <Select value={s.tour} options={[{ value: 'M', label: 'ATP' }, { value: 'F', label: 'WTA' }]} onChange={v => set({ tour: v as 'M' | 'F', level: 'All' })} />
      </label>
      {matches && (
        <>
          <label>Surface
            <Select value={s.surface} options={(['All', ...SURFACES] as const).map(x => ({ value: x, label: x }))} onChange={v => set({ surface: v as BuilderState['surface'] })} />
          </label>
          <label className="lab-wide">Level
            <Select value={s.level} options={LEVELS[s.tour]} onChange={level => set({ level })} />
          </label>
          <label>From<Select value={String(s.from ?? '')} options={YEARS} onChange={v => set({ from: year(v) })} /></label>
          <label>To<Select value={String(s.to ?? '')} options={YEARS} onChange={v => set({ to: year(v) })} /></label>
        </>
      )}
      <label className="lab-wide">Player name
        <input className="lab-input" value={s.player} placeholder="e.g. Iga Swiatek" onChange={e => set({ player: e.target.value })} />
      </label>
      {matches && (
        <label>Order
          <Select value={s.order} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} onChange={v => set({ order: v as BuilderState['order'] })} />
        </label>
      )}
      <label>Limit
        <Select value={s.limit} options={[50, 100, 500, 1000].map(n => ({ value: n, label: n }))} onChange={v => set({ limit: Number(v) })} />
      </label>
      <button type="button" className="cv-btn" onClick={() => onWrite(buildSql(s))}>Write the SQL</button>
    </div>
  );
  return phone
    ? <details className="lab-build"><summary>Build a query</summary>{fields}</details>
    : <section className="lab-build" aria-labelledby={id}><h2 id={id}>Build a query</h2>{fields}</section>;
}

function Schema({ schema, phone, onInsert }: { schema: QuerySchema; phone: boolean; onInsert: (text: string) => void }) {
  return (
    <div>
      <h2 className="cv-h3" style={{ fontSize: 18 }}>Schema</h2>
      <p className="cv-muted" style={{ margin: '0 0 8px', fontSize: 13 }}>Select a column to insert it at the cursor.</p>
      {schema.relations.map((r, i) => (
        <details key={r.name} open={!phone && i === 0}>
          <summary>
            <span className="cv-mono" style={{ fontWeight: 600 }}>{r.name}</span>
            <span className="cv-muted" style={{ fontSize: 12 }}>{fmtInt(r.rows)} rows</span>
            <span className="cv-muted" style={{ fontSize: 12, flexBasis: '100%' }}>{RELATION_TEXT[r.name]}</span>
          </summary>
          {r.columns.map(c => (
            <button key={c.name} type="button" className="lab-col" onClick={() => onInsert(c.name)} aria-label={`Insert ${c.name}: ${columnMeaning(c.name)}`}>
              <span className="lab-col-name">{c.name}</span><span className="lab-col-type">{c.type}</span>
              <span className="lab-col-mean">{columnMeaning(c.name)}</span>
            </button>
          ))}
        </details>
      ))}
    </div>
  );
}

/** The tour a query is limited to, if it names exactly one. */
function tourOf(sql: string): string | null {
  const named = new Set([...sql.matchAll(/\btour\s*=\s*'([MF])'/gi)].map(m => m[1].toUpperCase()));
  return named.size === 1 ? [...named][0] : null;
}

function Results({ result, sql }: { result: QueryResult; sql: string }) {
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const rows = sort
    ? [...result.rows].sort((a, b) => {
      const x = a[sort.col];
      const y = b[sort.col];
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort.dir;
    })
    : result.rows;
  const numeric = result.columns.map((_, i) => result.rows.some(r => typeof r[i] === 'number'));
  const at = (name: string) => result.columns.indexOf(name);
  const [yearAt, dateAt, tourAt] = [at('year'), at('date'), at('tour')];
  const only = tourOf(sql);
  const cell = (v: Cell, col: string, row: Cell[]) => {
    if (v == null) return <span className="lab-null">—</span>;
    if (typeof v === 'string') {
      if (NAME_COLUMNS.has(col)) return <Link to={playerPath(v)}>{v}</Link>;
      if (col === 'tournament') {
        const y = String(row[yearAt] ?? row[dateAt] ?? '').slice(0, 4);
        const tour = tourAt >= 0 ? row[tourAt] : only;
        return /^\d{4}$/.test(y) ? <Link to={tournamentPath(v, y, tour === 'M' || tour === 'F' ? tour : null)}>{v}</Link> : v;
      }
      // A long score wraps between sets, never inside one.
      if (col === 'score') return v.split(' ').map((set, i) => <span key={i}>{i > 0 && ' '}<span className="lab-keep">{set}</span></span>);
    }
    if (typeof v === 'number') return Number.isInteger(v) ? (col === 'year' ? v : v.toLocaleString('en-US')) : String(Math.round(v * 1000) / 1000);
    return String(v);
  };
  // Names and events wrap when a row runs out of room; dates and figures don't.
  const keep = (i: number) => numeric[i] || result.columns[i] === 'date';
  return (
    <div className="lab-results">
      <table>
        <thead>
          <tr>
            {result.columns.map((c, i) => {
              const on = sort?.col === i;
              return (
                <th key={`${c}${i}`} scope="col" aria-sort={on ? (sort!.dir === 1 ? 'ascending' : 'descending') : 'none'} style={{ textAlign: numeric[i] ? 'right' : 'left' }}>
                  <button type="button" onClick={() => setSort(on ? { col: i, dir: sort!.dir === 1 ? -1 : 1 } : { col: i, dir: numeric[i] ? -1 : 1 })}>
                    {c}{on ? (sort!.dir === 1 ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td
                  key={j}
                  className={result.columns[j] === 'score' ? 'lab-score' : keep(j) ? 'lab-keep' : undefined}
                  style={{ textAlign: numeric[j] ? 'right' : 'left' }}
                >
                  {cell(v, result.columns[j], r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LabPage() {
  const [params, setParams] = useSearchParams();
  useDocumentTitle('Lab');
  const phone = useIsPhone();
  const initial = labExample(params.get('example')) ?? (params.get('sql') ? null : labExample(DEFAULT_EXAMPLE));
  const [sql, setSql] = useState(() => initial?.sql ?? params.get('sql') ?? '');
  const [notice, setNotice] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const schema = useQuery({ queryKey: ['query-schema'], queryFn: fetchQuerySchema, staleTime: Infinity });
  const run = useMutation({ mutationFn: (text: string) => runQuery(text) });
  const csv = useMutation({ mutationFn: (text: string) => downloadQueryCsv(text) });
  const asked = LAB_EXAMPLES.findIndex(e => e.sql === sql.trim());

  const execute = (text: string, fromUser = true) => {
    const why = precheck(text);
    setNotice(why);
    setCsvError(null);
    if (why) {
      run.reset();
      return;
    }
    run.mutate(text);
    if (fromUser) {
      const ex = LAB_EXAMPLES.find(e => e.sql === text.trim());
      setParams(ex ? { example: ex.id } : { sql: text }, { replace: true });
    }
  };

  // Run what the URL (or the default example) loaded, once.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !sql.trim()) return;
    started.current = true;
    execute(sql, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first load only
  }, []);

  const insert = (text: string) => {
    const el = ref.current;
    const a = el?.selectionStart ?? sql.length;
    const b = el?.selectionEnd ?? sql.length;
    setSql(sql.slice(0, a) + text + sql.slice(b));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(a + text.length, a + text.length);
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      runEdited();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      insert('  ');
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  };

  const ask = (i: number) => {
    const { sql: text } = LAB_EXAMPLES[(i + LAB_EXAMPLES.length) % LAB_EXAMPLES.length];
    setSql(text);
    execute(text);
  };
  /** Run from the editor: on phones the answer is above it. */
  const runEdited = () => {
    execute(sql);
    if (phone) output.current?.scrollIntoView?.({ block: 'start' });
  };
  const write = (text: string) => {
    setSql(text);
    if (phone) ref.current?.scrollIntoView?.({ block: 'center' });
    else ref.current?.focus();
  };

  const result = run.data;
  const lines = sql.split('\n').length;
  const question = LAB_EXAMPLES[asked]?.question ?? 'Your own query';

  const editor = (
    <div key="editor" className="lab-sql">
      <label htmlFor="lab-sql" className="cv-visually-hidden">SQL</label>
      <div className="lab-editor-wrap">
        <div className="lab-editor">
          <Highlighted sql={sql} />
          <textarea
            id="lab-sql"
            ref={ref}
            value={sql}
            rows={Math.max(5, lines)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            aria-describedby={phone ? undefined : 'lab-keys'}
            onChange={e => setSql(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
      </div>
      <div className="lab-bar">
        <button type="button" className="cv-btn cv-btn--primary" onClick={runEdited} disabled={run.isPending}>
          {run.isPending ? 'Running…' : 'Run'}
        </button>
        {!phone && <span id="lab-keys" className="cv-muted">⌘ / Ctrl + Enter to run · Tab indents · Esc leaves the editor</span>}
        <span className={sql.length > MAX_SQL ? 'lab-count--over' : 'cv-muted'} style={{ marginLeft: 'auto' }}>
          {fmtInt(sql.length)} / {fmtInt(MAX_SQL)}
        </span>
        <CopyButton />
      </div>
    </div>
  );

  const answer = (
    <div key="answer" ref={output} className="lab-answer">
      {notice && (
        <div className="lab-error" role="alert"><strong>Query not allowed</strong><pre>{notice}</pre></div>
      )}
      {run.isError && (
        <div className="lab-error" role="alert"><strong>The database returned an error</strong><pre>{errorText(run.error)}</pre></div>
      )}
      {run.isPending && <div style={{ marginTop: 22 }}><SkeletonRows rows={6} height={36} /></div>}
      {result && !run.isPending && (
        <>
          <div className="lab-status" aria-live="polite">
            <span>
              <strong>{fmtInt(result.row_count)} row{result.row_count === 1 ? '' : 's'}</strong> · {fmtInt(Math.round(result.elapsed_ms))} ms
              {result.truncated && <span className="cv-muted"> · showing the first {fmtInt(result.limit)}: download CSV for up to 50,000</span>}
            </span>
            <button type="button" className="cv-btn" disabled={csv.isPending || !result.row_count}
              onClick={() => csv.mutate(run.variables, { onError: e => setCsvError(errorText(e)) })}>
              {csv.isPending ? 'Preparing CSV…' : 'Download CSV'}
            </button>
          </div>
          {csvError && <BlockError message={csvError} />}
          {result.row_count > 0
            ? <Results key={`${run.variables}|${result.elapsed_ms}`} result={result} sql={run.variables} />
            : <p className="cv-muted">No rows.</p>}
        </>
      )}
      <p className="lab-limits">
        Limits: {fmtInt(schema.data?.limits.display_rows ?? 1000)} rows on screen · {fmtInt(schema.data?.limits.csv_rows ?? 50000)} rows per CSV ·
        {' '}{schema.data?.limits.timeout_seconds ?? 20} s per query · {fmtInt(MAX_SQL)} characters of SQL.
      </p>
    </div>
  );

  return (
    <main className="cv-main cv-main--wide">
      <section className="lab-top">
        <h1 className="cv-h1">Lab</h1>
        <p className="cv-lede" style={{ margin: '6px 0 0', fontSize: 17 }}>Ask the database anything. Start from a question, or write your own SQL.</p>
        <div className="lab-ask">
          <div className="lab-question">
            {/* Phones show the whole question; the list lies invisibly over it. */}
            {phone && <span className="lab-question-face" aria-hidden="true"><span>{question}</span><Chevron /></span>}
            <Select
              label="Question"
              value={LAB_EXAMPLES[asked]?.id ?? ''}
              options={[...(asked < 0 ? [{ value: '', label: question }] : []), ...LAB_EXAMPLES.map(e => ({ value: e.id, label: e.question }))]}
              onChange={id => { if (id) ask(LAB_EXAMPLES.findIndex(e => e.id === id)); }}
            />
          </div>
          {!phone && (
            <div className="lab-steps" role="group" aria-label="Step through the questions">
              <button type="button" aria-label="Previous question" onClick={() => ask(asked < 0 ? -1 : asked - 1)}>‹</button>
              <span>{asked < 0 ? `${LAB_EXAMPLES.length} questions` : `${asked + 1} of ${LAB_EXAMPLES.length}`}</span>
              <button type="button" aria-label="Next question" onClick={() => ask(asked + 1)}>›</button>
            </div>
          )}
        </div>
      </section>

      <div className="lab-layout">
        {phone ? [answer, editor] : [editor, answer]}
        <aside className="lab-side" aria-label="Query builder and schema">
          <Builder phone={phone} onWrite={write} />
          <div className="lab-schema">
            {schema.isPending && <SkeletonRows rows={6} height={32} />}
            {schema.isError && <BlockError message="The schema didn’t load." onRetry={() => schema.refetch()} />}
            {schema.data && <Schema schema={schema.data} phone={phone} onInsert={insert} />}
          </div>
        </aside>
      </div>
    </main>
  );
}
