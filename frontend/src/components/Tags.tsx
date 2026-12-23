/** Small inline marks shared by every screen. */
import { Link } from 'react-router-dom';
import { asSurface } from '../lib/surface';
import { playerPath, tournamentPath } from '../lib/slug';
import { Glyph } from './Icons';

/** Glyph + name: surfaces are never told apart by colour alone. */
export function SurfaceTag({ surface }: { surface: string | null | undefined }) {
  if (!surface) return null;
  const known = asSurface(surface);
  return (
    <span className="cv-surface">
      {known && <><Glyph surface={known} />{' '}</>}
      {known ?? surface}
    </span>
  );
}

export function PlayerLink({ name, className = '' }: { name: string; className?: string }) {
  return <Link to={playerPath(name)} className={`cv-n ${className}`.trim()}>{name}</Link>;
}

export function EventLink({ name, year, tour, className = '' }: {
  name: string | null | undefined; year: number | null | undefined; tour?: string | null; className?: string;
}) {
  if (!name) return <span className={className}>—</span>;
  if (!year) return <span className={className}>{name}</span>;
  return <Link to={tournamentPath(name, year, tour)} className={`cv-n ${className}`.trim()}>{name}</Link>;
}
