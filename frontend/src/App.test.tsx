import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { LocationProbe, memoryStorage } from './test/render';

vi.mock('./api/http', () => ({
  get: vi.fn(async (path: string) => {
    if (path === '/meta/stats') {
      return {
        total_matches: 1069410, total_matches_atp: 599831, total_matches_wta: 469579, year_min: 1910,
        year_max: 2026, total_upsets: 1, total_tournaments: 1, total_players: 38189, data_through: '2026-08-10',
      };
    }
    throw new Error(`unexpected ${path}`);
  }),
}));

function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App routes', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));

  it('redirects old player links to their slug address', async () => {
    renderApp('/player?p=Jannik%20Sinner&y0=2023');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/player/jannik-sinner?from=2023'));
  });

  it('shows freshness in the footer and the About page', async () => {
    renderApp('/about');
    expect(await screen.findByText('Data through 10 Aug 2026 · 1,069,410 matches · 1910–2026')).toBeInTheDocument();
    expect(await screen.findByText(/ATP 599,831 · WTA 469,579/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'About the data' })).toBeInTheDocument();
    expect(document.title).toBe('About the data — courtvision');
  });

  it('marks the current section in the nav', async () => {
    renderApp('/records');
    const links = await screen.findAllByRole('link', { name: 'Records' });
    expect(links[0]).toHaveAttribute('aria-current', 'page');
  });

  it('survives in-app navigation when scrollTo returns a Promise', async () => {
    // Current Chromium returns a Promise from window.scrollTo; ScrollToTop
    // once returned it from its effect, so React called it as a cleanup on
    // the next navigation and the whole app unmounted to a blank page.
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation((() => Promise.resolve()) as never);
    try {
      renderApp('/nowhere');
      await screen.findByRole('heading', { level: 1, name: 'There is no page here' });
      fireEvent.click(screen.getByRole('link', { name: 'About the data' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'About the data' })).toBeInTheDocument();
      expect(scrollTo).toHaveBeenCalledTimes(2);
    } finally {
      scrollTo.mockRestore();
    }
  });

  it('answers unknown addresses with a not-found page', async () => {
    renderApp('/nowhere');
    expect(await screen.findByRole('heading', { level: 1, name: 'There is no page here' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });
});
