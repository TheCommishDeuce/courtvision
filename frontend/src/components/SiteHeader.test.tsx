import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as directory from '../api/directory';
import type { DirectoryPlayer, Suggestions } from '../api/directory';
import { fillSearch } from '../lib/searchBus';
import { memoryStorage, renderAt } from '../test/render';
import SiteHeader from './SiteHeader';

const player = (name: string): DirectoryPlayer => ({
  name, slug: name.toLowerCase().replace(/ /g, '-'), tour: 'M', country: 'ITA', first_year: 2018, last_year: 2026, career_high: 1, matches: 500,
});
const empty: Suggestions = { query: '', matchup: null, tournament_years: [], players: [], tournaments: [] };
const width = window.innerWidth;

describe('SiteHeader search sheet on phones', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('localStorage', memoryStorage());
    window.innerWidth = 390;
  });
  afterEach(() => {
    window.innerWidth = width;
  });

  it('closes when a result is chosen, and lets the page scroll again', async () => {
    vi.spyOn(directory, 'fetchSuggestions').mockResolvedValue({ ...empty, players: [player('Jannik Sinner')] });
    renderAt(<SiteHeader />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sinner' } });
    fireEvent.mouseDown(await screen.findByText('Jannik Sinner'));

    expect(screen.getByTestId('location')).toHaveTextContent('/player/jannik-sinner');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes after “Compare with…” opens a matchup', async () => {
    vi.spyOn(directory, 'fetchSuggestions').mockResolvedValue({
      ...empty, matchup: { tour: 'M', a: player('Jannik Sinner'), b: player('Carlos Alcaraz') },
    });
    renderAt(<SiteHeader />, '/player/jannik-sinner');
    act(() => fillSearch('header', 'Jannik Sinner vs '));
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Jannik Sinner vs Alcaraz' } });
    await screen.findByText('Sinner vs Alcaraz');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByTestId('location')).toHaveTextContent('/versus/jannik-sinner/carlos-alcaraz');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes when the Lab link is followed', async () => {
    vi.spyOn(directory, 'fetchSuggestions').mockResolvedValue(empty);
    renderAt(<SiteHeader />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzzz' } });
    fireEvent.click(await screen.findByText('try asking the Lab'));

    expect(screen.getByTestId('location')).toHaveTextContent('/lab');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('SiteHeader menu on phones', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    window.innerWidth = 390;
  });
  afterEach(() => {
    window.innerWidth = width;
  });

  it('lists every page, holds the theme setting, and closes on a choice', () => {
    renderAt(<SiteHeader />, '/records');
    expect(screen.queryByRole('link', { name: 'Matchup' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(menu).getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/', '/versus', '/records', '/tournament', '/lab', '/about']);
    expect(within(menu).getByRole('link', { name: 'Records' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(within(menu).getByRole('button', { name: 'Dark' }));
    expect(within(menu).getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(menu).getByRole('link', { name: 'Matchup' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/versus');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
