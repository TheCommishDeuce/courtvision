/** The four tables: what a row is, and each column's meaning. Choosing a column puts it in the SQL. */
import { useState } from 'react';
import type { QuerySchema, QuerySchemaRelation } from '../../api/client';
import { Chevron } from '../../components/Icons';
import { columnMeaning, RELATION_TEXT } from '../../lab/schemaText';
import { fmtInt } from '../../lib/format';

const FIRST = 9;

function Relation({ relation, start, onInsert }: { relation: QuerySchemaRelation; start: boolean; onInsert: (text: string) => void }) {
  const [open, setOpen] = useState(start);
  const [all, setAll] = useState(false);
  // The internal key is the least useful column, so it goes last.
  const columns = [...relation.columns].sort((a, b) => Number(a.name === 'unique_match_key') - Number(b.name === 'unique_match_key'));
  const rest = columns.length - FIRST;
  return (
    <li>
      <button type="button" className="lab-table" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span><b>{relation.name}</b><small>{fmtInt(relation.rows)} rows</small></span>
        <span className="cv-chev"><Chevron /></span>
      </button>
      {open && (
        <>
          <p className="cv-note">{RELATION_TEXT[relation.name]} Choose a column to insert it.</p>
          <ul>
            {columns.slice(0, all ? undefined : FIRST).map(c => (
              <li key={c.name}>
                <button type="button" className="lab-col" onClick={() => onInsert(c.name)} aria-label={`Insert ${c.name}: ${columnMeaning(c.name)}`}>
                  <span><b>{c.name}</b><span>{c.type}</span></span>
                  <small>{columnMeaning(c.name)}</small>
                </button>
              </li>
            ))}
          </ul>
          {!all && rest > 0 && <button type="button" className="cv-a lab-more" onClick={() => setAll(true)}>{rest} more columns</button>}
        </>
      )}
    </li>
  );
}

export default function Schema({ schema, onInsert }: { schema: QuerySchema; onInsert: (text: string) => void }) {
  return (
    <ul className="lab-schema">
      {schema.relations.map((r, i) => <Relation key={r.name} relation={r} start={i === 0} onInsert={onInsert} />)}
    </ul>
  );
}
