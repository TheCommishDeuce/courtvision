/**
 * Lab: /lab. Six questions with their SQL, an editor to write your own, a
 * builder, and the four tables. The URL holds the query that ran:
 * ?example=<id> or ?sql=<text>; what is typed stays local until it is run.
 * The server's containment (api/routers/query.py) is the real guard; the
 * check here only gives a faster, plainer message.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { downloadQueryCsv, fetchQuerySchema, runQuery } from '../../api/client';
import CopyButton from '../../components/CopyButton';
import { Arrow, Chevron, CloseIcon } from '../../components/Icons';
import Sheet from '../../components/Sheet';
import { BlockError, SkelBar, Skeleton, SkeletonRows } from '../../components/States';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useIsPhone } from '../../hooks/useViewport';
import { LAB_EXAMPLES, labExample } from '../../lab/examples';
import { precheck } from '../../lab/sqlText';
import { fmtInt } from '../../lib/format';
import Builder from './Builder';
import Editor, { EditorNotes } from './Editor';
import Results from './Results';
import Schema from './Schema';
import './lab.css';

const DEFAULT_SQL = labExample('teens-beat-no1')!.sql;
const OWN = 'Your own query';

const errorText = (e: unknown): string => {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : 'The query did not run. Check your connection and try again.';
};

/** The question being answered: a menu of all six, with a step to either side. */
function QuestionPicker({ sql, onPick }: { sql: string; onPick: (sql: string) => void }) {
  const index = LAB_EXAMPLES.findIndex(e => e.sql === sql.trim());
  const all = LAB_EXAMPLES.length;
  const question = LAB_EXAMPLES[index]?.question ?? OWN;
  // From one's own query, "next" is the first question and "previous" the last.
  const step = (by: 1 | -1) => onPick(LAB_EXAMPLES[(Math.max(index, by === 1 ? -1 : 0) + by + all) % all].sql);
  return (
    <>
      <div className="lab-head">
        <h1>Lab</h1>
        <p>Ask the database anything: pick a question, or write your own SQL</p>
        <span className="lab-steps">
          <button type="button" className="cv-icon-btn" aria-label="Previous question" onClick={() => step(-1)}><Arrow back /></button>
          <span className="cv-num">{index < 0 ? `${all} questions` : `${index + 1} of ${all}`}</span>
          <button type="button" className="cv-icon-btn" aria-label="Next question" onClick={() => step(1)}><Arrow /></button>
        </span>
      </div>
      <div className="lab-pick">
        <span className="cv-d" aria-hidden="true">{question}</span>
        <Chevron />
        <select aria-label="Question" value={LAB_EXAMPLES[index]?.id ?? ''} onChange={e => onPick(labExample(e.target.value)!.sql)}>
          {index < 0 && <option value="">{OWN}</option>}
          {LAB_EXAMPLES.map(e => <option key={e.id} value={e.id}>{e.question}</option>)}
        </select>
      </div>
    </>
  );
}

export default function LabPage() {
  useDocumentTitle('Lab');
  const phone = useIsPhone();
  const [params, setParams] = useSearchParams();
  const asked = labExample(params.get('example'))?.sql ?? (params.get('sql')?.trim() ? params.get('sql')! : DEFAULT_SQL);

  // The editor follows the URL, and is free to differ from it until the next run.
  const [draft, setDraft] = useState(asked);
  const [loaded, setLoaded] = useState(asked);
  const [refused, setRefused] = useState<string | null>(null);
  if (loaded !== asked) {
    setLoaded(asked);
    setDraft(asked);
    setRefused(null);
  }
  const notice = refused ?? precheck(asked);

  const run = useQuery({ queryKey: ['lab', asked], queryFn: () => runQuery(asked), enabled: !precheck(asked), staleTime: Infinity, retry: false, refetchOnWindowFocus: false });
  const csv = useMutation({ mutationFn: downloadQueryCsv });
  const schema = useQuery({ queryKey: ['query-schema'], queryFn: fetchQuerySchema, staleTime: Infinity });
  const limits = schema.data?.limits;

  const editor = useRef<HTMLTextAreaElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const [drawer, setDrawer] = useState(false);
  const [building, setBuilding] = useState(false);

  /** On a phone the results sit above the editor, so a run there leads back to them. */
  const follow = useRef(false);
  const failed = notice != null || run.isError;
  useEffect(() => {
    if (!follow.current || run.isFetching) return;
    follow.current = false;
    if (phone && !failed) answer.current?.scrollIntoView?.({ block: 'start' });
  }, [asked, run.isFetching, phone, failed]);

  const execute = (text: string) => {
    const why = precheck(text);
    setRefused(why);
    csv.reset();
    if (why) return;
    const example = LAB_EXAMPLES.find(e => e.sql === text.trim());
    setDraft(text);
    if (text.trim() === asked.trim()) void run.refetch();
    setParams(example ? { example: example.id } : { sql: text }, { replace: true, preventScrollReset: true });
  };
  const runDraft = () => {
    follow.current = true;
    execute(draft);
  };

  const insert = (text: string) => {
    setDrawer(false);
    const el = editor.current;
    const a = el?.selectionStart ?? draft.length;
    const b = el?.selectionEnd ?? draft.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(a, b);
      // The browser's own insertion keeps undo working.
      if (document.execCommand?.('insertText', false, text)) return;
      setDraft(draft.slice(0, a) + text + draft.slice(b));
      requestAnimationFrame(() => el?.setSelectionRange(a + text.length, a + text.length));
    });
  };
  const write = (sql: string) => {
    setDraft(sql);
    editor.current?.focus();
  };

  const result = run.data;
  const changed = draft.trim() !== asked.trim();
  const sqlBlock = (
    <section key="sql" className="lab-sql" aria-label="SQL and how to run it">
      {phone && <><div className="lab-net" aria-hidden="true" /><h2>SQL</h2></>}
      <Editor sql={draft} onChange={setDraft} onRun={runDraft} onIndent={() => insert('  ')} inputRef={editor} />
      <div className="lab-bar">
        <button type="button" className="cv-btn cv-btn--solid lab-run" disabled={run.isFetching} onClick={runDraft}>
          {run.isFetching ? 'Running…' : <><svg width="11" height="13" viewBox="0 0 11 13" fill="currentColor" aria-hidden="true"><path d="M0 0l11 6.500L0 13z" /></svg>Run</>}
        </button>
        <CopyButton />
        <EditorNotes length={draft.length} seconds={limits?.timeout_seconds ?? 20} touch={phone} />
      </div>
      {failed && !run.isFetching && (
        <div className="lab-error" role="alert">
          <b>{notice ? 'This can’t run here' : 'The database returned an error'}</b>
          {notice ? <p>{notice}</p> : <pre>{errorText(run.error)}</pre>}
        </div>
      )}
    </section>
  );
  const answerBlock = (!failed || run.isFetching) && (
    <div key="answer" ref={answer} className="lab-answer">
      {result && !run.isPending ? (
        <>
          <div className="lab-status">
            <h2 aria-live="polite">{fmtInt(result.row_count)} row{result.row_count === 1 ? '' : 's'}</h2>
            <span className="cv-quiet">{fmtInt(Math.round(result.elapsed_ms))} ms{result.truncated && ', the first of more'}</span>
            <button type="button" className="cv-a" disabled={csv.isPending || !result.row_count} onClick={() => csv.mutate(asked)}>
              {csv.isPending ? 'Preparing the CSV…' : 'Download CSV'}
            </button>
          </div>
          {changed && <p className="cv-note lab-stale">The SQL has changed since these results. Run it to see the new ones.</p>}
          {csv.isError && <BlockError message="The CSV did not download" onRetry={() => csv.mutate(asked)} />}
          {result.row_count > 0
            ? <Results key={asked} result={result} csvRows={limits?.csv_rows ?? 50_000} />
            : <p className="lab-none">Nothing matches this query.</p>}
        </>
      ) : (
        <>
          <Skeleton label="Running the query"><SkelBar width={150} height={24} style={{ margin: '14px 0' }} /></Skeleton>
          <SkeletonRows rows={10} height={42} label="Waiting for rows" />
        </>
      )}
    </div>
  );
  const tables = schema.data
    ? <Schema schema={schema.data} onInsert={insert} />
    : schema.isError
      ? <BlockError message="The list of tables did not load" onRetry={() => void schema.refetch()} />
      : <SkeletonRows rows={6} height={48} label="Loading the tables" />;

  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap lab-band"><QuestionPicker sql={asked} onPick={execute} /></div>
      </div>
      <div className="cv-wrap lab-body">
        <div>{phone ? [answerBlock, sqlBlock] : [sqlBlock, answerBlock]}</div>
        {phone ? (
          <div className="lab-tools">
            <button type="button" aria-expanded={building} onClick={() => setBuilding(o => !o)}>
              <span><b className="cv-d">Build a query</b><small>Choose filters and get the SQL</small></span>
              <span className="cv-chev"><Chevron /></span>
            </button>
            {building && <Builder onWrite={write} />}
            <button type="button" aria-haspopup="dialog" onClick={() => setDrawer(true)}>
              <span><b className="cv-d">Tables and columns</b><small>{schema.data?.relations.length ?? 4} tables, opens as a drawer</small></span>
              <Chevron />
            </button>
          </div>
        ) : (
          <aside aria-label="Help with the SQL">
            <section><h2>Build a query</h2><Builder onWrite={write} /></section>
            <section aria-label="Tables and columns"><h2>Tables and columns</h2>{tables}</section>
          </aside>
        )}
      </div>
      {phone && drawer && (
        <Sheet label="Tables and columns" className="lab-drawer on-ground" onClose={() => setDrawer(false)}>
          <header>
            <h2>Tables and columns</h2>
            <button type="button" className="cv-icon-btn cv-sheet-close" aria-label="Close" onClick={() => setDrawer(false)}><CloseIcon /></button>
          </header>
          {tables}
        </Sheet>
      )}
    </main>
  );
}
