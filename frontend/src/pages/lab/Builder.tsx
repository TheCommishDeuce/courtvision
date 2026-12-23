/** "Build a query": the site's filters, a kind of row and a player, written out as SQL. */
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { fetchSuggestions } from '../../api/directory';
import { Select } from '../../components/FilterBar';
import { useMetaStats } from '../../hooks';
import { useDebounced } from '../../hooks/useDebounced';
import { buildSql, RELATIONS, type BuilderState, type Relation } from '../../lab/builder';
import { LEVELS, type Tour } from '../../lib/filters';
import { SURFACES } from '../../lib/surface';

const THIS_YEAR = new Date().getFullYear();

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="lab-field"><span aria-hidden="true">{label}</span>{children}</div>
);

export default function Builder({ onWrite }: { onWrite: (sql: string) => void }) {
  const [s, setS] = useState<BuilderState>({
    relation: 'player_match_view', tour: 'M', surface: 'All', level: 'All', from: null, to: null,
    player: '', order: 'newest', limit: 100,
  });
  const set = (patch: Partial<BuilderState>) => setS(prev => ({ ...prev, ...patch }));
  const stats = useMetaStats().data;
  const first = stats?.year_min ?? 1910;
  const last = stats?.year_max ?? THIS_YEAR;
  const years = Array.from({ length: last - first + 1 }, (_, i) => ({ value: last - i, label: last - i }));

  // Names must match exactly in SQL, so offer the stored spellings.
  const typed = useDebounced(s.player.trim(), 200);
  const names = useQuery({
    queryKey: ['lab-names', typed, s.tour],
    queryFn: () => fetchSuggestions({ q: typed, tour: s.tour, kind: 'players', limit: 8 }),
    enabled: typed.length > 1,
  }).data?.players ?? [];

  return (
    <div className="lab-builder">
      <Field label="Rows">
        <Select label="Rows" value={s.relation} options={RELATIONS} onChange={v => set({ relation: v as Relation })} />
      </Field>
      <div className="cv-seg cv-seg--full" role="group" aria-label="Tour">
        {([['M', 'ATP'], ['F', 'WTA']] as [Tour, string][]).map(([t, label]) => (
          <button key={t} type="button" aria-pressed={s.tour === t} onClick={() => set({ tour: t, level: 'All' })}>{label}</button>
        ))}
      </div>
      {s.relation !== 'players' && (
        <div className="lab-pairs">
          <Field label="Surface">
            <Select label="Surface" value={s.surface} options={['All', ...SURFACES].map(x => ({ value: x, label: x }))}
              onChange={v => set({ surface: v as BuilderState['surface'] })} />
          </Field>
          <Field label="Level">
            <Select label="Level" value={s.level} options={LEVELS[s.tour].map(l => (l.value === 'All' ? { value: 'All', label: 'All' } : l))} onChange={v => set({ level: v })} />
          </Field>
          <Field label="From">
            <Select label="From" value={s.from ?? first} options={years} onChange={v => set({ from: Number(v) === first ? null : Number(v) })} />
          </Field>
          <Field label="To">
            <Select label="To" value={s.to ?? last} options={years} onChange={v => set({ to: Number(v) === last ? null : Number(v) })} />
          </Field>
        </div>
      )}
      <Field label="Player">
        <input className="cv-input" aria-label="Player" list="lab-names" autoComplete="off" placeholder="Any player" value={s.player} onChange={e => set({ player: e.target.value })} />
        <datalist id="lab-names">{names.map(p => <option key={p.slug + p.name} value={p.name} />)}</datalist>
      </Field>
      <button type="button" className="cv-btn" onClick={() => onWrite(buildSql(s))}>Write the SQL</button>
      <p className="cv-note">Replaces what is in the editor. Edit it freely afterwards.</p>
    </div>
  );
}
