import { useLayoutEffect } from 'react';
import type { FieldName } from '../lib/surface';

/** The browser's own bars take the header's tone. */
export function syncBrowserColour(): void {
  const colour = getComputedStyle(document.documentElement).getPropertyValue('--surround').trim();
  if (colour) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colour);
}

function paint(field: FieldName): void {
  document.documentElement.dataset.field = field;
  syncBrowserColour();
}

/**
 * Open this page on a colour field; header, strip and footer follow it. A
 * page that never calls this is on the house field. Layout effects, so the
 * page that leaves resets the field before the one that arrives sets it.
 */
export function usePageField(field: FieldName): void {
  useLayoutEffect(() => {
    paint(field);
    return () => paint('house');
  }, [field]);
}
