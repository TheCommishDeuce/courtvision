/**
 * Links to the page's sections, at the top of the window while the page
 * scrolls, with the active filter beside them. On phones the links fold into
 * one "On this page" button that names the section in view.
 */
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useIsPhone } from '../hooks/useViewport';
import { Chevron } from './Icons';

export interface StripItem {
  id: string;
  label: string;
}

/** A section counts as reached once its top is this close to the window's. */
const REACHED = 130;

/** The section in view, and whether the strip has reached the top of the window. */
function useScrollPlace(strip: React.RefObject<HTMLElement | null>, ids: string) {
  const [place, setPlace] = useState({ current: ids.split(' ')[0], stuck: false });
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const all = ids.split(' ');
      const scrolled = window.scrollY > 0;
      let current = all[0];
      if (scrolled) {
        for (const id of all) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top <= REACHED) current = id;
        }
        // The last section can be too short to reach the top.
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = all[all.length - 1];
      }
      const stuck = scrolled && (strip.current?.getBoundingClientRect().top ?? 1) <= 0;
      setPlace(p => (p.current === current && p.stuck === stuck ? p : { current, stuck }));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [strip, ids]);
  return place;
}

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export default function PageStrip({ items, filter }: {
  items: StripItem[];
  /** The active filter in words, and how to get to the filters from further down the page. */
  filter?: { summary: string; onOpen: () => void };
}) {
  const phone = useIsPhone();
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const { current, stuck } = useScrollPlace(ref, items.map(i => i.id).join(' '));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Scrolls without touching the URL, which holds the filters, or the back button.
  const go = (e: MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    setOpen(false);
    const el = document.getElementById(id);
    el?.scrollIntoView?.({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  };
  const links = items.map(i => (
    <a key={i.id} href={`#${i.id}`} aria-current={i.id === current ? 'true' : undefined} onClick={e => go(e, i.id)}>{i.label}</a>
  ));

  return (
    <nav
      ref={ref}
      className="cv-strip"
      aria-label="On this page"
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
    >
      <div className="cv-strip-row">
        {phone ? (
          <button type="button" className="cv-strip-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            <span><span className="cv-muted">On this page</span> <b>{items.find(i => i.id === current)?.label}</b></span>
            <Chevron />
          </button>
        ) : <div className="cv-strip-links">{links}</div>}
        {filter && stuck && (
          <div className="cv-strip-filter">
            {!phone && <span>{filter.summary}</span>}
            <button type="button" onClick={filter.onOpen}>Filters</button>
          </div>
        )}
      </div>
      {phone && open && <div className="cv-strip-menu">{links}</div>}
    </nav>
  );
}
