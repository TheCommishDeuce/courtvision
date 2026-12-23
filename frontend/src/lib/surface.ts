/**
 * Surfaces, and the colour field a page opens on. A surface is always drawn
 * with its glyph and its name, never colour alone.
 */
export const SURFACES = ['Hard', 'Clay', 'Grass', 'Carpet'] as const;
export type Surface = (typeof SURFACES)[number];

export type FieldName = 'house' | 'hard' | 'clay' | 'grass' | 'carpet';

export const isSurface = (s: string | null | undefined): s is Surface =>
  !!s && (SURFACES as readonly string[]).includes(s);

/** The data holds a few lower-case spellings ("clay"); anything else is not one of the four. */
export function asSurface(s: string | null | undefined): Surface | null {
  if (!s) return null;
  const name = s[0].toUpperCase() + s.slice(1).toLowerCase();
  return isSurface(name) ? name : null;
}

export const fieldOf = (s: string | null | undefined): FieldName =>
  (asSurface(s)?.toLowerCase() as FieldName | undefined) ?? 'house';

export interface SurfaceRecord {
  surface: string | null;
  wins: number;
  total: number;
}

/** A best surface needs this many matches on it. */
export const BEST_SURFACE_MIN = 50;

/** The surface with the highest win rate among those with enough matches; null when none qualifies. */
export function bestSurface(rows: readonly SurfaceRecord[]): (SurfaceRecord & { surface: Surface }) | null {
  let best: (SurfaceRecord & { surface: Surface }) | null = null;
  for (const r of rows) {
    if (!isSurface(r.surface) || r.total < BEST_SURFACE_MIN) continue;
    if (!best || r.wins / r.total > best.wins / best.total) best = { ...r, surface: r.surface };
  }
  return best;
}

/** The surface with the most rows; null when there are none or the top two are level. */
export function mostCommonSurface(surfaces: readonly (string | null | undefined)[]): Surface | null {
  const count = new Map<Surface, number>();
  for (const s of surfaces) {
    const name = asSurface(s);
    if (name) count.set(name, (count.get(name) ?? 0) + 1);
  }
  const [first, second] = [...count].sort((a, b) => b[1] - a[1]);
  return first && first[1] !== second?.[1] ? first[0] : null;
}
