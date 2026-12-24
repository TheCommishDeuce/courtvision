/** The browser's own list, in a box with a clear arrow. */
import { Chevron } from './Icons';

export default function Select<V extends string | number>({ label, value, options, onChange, changed = false, className = '' }: {
  /** For assistive tech; leave it out inside a <label>. */
  label?: string;
  value: V | '';
  options: readonly { value: V | ''; label: string | number }[];
  onChange: (value: string) => void;
  /** Set to something other than the page's default. */
  changed?: boolean;
  className?: string;
}) {
  return (
    <span className={`cv-pick ${className}`}>
      <select aria-label={label} value={value} data-changed={changed || undefined} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Chevron />
    </span>
  );
}
