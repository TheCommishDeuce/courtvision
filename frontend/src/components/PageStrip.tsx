/** The sticky line under a page's field: whose page this is, and its sections. */
import { useEffect, useState } from 'react';
import { useIsPhone } from '../hooks/useViewport';
import { Chevron } from './Icons';

export interface StripItem {
  id: string;
  label: string;
  /** On phones, when the strip is `inline`. */
  short?: string;
}

/** The section the reader is in: the last one whose top has passed under the strip. */
function useCurrentSection(ids: string): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      let found: string | null = null;
      for (const id of ids.split(' ')) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 120) found = id;
      }
      setCurrent(found);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [ids]);
  return current;
}

/** `inline`: few enough sections to show as links on phones too. */
export default function PageStrip({ name, items, inline = false }: { name: string; items: StripItem[]; inline?: boolean }) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const current = useCurrentSection(items.map(i => i.id).join(' ')) ?? items[0]?.id;
  const link = (i: StripItem) => (
    <a key={i.id} href={`#${i.id}`} aria-current={i.id === current ? 'true' : undefined} onClick={() => setOpen(false)}>
      {phone && inline ? i.short ?? i.label : i.label}
    </a>
  );

  return (
    <nav
      className="cv-strip on-field"
      aria-label="On this page"
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
    >
      {phone && !inline ? (
        <div className="cv-wrap">
          <button type="button" className="cv-btn cv-strip-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            On this page <span className="cv-chev"><Chevron /></span>
          </button>
          {open && <ul className="cv-strip-menu">{items.map(i => <li key={i.id}>{link(i)}</li>)}</ul>}
        </div>
      ) : (
        <div className="cv-wrap cv-strip-row">
          <b>{name}</b>
          <div className="cv-strip-links">{items.map(link)}</div>
        </div>
      )}
    </nav>
  );
}
