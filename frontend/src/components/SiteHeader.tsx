/** Site header. On phones the search and the menu each open a sheet. */
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useIsPhone } from '../hooks/useViewport';
import { THEME_LABEL, THEMES, useTheme, type Theme } from '../hooks/useTheme';
import { onSearchFill } from '../lib/searchBus';
import { CloseIcon, MenuIcon } from './Icons';
import SearchBox, { MagnifierIcon } from './SearchBox';
import Sheet from './Sheet';

const NAV = [
  { to: '/versus', label: 'Matchup' },
  { to: '/records', label: 'Records' },
  { to: '/tournament', label: 'Tournaments' },
  { to: '/lab', label: 'Lab' },
];

const Wordmark = ({ onClick }: { onClick?: () => void }) => (
  <Link to="/" className="cv-wordmark" aria-label="courtvision home" onClick={onClick}>courtvision</Link>
);

function ThemeSwitch({ theme, setTheme, small = false }: { theme: Theme; setTheme: (t: Theme) => void; small?: boolean }) {
  return (
    <div role="group" aria-label="Theme" className={small ? 'cv-seg cv-seg--small' : 'cv-seg cv-seg--fill'}>
      {THEMES.map(t => (
        <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>{THEME_LABEL[t]}</button>
      ))}
    </div>
  );
}

function MenuSheet({ theme, setTheme, onClose }: { theme: Theme; setTheme: (t: Theme) => void; onClose: () => void }) {
  return (
    <Sheet label="Menu" className="cv-sheet cv-sheet--menu" onClose={onClose}>
      <div className="cv-header">
        <div className="cv-header-row">
          <Wordmark onClick={onClose} />
          <button type="button" className="cv-icon-btn" style={{ marginLeft: 'auto' }} aria-label="Close menu" onClick={onClose}><CloseIcon /></button>
        </div>
      </div>
      <nav aria-label="Main" className="cv-menu">
        {[...NAV, { to: '/about', label: 'About the data' }].map(n => (
          <NavLink key={n.to} to={n.to} onClick={onClose}>
            {({ isActive }) => <>{n.label}<small aria-hidden="true">{isActive ? 'You are here' : '→'}</small></>}
          </NavLink>
        ))}
      </nav>
      <div className="cv-menu-theme">
        <p className="cv-muted" aria-hidden="true">Theme</p>
        <ThemeSwitch theme={theme} setTheme={setTheme} />
      </div>
    </Sheet>
  );
}

export interface SiteHeaderProps {
  /** The page has its own search that owns `/` (Home's hero). */
  pageOwnsSlash?: boolean;
}

export default function SiteHeader({ pageOwnsSlash = false }: SiteHeaderProps) {
  const phone = useIsPhone();
  const [theme, setTheme] = useTheme();
  const [sheet, setSheet] = useState<{ q: string } | null>(null);
  const [menu, setMenu] = useState(false);

  // A page asking to fill the header search opens the sheet on phones.
  useEffect(() => onSearchFill(fill => {
    if (fill.channel === 'header' && phone) setSheet({ q: fill.q });
  }), [phone]);

  // On phones `/` opens the sheet (the header has no inline box to focus).
  useEffect(() => {
    if (!phone || pageOwnsSlash) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === '/' && !(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) {
        e.preventDefault();
        setSheet({ q: '' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phone, pageOwnsSlash]);

  return (
    <header className="cv-header">
      <div className="cv-header-row">
        <Wordmark />
        {phone ? (
          <div className="cv-phone-actions">
            <button type="button" className="cv-icon-btn" aria-label="Search" onClick={() => setSheet({ q: '' })}>
              <MagnifierIcon size={20} />
            </button>
            <button type="button" className="cv-icon-btn" aria-label="Menu" aria-haspopup="dialog" onClick={() => setMenu(true)}>
              <MenuIcon />
            </button>
          </div>
        ) : (
          <>
            <div className="cv-header-search">
              <SearchBox channel="header" slashFocus={!pageOwnsSlash} />
            </div>
            <nav aria-label="Main" className="cv-nav">
              {NAV.map(n => <NavLink key={n.to} to={n.to}>{n.label}</NavLink>)}
            </nav>
            <ThemeSwitch theme={theme} setTheme={setTheme} small />
          </>
        )}
      </div>
      {phone && menu && <MenuSheet theme={theme} setTheme={setTheme} onClose={() => setMenu(false)} />}
      {phone && sheet && (
        <Sheet label="Search" className="cv-sheet" onClose={() => setSheet(null)}>
          <div className="cv-sheet-row">
            <div className="cv-sheet-search">
              <SearchBox
                autoFocus
                initialQuery={sheet.q}
                onEscape={() => setSheet(null)}
                onNavigate={() => setSheet(null)}
              />
            </div>
            <button type="button" className="cv-sheet-cancel" onClick={() => setSheet(null)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </header>
  );
}
