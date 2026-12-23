import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Filters } from '../lib/filters';
import { renderAt } from '../test/render';
import FilterBar from './FilterBar';

const value: Filters = { tour: 'F', surface: 'All', level: 'All', from: null, to: null };
const base = { value, onReset: () => undefined, summary: 'Whole career', yearMin: 2015, yearMax: 2026 };

function setWidth(w: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  window.dispatchEvent(new Event('resize'));
}

describe('FilterBar', () => {
  afterEach(() => setWidth(1024));

  it('reports changes as patches and treats the range ends as open', () => {
    const onChange = vi.fn();
    renderAt(<FilterBar {...base} onChange={onChange} active={0} />);
    fireEvent.click(screen.getByRole('button', { name: /Clay/ }));
    expect(onChange).toHaveBeenLastCalledWith({ surface: 'Clay' });

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020' } });
    expect(onChange).toHaveBeenLastCalledWith({ from: 2020 });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026' } });
    expect(onChange).toHaveBeenLastCalledWith({ to: null });
  });

  it('lists the tour’s own levels', () => {
    renderAt(<FilterBar {...base} onChange={() => undefined} active={0} />);
    const options = [...(screen.getByLabelText('Level') as HTMLSelectElement).options].map(o => o.text);
    expect(options).toContain('WTA 1000');
    expect(options).not.toContain('ATP 250 / 500');
  });

  it('offers to clear only when something is active, and the tour toggle only on request', () => {
    const { unmount } = renderAt(<FilterBar {...base} onChange={() => undefined} active={0} />);
    expect(screen.queryByText('Clear filters')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ATP' })).toBeNull();
    unmount();

    const onReset = vi.fn();
    renderAt(<FilterBar {...base} onChange={() => undefined} onReset={onReset} active={2} showTour />);
    fireEvent.click(screen.getByText('Clear filters'));
    expect(onReset).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'WTA' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('collapses behind one button on phones, whose sheet applies all choices together', () => {
    setWidth(390);
    const onChange = vi.fn();
    renderAt(<FilterBar {...base} onChange={onChange} active={2} showTour summary="Clay · 2023–2026" />);
    expect(screen.queryByLabelText('Level')).toBeNull();
    // The tour is not one of the sheet's choices: it stays in view.
    fireEvent.click(screen.getByRole('button', { name: 'ATP' }));
    expect(onChange).toHaveBeenLastCalledWith({ tour: 'M' });
    onChange.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Filters: Clay · 2023–2026' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
    fireEvent.click(sheet.getByRole('radio', { name: 'Grass' }));
    fireEvent.change(sheet.getByLabelText('From', { selector: 'select' }), { target: { value: '2020' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(sheet.getByRole('button', { name: 'Show results' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ surface: 'Grass', from: 2020 }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('counts what the sheet’s choices leave, and can be left without changing anything', async () => {
    setWidth(390);
    const onChange = vi.fn();
    const of = vi.fn(async (f: Filters) => (f.surface === 'Clay' ? 1204 : 9000));
    renderAt(<FilterBar {...base} onChange={onChange} active={0} count={{ key: 'x', of }} surfaceNotes={{ Clay: '1,204 matches', Carpet: null }} />);
    fireEvent.click(screen.getByRole('button', { name: /^Filters:/ }));
    expect(screen.getByRole('radio', { name: /Carpet/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /Clay/ }));
    expect(await screen.findByRole('button', { name: 'Show 1,204 matches' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
