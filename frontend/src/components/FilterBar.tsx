/**
 * Filters on the page's field. Wide screens: joined surface segments, then
 * select boxes, applied as they change. Phones: one button that states the
 * filter in words and opens a sheet, whose choices are applied together.
 * Controlled: the page owns the Filters (usually the URL, through useFilters).
 */
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useIsPhone } from '../hooks/useViewport';
import { fmtInt } from '../lib/format';
import { LEVELS, type Filters, type Tour } from '../lib/filters';
import { SURFACES } from '../lib/surface';
import { Chevron, CloseIcon, Glyph } from './Icons';
import Sheet from './Sheet';

type SurfaceChoice = Filters['surface'];
const CHOICES: readonly SurfaceChoice[] = ['All', ...SURFACES];
const TOUR_LABEL: Record<Tour, string> = { M: 'ATP', F: 'WTA' };

export interface FilterBarProps {
  value: Filters;
  onChange: (patch: Partial<Filters>) => void;
  onReset: () => void;
  /** How many filters differ from the page's defaults. */
  active: number;
  /** Show the ATP / WTA switch (Records). Elsewhere the subject implies the tour. */
  showTour?: boolean;
  /** The active filters in words, e.g. describeFilters(). */
  summary: string;
  /** What the filters leave, e.g. "148 matches": announced when it changes. */
  detail?: string;
  yearMin: number;
  yearMax: number;
  /** Figures beside each surface in the phone sheet. A null one can't be chosen. */
  surfaceNotes?: Partial<Record<SurfaceChoice, string | null>>;
  /** How many matches a filter leaves: shown on the phone sheet's button before it is applied. */
  count?: { key: string; of: (draft: Filters) => Promise<number> };
  /** Further controls in the row. */
  children?: ReactNode;
}

/** The first / last year of the range means "no bound", so the URL stays clean. */
const openBound = (year: number, edge: number): number | null => (year === edge ? null : year);

export function Select({ label, value, onChange, options, changed = false }: {
  label: string; value: string | number; onChange: (v: string) => void;
  options: readonly { value: string | number; label: string | number }[]; changed?: boolean;
}) {
  return (
    <span className="cv-select">
      <select aria-label={label} value={value} data-changed={changed || undefined} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Chevron />
    </span>
  );
}

function TourSwitch({ tour, onChange }: { tour: Tour; onChange: (t: Tour) => void }) {
  return (
    <div role="group" aria-label="Tour" className="cv-seg">
      {(['M', 'F'] as const).map(t => (
        <button key={t} type="button" aria-pressed={tour === t} onClick={() => onChange(t)}>{TOUR_LABEL[t]}</button>
      ))}
    </div>
  );
}

interface FieldsProps {
  value: Filters;
  onChange: (patch: Partial<Filters>) => void;
  years: number[];
  yearMin: number;
  yearMax: number;
}

const levelOptions = (tour: Tour) => LEVELS[tour].map(l => ({ value: l.value, label: l.label }));

function LevelSelect({ value, onChange }: Pick<FieldsProps, 'value' | 'onChange'>) {
  return (
    <Select label="Level" value={value.level} changed={value.level !== 'All'} options={levelOptions(value.tour)} onChange={level => onChange({ level })} />
  );
}

function YearSelect({ which, value, onChange, years, yearMin, yearMax }: FieldsProps & { which: 'from' | 'to' }) {
  const edge = which === 'from' ? yearMin : yearMax;
  return (
    <Select
      label={which === 'from' ? 'From' : 'To'}
      value={value[which] ?? edge}
      changed={value[which] != null}
      options={years.map(y => ({ value: y, label: y }))}
      onChange={y => onChange({ [which]: openBound(Number(y), edge) })}
    />
  );
}

function FilterSheet({ value, onApply, onReset, onClose, surfaceNotes, count, ...range }: {
  value: Filters; onApply: (f: Filters) => void; onReset: () => void; onClose: () => void;
  years: number[]; yearMin: number; yearMax: number;
} & Pick<FilterBarProps, 'surfaceNotes' | 'count'>) {
  const [draft, setDraft] = useState(value);
  const patch = (p: Partial<Filters>) => setDraft(d => {
    const next = { ...d, ...p };
    if (!LEVELS[next.tour].some(l => l.value === next.level)) next.level = 'All';
    return next;
  });
  const counted = useQuery({
    queryKey: ['filter-count', count?.key, draft],
    queryFn: () => count!.of(draft),
    enabled: !!count,
  }).data;
  return (
    <Sheet label="Filters" className="cv-sheet--filters on-field" shade onClose={onClose}>
      <header>
        <h2>Filters</h2>
        <button type="button" className="cv-icon-btn cv-sheet-close" aria-label="Close without changing" onClick={onClose}><CloseIcon /></button>
      </header>
      <fieldset>
        <legend className="cv-visually-hidden">Surface</legend>
        <div className="cv-surface-list">
          {CHOICES.map(s => {
            const note = surfaceNotes?.[s];
            return (
              <label key={s}>
                <input
                  type="radio"
                  name="cv-surface"
                  checked={draft.surface === s}
                  disabled={note === null && draft.surface !== s}
                  onChange={() => patch({ surface: s })}
                />
                <span>{s !== 'All' && <Glyph surface={s} />}</span>
                <span>{s === 'All' ? 'All surfaces' : s}</span>
                <span>{note === null ? 'no matches' : note}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="cv-filter-fields">
        <label><span aria-hidden="true">Level</span><LevelSelect value={draft} onChange={patch} /></label>
        <label><span aria-hidden="true">From</span><YearSelect which="from" value={draft} onChange={patch} {...range} /></label>
        <label><span aria-hidden="true">To</span><YearSelect which="to" value={draft} onChange={patch} {...range} /></label>
      </div>
      <div className="cv-filter-actions">
        <button type="button" className="cv-btn" onClick={() => { onReset(); onClose(); }}>Clear</button>
        <button type="button" className="cv-btn cv-btn--solid" onClick={() => { onApply(draft); onClose(); }}>
          {counted == null ? 'Show results' : counted === 1 ? 'Show 1 match' : `Show ${fmtInt(counted)} matches`}
        </button>
      </div>
    </Sheet>
  );
}

export default function FilterBar({
  value, onChange, onReset, active, showTour = false, summary, detail, yearMin, yearMax, surfaceNotes, count, children,
}: FilterBarProps) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const years = Array.from({ length: yearMax - yearMin + 1 }, (_, i) => yearMax - i);
  const range = { years, yearMin, yearMax };
  const said = <p className="cv-visually-hidden" aria-live="polite">{summary}{detail && `, ${detail}`}</p>;

  if (phone) {
    return (
      <div className="cv-filters">
        {showTour && <TourSwitch tour={value.tour} onChange={tour => onChange({ tour })} />}
        <button type="button" className="cv-btn cv-filter-open" aria-haspopup="dialog" aria-label={`Filters: ${summary}`} onClick={() => setOpen(true)}>
          <span>{summary}</span><Chevron />
        </button>
        {children}
        {said}
        {open && (
          <FilterSheet
            value={value}
            onApply={onChange}
            onReset={onReset}
            onClose={() => setOpen(false)}
            surfaceNotes={surfaceNotes}
            count={count}
            {...range}
          />
        )}
      </div>
    );
  }

  return (
    <div className="cv-filters">
      {showTour && <TourSwitch tour={value.tour} onChange={tour => onChange({ tour })} />}
      <div role="group" aria-label="Surface" className="cv-seg">
        {CHOICES.map(s => (
          <button key={s} type="button" aria-pressed={value.surface === s} onClick={() => onChange({ surface: s })}>
            {s === 'All' ? 'All surfaces' : <><Glyph surface={s} />{s}</>}
          </button>
        ))}
      </div>
      <LevelSelect value={value} onChange={onChange} />
      <YearSelect which="from" value={value} onChange={onChange} {...range} />
      <YearSelect which="to" value={value} onChange={onChange} {...range} />
      {active > 0 && <button type="button" className="cv-a" onClick={onReset}>Clear filters</button>}
      {children}
      {said}
    </div>
  );
}
