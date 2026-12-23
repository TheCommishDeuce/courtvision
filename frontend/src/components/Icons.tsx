/** Every drawn mark on the site. The four surface shapes are used for nothing else. */
import type { ReactNode } from 'react';
import type { Surface } from '../lib/surface';

const GLYPH: Record<Surface, ReactNode> = {
  Hard: <rect width="11" height="11" />,
  Clay: <circle cx="5.5" cy="5.5" r="5.5" />,
  Grass: <path d="M5.5 0L11 11H0z" />,
  Carpet: <path d="M5.5 0L11 5.5 5.5 11 0 5.5z" />,
};

export function Glyph({ surface, size = 11 }: { surface: Surface; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 11 11" aria-hidden="true" className={`cv-glyph cv-glyph--${surface.toLowerCase()}`}>
      {GLYPH[surface]}
    </svg>
  );
}

function Stroke({ w, h, stroke = 2.2, children }: { w: number; h: number; stroke?: number; children: ReactNode }) {
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" stroke="currentColor" strokeWidth={stroke} aria-hidden="true" className="cv-icon">
      {children}
    </svg>
  );
}

export const Chevron = () => <Stroke w={13} h={9}><path d="M1 1.5l5.5 5.5L12 1.5" /></Stroke>;

export const Arrow = ({ back = false }: { back?: boolean }) => (
  <Stroke w={9} h={13}><path d={back ? 'M7.5 1L2 6.5 7.5 12' : 'M1.5 1L7 6.5 1.5 12'} /></Stroke>
);

export const Magnifier = () => (
  <Stroke w={18} h={18} stroke={2.4}><circle cx="7.5" cy="7.5" r="5.8" /><path d="M12 12l5 5" /></Stroke>
);

export const SwapIcon = () => (
  <Stroke w={20} h={16}><path d="M1 4.5h17M14 1l4 3.5L14 8M19 11.5H2M6 8l-4 3.5L6 15" /></Stroke>
);

export const CloseIcon = () => <Stroke w={17} h={17} stroke={2.6}><path d="M2 2l13 13M15 2L2 15" /></Stroke>;

export const MenuIcon = () => (
  <svg width="22" height="14" viewBox="0 0 22 14" fill="currentColor" aria-hidden="true" className="cv-icon">
    <path d="M0 0h22v3H0zM0 11h22v3H0z" />
  </svg>
);

export const ThemeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="cv-icon">
    <rect x="1.2" y="1.2" width="15.6" height="15.6" fill="none" stroke="currentColor" strokeWidth="2.4" />
    <path d="M9 1h8v16H9z" fill="currentColor" />
  </svg>
);

/** A title. Used beside or instead of the word "champion". */
export const Cup = ({ size = 15 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" fill="currentColor" aria-hidden="true" className="cv-cup">
    <path d="M3 0h8v1.5h3V4c0 2-1.4 3.2-3.2 3.4C10.2 8.6 9.2 9.4 8 9.6V12h2.5v2h-7v-2H6V9.6C4.8 9.4 3.8 8.6 3.2 7.4 1.4 7.2 0 6 0 4V1.5h3zM3 3H1.4v1c0 .9.6 1.6 1.6 1.8zm8 0v2.8c1-.2 1.6-.9 1.6-1.8V3z" />
  </svg>
);
