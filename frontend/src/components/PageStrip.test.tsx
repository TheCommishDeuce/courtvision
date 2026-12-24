import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderAt } from '../test/render';
import PageStrip from './PageStrip';

const ITEMS = [{ id: 'one', label: 'First part' }, { id: 'two', label: 'Second part' }];

function setWidth(w: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  window.dispatchEvent(new Event('resize'));
}

describe('PageStrip', () => {
  afterEach(() => setWidth(1024));

  it('links the page’s sections and marks the current one', () => {
    renderAt(<PageStrip items={ITEMS} filter={{ summary: 'Clay', onOpen: () => undefined }} />);
    expect(screen.getByRole('link', { name: 'First part' })).toHaveAttribute('href', '#one');
    expect(screen.getByRole('link', { name: 'First part' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Second part' })).not.toHaveAttribute('aria-current');
    // The filter shows only once the strip has reached the top of the window.
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull();
  });

  it('folds into a menu on phones, which closes with Escape or a choice', () => {
    setWidth(390);
    renderAt(<PageStrip items={ITEMS} />);
    expect(screen.queryByRole('link')).toBeNull();
    const toggle = screen.getByRole('button', { name: /On this page First part/ });
    fireEvent.click(toggle);
    fireEvent.keyDown(screen.getByRole('link', { name: 'Second part' }), { key: 'Escape' });
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('link', { name: 'Second part' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
