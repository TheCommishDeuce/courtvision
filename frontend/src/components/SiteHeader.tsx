/**
 * Site header, in the page field's surround tone. The search is a field in
 * the header on wide screens and a full-screen sheet below 1000 px; phones
 * also get the navigation as a sheet. Home has no header search: its hero is one.
 */
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { CARD_ROWS_MAX, PHONE_MAX, useViewportWidth } from '../hooks/useViewport';
import { THEME_LABEL, THEMES, useTheme, type Theme } from '../hooks/useTheme';
import { useMetaStats } from '../hooks';
import { fmtDate, fmtInt } from '../lib/format';
import { onSearchFill } from '../lib/searchBus';
import { Arrow, CloseIcon, Magnifier, MenuIcon, ThemeIcon } from './Icons';
import SearchBox from './SearchBox';
import Sheet from './Sheet';

const NAV = [
  { to: '/versus', label: 'Matchup' },
  { to: '/tournament', label: 'Tournaments' },
  { to: '/records', label: 'Records' },
  { to: '/lab', label: 'Lab' },
];

function Wordmark({ onClick }: { onClick?: () => void }) {
  return (
    <Link to="/" className="cv-wordmark" aria-label="courtvision, home" onClick={onClick}>
      court<span />vision
    </Link>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="cv-icon-btn cv-sheet-close" aria-label={label} onClick={onClick}>
      <CloseIcon />
    </button>
  );
}

function MenuSheet({ theme, setTheme, onClose }: { theme: Theme; setTheme: (t: Theme) => void; onClose: () => void }) {
  const { data } = useMetaStats();
  return (
    <Sheet label="Menu" className="cv-sheet--menu on-field" onClose={onClose}>
      <div className="cv-sheet-bar">
        <div className="cv-wrap">
          <Wordmark onClick={onClose} />
          <span style={{ marginLeft: 'auto' }}><CloseButton label="Close menu" onClick={onClose} /></span>
        </div>
      </div>
      <nav aria-label="Main">
        <ul className="cv-menu">
          {[...NAV, { to: '/about', label: 'About the data' }].map(n => (
            <li key={n.to}>
              <NavLink to={n.to} onClick={onClose}>
                {({ isActive }) => <>{n.label}{isActive ? <small>You are here</small> : <Arrow />}</>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="cv-wrap" style={{ paddingBlock: 22 }}>
        <p id="cv-menu-theme" style={{ paddingBottom: 10, fontWeight: 600 }}>Theme</p>
        <div role="group" aria-labelledby="cv-menu-theme" className="cv-seg cv-seg--full">
          {THEMES.map(t => (
            <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>{THEME_LABEL[t]}</button>
          ))}
        </div>
        <p className="cv-note" style={{ marginTop: 10 }}>Auto follows your phone’s setting.</p>
      </div>
      {data && (
        <p className="cv-note" style={{ marginTop: 'auto', padding: 16 }}>
          {data.data_through && `Data through ${fmtDate(data.data_through)} · `}{fmtInt(data.total_matches)} matches
        </p>
      )}
    </Sheet>
  );
}

export interface SiteHeaderProps {
  /** The page has its own search that owns `/` (Home's hero). */
  pageOwnsSearch?: boolean;
}

export default function SiteHeader({ pageOwnsSearch = false }: SiteHeaderProps) {
  const width = useViewportWidth();
  const phone = width <= PHONE_MAX;
  const sheetSearch = width <= CARD_ROWS_MAX;
  const [theme, setTheme] = useTheme();
  const [search, setSearch] = useState<{ q: string } | null>(null);
  const [menu, setMenu] = useState(false);

  // A page asking to fill the header search opens the sheet on small screens.
  useEffect(() => onSearchFill(fill => {
    if (fill.channel === 'header' && sheetSearch) setSearch({ q: fill.q });
  }), [sheetSearch]);

  // There `/` opens the sheet: the header has no field to focus.
  useEffect(() => {
    if (!sheetSearch || pageOwnsSearch) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === '/' && !(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) {
        e.preventDefault();
        setSearch({ q: '' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetSearch, pageOwnsSearch]);

  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  const searchButton = (
    <button type="button" className="cv-icon-btn" aria-label="Search" onClick={() => setSearch({ q: '' })}><Magnifier /></button>
  );

  return (
    <header className="cv-header on-field">
      <div className="cv-wrap cv-header-row">
        <Wordmark />
        {phone ? (
          <div className="cv-header-actions">
            {searchButton}
            <button type="button" className="cv-icon-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(true)}><MenuIcon /></button>
          </div>
        ) : (
          <>
            {!sheetSearch && !pageOwnsSearch && (
              <div className="cv-header-search"><SearchBox look="header" channel="header" slashFocus /></div>
            )}
            <nav aria-label="Main" className="cv-nav">
              {NAV.map(n => <NavLink key={n.to} to={n.to}>{n.label}</NavLink>)}
            </nav>
            {sheetSearch && !pageOwnsSearch && searchButton}
            <button
              type="button"
              className="cv-theme-btn"
              aria-label={`Theme: ${THEME_LABEL[theme]}. Change to ${THEME_LABEL[next]}`}
              onClick={() => setTheme(next)}
            >
              <ThemeIcon />{THEME_LABEL[theme]}
            </button>
          </>
        )}
      </div>
      {menu && <MenuSheet theme={theme} setTheme={setTheme} onClose={() => setMenu(false)} />}
      {search && (
        <Sheet label="Search" className="cv-sheet--search" onClose={() => setSearch(null)}>
          <SearchBox
            look="sheet"
            autoFocus
            initialQuery={search.q}
            onNavigate={() => setSearch(null)}
            trailing={<CloseButton label="Close search" onClick={() => setSearch(null)} />}
          />
        </Sheet>
      )}
    </header>
  );
}
