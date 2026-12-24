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

  it('shows Clear only when something is active, and the tour toggle only on request', () => {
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

  describe('on phones', () => {
    const load = vi.fn(async () => ({
      All: { wins: 9, losses: 1 }, Hard: { wins: 6, losses: 1 }, Clay: { wins: 3, losses: 0 },
    }));
    const panel = () => screen.getByRole('dialog', { name: 'Filters' });

    it('says the filter in words on one button and keeps the tour switch beside it', () => {
      setWidth(390);
      const onChange = vi.fn();
      renderAt(<FilterBar {...base} value={{ ...value, surface: 'Clay', from: 2023 }} onChange={onChange} active={2} showTour detail="3 matches" />);
      expect(screen.getByRole('button', { name: 'Filters: Clay, all levels, 2023–2026' })).toBeInTheDocument();
      expect(screen.getByText('3 matches')).toBeVisible();
      expect(screen.queryByLabelText('Level')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'ATP' }));
      expect(onChange).toHaveBeenCalledWith({ tour: 'M' });
    });

    it('shows what each surface would leave, and applies the choices together', async () => {
      setWidth(390);
      const onChange = vi.fn();
      renderAt(<FilterBar {...base} onChange={onChange} active={0} preview={{ key: 'x', load }} />);
      fireEvent.click(screen.getByRole('button', { name: /^Filters:/ }));
      expect(await within(panel()).findByRole('button', { name: 'Show 10 matches' })).toBeInTheDocument();
      expect(within(panel()).getByText('6–1 · 85.7%')).toBeInTheDocument();
      expect(within(panel()).getByRole('radio', { name: /Grass/ })).toBeDisabled();

      fireEvent.click(within(panel()).getByRole('radio', { name: /Clay/ }));
      fireEvent.change(within(panel()).getByLabelText('From'), { target: { value: '2020' } });
      expect(onChange).not.toHaveBeenCalled();
      expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ surface: 'Clay', from: 2020 }));
      fireEvent.click(await within(panel()).findByRole('button', { name: 'Show 3 matches' }));
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ surface: 'Clay', from: 2020 }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('speaks of meetings for a pair of players', async () => {
      setWidth(390);
      const load = vi.fn(async () => ({ All: { wins: 7, losses: 11 }, Clay: { wins: 2, losses: 4 }, Grass: { wins: 1, losses: 0 } }));
      renderAt(<FilterBar {...base} onChange={vi.fn()} active={0} preview={{ key: 'pair', load, meetings: true }} />);
      fireEvent.click(screen.getByRole('button', { name: /^Filters:/ }));
      expect(await within(panel()).findByRole('button', { name: 'Show 18 meetings' })).toBeInTheDocument();
      expect(within(panel()).getByText('2–4')).toBeInTheDocument();
      fireEvent.click(within(panel()).getByRole('radio', { name: /Grass/ }));
      expect(within(panel()).getByRole('button', { name: 'Show 1 meeting' })).toBeInTheDocument();
    });

    it('closes without changing anything, and clears', () => {
      setWidth(390);
      const onChange = vi.fn();
      const onReset = vi.fn();
      renderAt(<FilterBar {...base} onChange={onChange} onReset={onReset} active={1} />);
      const open = screen.getByRole('button', { name: /^Filters:/ });
      fireEvent.click(open);
      fireEvent.click(within(panel()).getByRole('radio', { name: /Clay/ }));
      fireEvent.keyDown(panel(), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.click(open);
      expect(within(panel()).getByRole('radio', { name: 'All surfaces' })).toBeChecked();
      fireEvent.click(within(panel()).getByRole('button', { name: 'Clear' }));
      expect(onReset).toHaveBeenCalled();
    });
  });
});
