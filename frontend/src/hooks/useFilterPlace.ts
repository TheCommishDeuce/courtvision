import { useRef, useState } from 'react';
import { useIsPhone } from './useViewport';

/** The filters' place on a page, and the way back to them from further down: the panel on phones, the line itself elsewhere. */
export function useFilterPlace() {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const toFilters = () => {
    if (phone) return setOpen(true);
    bar.current?.scrollIntoView?.({ block: 'start' });
    bar.current?.querySelector('button')?.focus({ preventScroll: true });
  };
  return { bar, panel: { open, setOpen }, toFilters };
}
