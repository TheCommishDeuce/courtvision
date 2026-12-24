/**
 * Page filters (surface, level, years). Wide screens: one line, applied as
 * each part changes. Phones: one button that says the filter in words and
 * opens a panel, whose choices are applied together. Controlled: the page
 * owns the Filters (usually through useFilters, i.e. the URL).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useIsPhone } from '../hooks/useViewport';
import { fmtInt, record } from '../lib/format';
import { LEVELS, spellFilters, type Filters, type Tour } from '../lib/filters';
import { SURFACES } from '../lib/surface';
import { Chevron, CloseIcon } from './Icons';
import Select from './Select';
import Sheet from './Sheet';
import { SurfaceGlyph } from './Tags';

type SurfaceChoice = Filters['surface'];
const CHOICES: readonly SurfaceChoice[] = ['All', ...SURFACES];
const TOUR_LABEL: Record<Tour, string> = { M: 'ATP', F: 'WTA' };

export type SurfaceRecords = Partial<Record<SurfaceChoice, { wins: number; losses: number }>>;

/** What a choice would leave, shown in the phone panel before it is applied. */
export interface FilterPreview {
  /** Whose matches: part of the query key. */
  key: string;
  /** The record on each surface, and on all of them, at a level and in a span of years. */
  load: (draft: Filters) => Promise<SurfaceRecords>;
  /** Meetings of two players: "7–11" is the head-to-head, not a record with a win rate. */
  meetings?: boolean;
}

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
  /** A second line: the filtered record or count. */
  detail?: string;
  yearMin: number;
  yearMax: number;
  /** Where the page starts, if not at everything; a list set to something else is marked. */
  defaults?: Filters;
  preview?: FilterPreview;
  /** The phone panel, for a page that also opens it from elsewhere. */
  panel?: { open: boolean; setOpen: (open: boolean) => void };
}

/** The first / last year of the range means "no bound", so the URL stays clean. */
const openBound = (year: number, edge: number): number | null => (year === edge ? null : year);

interface FieldProps {
  value: Filters;
  defaults?: Filters;
  onChange: (patch: Partial<Filters>) => void;
  yearMin: number;
  yearMax: number;
}

const LevelSelect = ({ value, defaults, onChange }: Pick<FieldProps, 'value' | 'defaults' | 'onChange'>) => (
  <Select
    label="Level"
    value={value.level}
    changed={value.level !== (defaults?.level ?? 'All')}
    options={LEVELS[value.tour].map(l => ({ value: l.value, label: l.value === 'All Tour' ? l.summary : l.label }))}
    onChange={level => onChange({ level })}
  />
);

function YearSelect({ which, value, defaults, onChange, yearMin, yearMax }: FieldProps & { which: 'from' | 'to' }) {
  const edge = which === 'from' ? yearMin : yearMax;
  return (
    <Select
      label={which === 'from' ? 'From' : 'To'}
      value={value[which] ?? edge}
      changed={value[which] !== (defaults?.[which] ?? null)}
      options={Array.from({ length: yearMax - yearMin + 1 }, (_, i) => ({ value: yearMax - i, label: yearMax - i }))}
      onChange={y => onChange({ [which]: openBound(Number(y), edge) })}
    />
  );
}

function FilterPanel({ value, defaults, onApply, onClear, onClose, preview, yearMin, yearMax }: {
  value: Filters; defaults?: Filters; onApply: (f: Filters) => void; onClear: () => void; onClose: () => void;
  preview?: FilterPreview; yearMin: number; yearMax: number;
}) {
  const [draft, setDraft] = useState(value);
  const patch = (p: Partial<Filters>) => setDraft(d => ({ ...d, ...p }));
  const records = useQuery({
    queryKey: ['filter-preview', preview?.key, draft.level, draft.from, draft.to],
    queryFn: () => preview!.load(draft),
    enabled: !!preview,
    placeholderData: keepPreviousData,
  }).data;
  const count = (s: SurfaceChoice) => (records?.[s]?.wins ?? 0) + (records?.[s]?.losses ?? 0);
  const n = count(draft.surface);
  const noun = preview?.meetings ? (n === 1 ? 'meeting' : 'meetings') : (n === 1 ? 'match' : 'matches');
  const words = (r: { wins: number; losses: number }) => {
    const { wl, pct } = record(r.wins, r.losses);
    return preview?.meetings ? wl : `${wl} · ${pct}`;
  };
  const fields = { value: draft, defaults, onChange: patch, yearMin, yearMax };
  return (
    <Sheet label="Filters" className="cv-panel" shade onClose={onClose}>
      <div className="cv-panel-head">
        <h2>Filters</h2>
        <button type="button" className="cv-icon-btn" aria-label="Close without changing" onClick={onClose}><CloseIcon /></button>
      </div>
      <fieldset>
        <legend className="cv-visually-hidden">Surface</legend>
        {CHOICES.map(s => {
          const none = !!records && !count(s);
          const r = records?.[s];
          return (
            <label key={s} className="cv-panel-surface">
              <input
                type="radio" name="cv-surface" checked={draft.surface === s} disabled={none && draft.surface !== s}
                onChange={() => patch({ surface: s })}
              />
              <span>{s === 'All' ? 'All surfaces' : <><SurfaceGlyph surface={s} /> {s}</>}</span>
              <small>{none ? 'no matches' : r ? words(r) : ''}</small>
            </label>
          );
        })}
      </fieldset>
      <div className="cv-panel-fields">
        <label><span aria-hidden="true">Level</span><LevelSelect {...fields} /></label>
        <label><span aria-hidden="true">From</span><YearSelect which="from" {...fields} /></label>
        <label><span aria-hidden="true">To</span><YearSelect which="to" {...fields} /></label>
      </div>
      <div className="cv-panel-foot">
        <button type="button" className="cv-btn" onClick={() => { onClear(); onClose(); }}>Clear</button>
        <button type="button" className="cv-btn cv-btn--primary" onClick={() => { onApply(draft); onClose(); }}>
          {records ? `Show ${fmtInt(n)} ${noun}` : 'Show results'}
        </button>
      </div>
    </Sheet>
  );
}

export default function FilterBar({
  value, onChange, onReset, active, showTour = false, summary, detail, yearMin, yearMax, defaults, preview, panel,
}: FilterBarProps) {
  const phone = useIsPhone();
  const [own, setOwn] = useState(false);
  const { open, setOpen } = panel ?? { open: own, setOpen: setOwn };
  const range = { defaults, yearMin, yearMax };
  const tourSwitch = showTour && (
    <div role="group" aria-label="Tour" className="cv-seg cv-seg--bold">
      {(['M', 'F'] as const).map(t => (
        <button key={t} type="button" aria-pressed={value.tour === t} onClick={() => onChange({ tour: t })}>{TOUR_LABEL[t]}</button>
      ))}
    </div>
  );

  if (phone) {
    const words = spellFilters(value, [yearMin, yearMax]);
    return (
      <div className="cv-filterbar">
        <div className="cv-filterbar-phone">
          {tourSwitch}
          <button type="button" className="cv-filter-open" aria-haspopup="dialog" aria-label={`Filters: ${words}`} onClick={() => setOpen(true)}>
            <span>{words}</span><Chevron />
          </button>
        </div>
        <p className={active && detail ? 'cv-filter-left' : 'cv-visually-hidden'} aria-live="polite">{detail ?? summary}</p>
        {open && (
          <FilterPanel
            value={value} onApply={onChange} onClear={onReset} onClose={() => setOpen(false)} preview={preview} {...range}
          />
        )}
      </div>
    );
  }

  return (
    <div className="cv-filterbar">
      <div className="cv-filterbar-controls">
        {tourSwitch}
        <div role="group" aria-label="Surface" className="cv-seg">
          {CHOICES.map(s => (
            <button key={s} type="button" aria-pressed={value.surface === s} onClick={() => onChange({ surface: s })}>
              {s === 'All' ? 'All surfaces' : <><SurfaceGlyph surface={s} />{s}</>}
            </button>
          ))}
        </div>
        <LevelSelect value={value} defaults={defaults} onChange={onChange} />
        <div className="cv-years">
          <YearSelect which="from" value={value} onChange={onChange} {...range} />
          <span aria-hidden="true">–</span>
          <YearSelect which="to" value={value} onChange={onChange} {...range} />
        </div>
        {active > 0 && <button type="button" className="cv-text-btn" onClick={onReset}>Clear filters</button>}
        <div className="cv-filter-summary" aria-live="polite">
          <strong>{summary}</strong>
          {detail && <div className="cv-muted">{detail}</div>}
        </div>
      </div>
    </div>
  );
}
