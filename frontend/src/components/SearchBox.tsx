/**
 * Global search. One component, three uses:
 * - kind 'all': header, phone sheet and Home hero; picking navigates.
 * - kind 'players' + tour + exclude + onPick: the Matchup pair picker.
 * - kind 'tournaments': the Tournament browse screen.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchSuggestions } from '../api/directory';
import { useDebounced } from '../hooks/useDebounced';
import type { Tour } from '../lib/filters';
import { onSearchFill } from '../lib/searchBus';
import { asSurface } from '../lib/surface';
import { Arrow, Glyph, Magnifier } from './Icons';
import { groupSuggestions, readRecent, rememberRecent, type SearchGroup, type SearchItem, type SearchKind } from './searchItems';

export interface SearchBoxProps {
  kind?: SearchKind;
  tour?: Tour;
  exclude?: string;
  /** Take the picked item instead of navigating to it. */
  onPick?: (item: SearchItem) => void;
  placeholder?: string;
  /** This instance owns the `/` shortcut. Only one per page should. */
  slashFocus?: boolean;
  autoFocus?: boolean;
  initialQuery?: string;
  /** Fill `initialQuery` in without opening its results. */
  startClosed?: boolean;
  /** Listen for fillSearch(channel, q). */
  channel?: string;
  /** A result (or the Lab link) was opened; the phone sheet closes itself here. */
  onNavigate?: () => void;
  label?: string;
  /** Where it stands: on the ground, in the header, in Home's field, or in the sheet. */
  look?: 'box' | 'header' | 'hero' | 'sheet';
  /** Shown beside the field in the sheet: its close button. */
  trailing?: ReactNode;
}

const isTyping = (el: Element | null) => !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);

export default function SearchBox({
  kind = 'all', tour, exclude, onPick, placeholder = 'Search players, tournaments, matchups',
  slashFocus = false, autoFocus = false, initialQuery = '', startClosed = false, channel, onNavigate,
  label = 'Search players and tournaments', look = 'box', trailing,
}: SearchBoxProps) {
  const [q, setQ] = useState(initialQuery);
  const [open, setOpen] = useState(!!initialQuery && !startClosed);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const listId = useId();

  const trimmed = q.trim();
  const settled = useDebounced(trimmed, 120);
  const query = useQuery({
    queryKey: ['suggest', settled, kind, tour, exclude],
    queryFn: () => fetchSuggestions({ q: settled, kind, tour, exclude, limit: 10 }),
    enabled: settled.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
  });

  const groups: SearchGroup[] = useMemo(() => {
    if (!trimmed) {
      const recent = onPick ? [] : readRecent();
      return recent.length ? [{ title: 'Recent searches', items: recent }] : [];
    }
    return query.data && settled ? groupSuggestions(query.data, kind) : [];
    // readRecent is read when the list opens; `open` re-evaluates it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmed, query.data, settled, kind, onPick, open]);

  const flat = useMemo(() => groups.flatMap(g => g.items), [groups]);
  const waiting = !!trimmed && (settled !== trimmed || query.isFetching) && !flat.length;

  const focusWith = useCallback((text: string) => {
    setQ(text);
    setOpen(true);
    setActive(0);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(text.length, text.length);
      }
    });
  }, []);

  useEffect(() => {
    if (autoFocus) requestAnimationFrame(() => inputRef.current?.focus());
  }, [autoFocus]);

  useEffect(() => {
    if (!slashFocus) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !isTyping(document.activeElement)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slashFocus]);

  useEffect(() => {
    if (!channel) return;
    return onSearchFill(fill => {
      if (fill.channel === channel) focusWith(fill.q);
    });
  }, [channel, focusWith]);

  const go = (item: SearchItem) => {
    setOpen(false);
    if (onPick) {
      setQ('');
      onPick(item);
      return;
    }
    rememberRecent(item);
    setQ('');
    inputRef.current?.blur();
    navigate(item.href);
    onNavigate?.();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      const item = flat[active];
      if (item) {
        e.preventDefault();
        go(item);
      }
    } else if (e.key === 'Escape' && look !== 'sheet') {
      // In the sheet, Escape belongs to the sheet.
      setOpen(false);
      e.currentTarget.blur();
    }
  };

  // The sheet is nothing but the search, so its list never closes.
  const showList = open || look === 'sheet';
  let index = 0;
  const optionId = (i: number) => `${listId}-o${i}`;

  const field = (
    <div className="cv-search-field">
      <label>
        <Magnifier />
        <span className="cv-visually-hidden">{label}</span>
        <input
          ref={inputRef}
          value={q}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && flat[active] ? optionId(active) : undefined}
          aria-keyshortcuts={slashFocus ? '/' : undefined}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={e => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
      </label>
      {look === 'hero' && (
        <button
          type="button"
          className="cv-search-submit"
          // mousedown, not click: the input keeps the focus, so the list stays open.
          onMouseDown={e => e.preventDefault()}
          onClick={() => (flat[active] ? go(flat[active]) : focusWith(q))}
        >
          Search
        </button>
      )}
    </div>
  );

  const list = showList && (
    <div className="cv-search-list on-ground" id={listId} role="listbox" aria-label="Suggestions">
      {groups.map(g => (
        <div key={g.title} role="group" aria-label={g.title}>
          <div className="cv-search-group" aria-hidden="true">{g.title}</div>
          {g.items.map(it => {
            const i = index++;
            const surface = asSurface(it.surface);
            return (
              <a
                key={it.key}
                id={optionId(i)}
                href={it.href}
                role="option"
                aria-selected={i === active}
                className="cv-search-item"
                tabIndex={-1}
                // mousedown, not click: runs before the input's blur closes the list.
                onMouseDown={e => {
                  e.preventDefault();
                  go(it);
                }}
                onClick={e => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
              >
                <span>{surface && <Glyph surface={surface} size={13} />}</span>
                <span><b>{it.label}</b>{it.sub && <small>{it.sub}</small>}</span>
                <Arrow />
              </a>
            );
          })}
        </div>
      ))}
      {waiting && <p className="cv-search-hint">Searching…</p>}
      {query.isError && trimmed && <p className="cv-search-hint">Search is unavailable right now.</p>}
      {!!trimmed && !waiting && !query.isError && !flat.length && (
        <p className="cv-search-hint">
          No player or tournament matches “{trimmed}”. You can{' '}
          <Link
            to="/lab"
            className="cv-n"
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
          >
            try asking the Lab
          </Link>.
        </p>
      )}
      {!trimmed && !flat.length && (
        <p className="cv-search-hint">
          {kind === 'players' ? 'Type a player’s name.' : kind === 'tournaments'
            ? 'Type a tournament.'
            : 'Type a player, a tournament, or two names for a matchup.'}
        </p>
      )}
    </div>
  );

  return (
    <div className={`cv-search cv-search--${look}`} role={look === 'box' ? undefined : 'search'}>
      {look === 'sheet' ? <div className="cv-sheet-bar on-field"><div className="cv-wrap">{field}{trailing}</div></div> : field}
      {list}
    </div>
  );
}
