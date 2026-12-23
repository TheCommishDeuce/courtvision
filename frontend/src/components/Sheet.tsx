/**
 * A dialog over the page on small screens (search, menu, filters). It holds
 * the focus, closes with Escape, stops the page behind from scrolling, and
 * gives the focus back to whatever opened it.
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

export default function Sheet({ label, className, onClose, shade = false, children }: {
  label: string; className: string; onClose: () => void;
  /** Dim the page behind; for a sheet that does not cover it. */
  shade?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <>
      {shade && <div className="cv-sheet-shade" onClick={onClose} />}
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`cv-sheet ${className}`} onKeyDown={onKeyDown}>
        {children}
      </div>
    </>,
    document.body,
  );
}
