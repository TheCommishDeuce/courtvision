/** Small inline marks shared by every screen. */
import { tourLabel } from '../lib/format';
import { isSurface, SURFACE_STYLE } from '../lib/surface';

export function TourTag({ tour }: { tour: string | null | undefined }) {
  const label = tourLabel(tour);
  return label ? <span className="cv-tour-tag">{label}</span> : null;
}

/** The surface's mark alone; its name must be in reach (beside it, or in a key). */
export function SurfaceGlyph({ surface }: { surface: string | null | undefined }) {
  if (!isSurface(surface)) return null;
  const { glyph, color } = SURFACE_STYLE[surface];
  return <span aria-hidden="true" className="cv-glyph" style={{ color }}>{glyph}</span>;
}

/** Glyph + label: surfaces are never told apart by colour alone. */
export function SurfaceTag({ surface, short = false }: { surface: string | null | undefined; short?: boolean }) {
  if (!surface) return null;
  return (
    <span className="cv-surface">
      <SurfaceGlyph surface={surface} />
      {short ? surface.slice(0, 5) : surface}
    </span>
  );
}

export function ResultChip({ result }: { result: 'W' | 'L' }) {
  return (
    <span className={`cv-result cv-result--${result}`} aria-label={result === 'W' ? 'Won' : 'Lost'}>
      {result}
    </span>
  );
}

export function UpsetTag() {
  return <span className="cv-upset-tag" title="Upset: the winner’s rank number was at least double the loser’s, and 20 or more higher">UPSET</span>;
}
