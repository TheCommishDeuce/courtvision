/**
 * The SQL box: a textarea over the same text, highlighted. Both wrap alike,
 * and a wrapped line keeps its own number.
 */
import { useMemo, type KeyboardEvent, type RefObject } from 'react';
import { MAX_SQL, tokenize, type Token } from '../../lab/sqlText';
import { fmtInt } from '../../lib/format';

/** Tokens grouped by line; one that spans lines (a comment, a string) is split. */
function linesOf(sql: string): Token[][] {
  const lines: Token[][] = [[]];
  for (const t of tokenize(sql)) {
    t.text.split('\n').forEach((text, i) => {
      if (i) lines.push([]);
      if (text) lines[lines.length - 1].push({ ...t, text });
    });
  }
  return lines;
}

export default function Editor({ sql, onChange, onRun, onIndent, inputRef }: {
  sql: string;
  onChange: (sql: string) => void;
  onRun: () => void;
  onIndent: () => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const lines = useMemo(() => linesOf(sql), [sql]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onRun();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      onIndent();
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  };
  return (
    <div className="lab-editor">
      <div>
        <div className="lab-lines" aria-hidden="true">
          {lines.map((line, i) => (
            <div key={i}>{line.map((t, j) => (t.kind === 'kw' || t.kind === 'comment' ? <span key={j} className={`tk-${t.kind}`}>{t.text}</span> : t.text))}</div>
          ))}
        </div>
        <textarea
          ref={inputRef}
          aria-label="SQL"
          aria-describedby="lab-keys"
          value={sql}
          rows={1}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={e => onChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  );
}

/** How to use the box, and what it allows. */
export function EditorNotes({ length, seconds, touch }: { length: number; seconds: number; touch: boolean }) {
  return (
    <p className="cv-note lab-notes">
      <span id="lab-keys" className={touch ? 'cv-visually-hidden' : undefined}>Ctrl or ⌘ + Enter runs it · Tab indents · Esc leaves the box</span>
      <span>
        <span data-over={length > MAX_SQL || undefined}>{fmtInt(length)} of {fmtInt(MAX_SQL)} characters</span> · stops after {seconds} seconds
      </span>
    </p>
  );
}
