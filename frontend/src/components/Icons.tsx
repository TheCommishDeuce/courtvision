/** The few drawn marks: thin strokes in the text colour. Surfaces have their own glyphs (lib/surface). */
import type { ReactNode } from 'react';

function Stroke({ size, box, width, className = 'cv-icon', children }: {
  size: number; box: number; width: number; className?: string; children: ReactNode;
}) {
  return (
    <svg
      width={size} height={size} viewBox={`0 0 ${box} ${box}`} className={className} aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** Turns over inside a button with aria-expanded="true" (styles.css). */
export const Chevron = () => <Stroke size={12} box={12} width={1.6} className="cv-chev"><path d="M2 4.2 6 8.2 10 4.2" /></Stroke>;

export const CloseIcon = () => <Stroke size={18} box={18} width={1.7}><path d="M4 4l10 10M14 4 4 14" /></Stroke>;

export const MenuIcon = () => <Stroke size={22} box={22} width={1.7}><path d="M3 6h16M3 11h16M3 16h16" /></Stroke>;

/** A title won. */
export const Cup = () => (
  <Stroke size={14} box={16} width={1.4} className="cv-cup">
    <path d="M4.5 2h7v4.2a3.5 3.5 0 0 1-7 0zM4.5 3.2H2.3c0 2.2.9 3.4 2.6 3.6M11.5 3.2h2.2c0 2.2-.9 3.4-2.6 3.6M8 9.7V12M5.4 13.4h5.2" />
  </Stroke>
);
