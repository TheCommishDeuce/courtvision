import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, get } from '../../api/http';
import labRaw from '../../../../docs/design-brief/samples/lab.json?raw';
import { labExample } from '../../lab/examples';
import { LocationProbe, memoryStorage } from '../../test/render';
import LabPage from './LabPage';

vi.mock('../../api/http', () => ({ get: vi.fn(), api: { post: vi.fn() } }));

const LAB = JSON.parse(labRaw);
const resultFor = (sql: string) =>
  LAB.examples.find((e: { id: string }) => labExample(e.id)?.sql === sql.trim())?.result
  ?? { columns: ['x'], rows: [[1]], row_count: 1, truncated: false, limit: 1000, elapsed_ms: 3 };

function mockApi({ fail = false } = {}) {
  vi.mocked(get).mockImplementation(async (path: string) => {
    if (path === '/query/schema') return LAB.schema.response;
    if (path === '/meta/stats') return { data_through: '2026-08-10' };
    throw new Error(`unexpected ${path}`);
  });
  vi.mocked(api.post).mockImplementation(async (_path: string, body?: unknown) => {
    if (fail) throw Object.assign(new Error('400'), { response: { status: 400, data: LAB.error_example.body } });
    return { data: resultFor((body as { sql: string }).sql) };
  });
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/lab" element={<><LabPage /><LocationProbe /></>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const editor = () => screen.getByLabelText('SQL') as HTMLTextAreaElement;

const question = () => screen.getByLabelText('Question') as HTMLSelectElement;

function setWidth(w: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  window.dispatchEvent(new Event('resize'));
}

describe('LabPage', () => {
  afterEach(() => setWidth(1024));
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.mocked(get).mockReset();
    vi.mocked(api.post).mockReset();
  });

  it('loads and runs the default example, linking player names', async () => {
    mockApi();
    renderAt('/lab');
    expect(editor().value).toContain('loser_rank = 1');
    expect(await screen.findByText('89 rows')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Mirra Andreeva' })[0]).toHaveAttribute('href', '/player/mirra-andreeva');
    expect(question().selectedOptions[0].text).toMatch(/teenagers have beaten/);
    // The default load doesn't write the URL.
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/lab$/);
  });

  it('opens an example from the URL and records picks in it', async () => {
    mockApi();
    renderAt('/lab?example=bagel-finals');
    expect(editor().value).toContain("'6-0'");
    await screen.findByText(/rows$/, { selector: 'strong' });
    fireEvent.change(question(), { target: { value: 'most-tiebreaks' } });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/lab?example=most-tiebreaks'));
    expect(screen.getByText('2 of 6')).toBeInTheDocument();
  });

  it('steps through the questions, round the ends', async () => {
    mockApi();
    renderAt('/lab?example=bagel-finals');
    expect(screen.getByText('6 of 6')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
    expect(question().value).toBe('slam-final-comebacks');
    fireEvent.click(screen.getByRole('button', { name: 'Previous question' }));
    expect(question().value).toBe('bagel-finals');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/lab?example=bagel-finals'));
  });

  it('links events to the right tour’s edition', async () => {
    mockApi();
    vi.mocked(api.post).mockResolvedValue({ data: {
      columns: ['date', 'tournament', 'tour', 'score'], rows: [['2025-05-26', 'Roland Garros', 'F', '7-6(6) 6-3']],
      row_count: 1, truncated: false, limit: 1000, elapsed_ms: 3,
    } });
    renderAt('/lab');
    expect(await screen.findByRole('link', { name: 'Roland Garros' })).toHaveAttribute('href', '/tournament/roland-garros/2025?tour=F');
  });

  it('takes the tour from the SQL when the result has no tour column', async () => {
    mockApi();
    vi.mocked(api.post).mockResolvedValue({ data: {
      columns: ['year', 'tournament'], rows: [[2024, 'Miami']], row_count: 1, truncated: false, limit: 1000, elapsed_ms: 3,
    } });
    renderAt(`/lab?sql=${encodeURIComponent("SELECT year, tournament FROM matches_main WHERE tour = 'F'")}`);
    expect(await screen.findByRole('link', { name: 'Miami' })).toHaveAttribute('href', '/tournament/miami/2024?tour=F');
    expect(question().selectedOptions[0].text).toBe('Your own query');
  });

  it('puts the answer before the SQL on phones, with the builder folded', async () => {
    mockApi();
    setWidth(390);
    renderAt('/lab');
    const rows = await screen.findByText('89 rows');
    expect(rows.compareDocumentPosition(editor()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Build a query').closest('details')).not.toHaveAttribute('open');
    expect(screen.queryByRole('button', { name: 'Next question' })).toBeNull();
  });

  it('runs custom SQL from the URL and with ⌘/Ctrl+Enter', async () => {
    mockApi();
    renderAt(`/lab?sql=${encodeURIComponent('SELECT 1 AS x')}`);
    expect(await screen.findByText('1 row')).toBeInTheDocument();
    fireEvent.change(editor(), { target: { value: 'SELECT 2 AS x' } });
    fireEvent.keyDown(editor(), { key: 'Enter', metaKey: true });
    await waitFor(() => expect(api.post).toHaveBeenLastCalledWith('/query', { sql: 'SELECT 2 AS x', limit: undefined }));
    expect(screen.getByTestId('location')).toHaveTextContent('sql=SELECT+2+AS+x');
  });

  it('refuses non-SELECT statements before calling the server', async () => {
    mockApi();
    renderAt(`/lab?sql=${encodeURIComponent('SELECT 1 AS x')}`);
    await screen.findByText('1 row');
    vi.mocked(api.post).mockClear();
    fireEvent.change(editor(), { target: { value: 'DROP TABLE players' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(await screen.findByText('Only a single read-only SELECT or WITH query can run in the Lab.')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('shows the database’s message verbatim', async () => {
    mockApi({ fail: true });
    renderAt(`/lab?sql=${encodeURIComponent('SELECT nope FROM matches_main')}`);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Binder Error: Referenced column "nope" not found');
  });

  it('writes SQL from the builder and inserts schema columns at the cursor', async () => {
    mockApi();
    renderAt('/lab');
    fireEvent.change(screen.getByLabelText('Player name'), { target: { value: 'Iga Swiatek' } });
    fireEvent.change(screen.getByLabelText('Tour'), { target: { value: 'F' } });
    fireEvent.click(screen.getByRole('button', { name: 'Write the SQL' }));
    expect(editor().value).toContain("player_name = 'Iga Swiatek'");
    expect(editor().value).toContain("tour = 'F'");

    fireEvent.change(editor(), { target: { value: 'SELECT  FROM players' } });
    editor().setSelectionRange(7, 7);
    const schema = screen.getByRole('complementary', { name: 'Query builder and schema' });
    await within(schema).findByText('Schema');
    fireEvent.click(within(schema).getAllByRole('button', { name: /^Insert name:/, hidden: true })[0]);
    expect(editor().value).toBe('SELECT name FROM players');
  });

  it('sorts results by a column', async () => {
    mockApi();
    renderAt('/lab?example=most-aces-match');
    await screen.findByText(/rows$/, { selector: 'strong' });
    const aces = screen.getByRole('columnheader', { name: /aces/ });
    fireEvent.click(within(aces).getByRole('button'));
    expect(aces).toHaveAttribute('aria-sort', 'descending');
  });
});
