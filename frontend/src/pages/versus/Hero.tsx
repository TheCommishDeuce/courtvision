/** The Matchup page's field: two halves, one per player, with the tally as large as the page allows. */
import { useQueries } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchH2H } from '../../api/client';
import type { DirectoryPlayer } from '../../api/directory';
import { SwapIcon } from '../../components/Icons';
import SearchBox from '../../components/SearchBox';
import Section from '../../components/Section';
import type { Tour } from '../../lib/filters';
import { tourLabel } from '../../lib/format';
import { playerPath, slugify, versusPath } from '../../lib/slug';
import { shortNames, sideFact } from '../../lib/versus';
import type { H2HRow } from '../../types/tennis';

type Person = DirectoryPlayer | null | undefined;

function usePair() {
  const navigate = useNavigate();
  return (x: Person, y: Person) => {
    const one = x ?? y;
    if (x && y) navigate(versusPath(x.name, y.name));
    else if (one) navigate(`/versus?a=${slugify(one.name)}`);
  };
}

/** Search for the player on one side; the other side decides the tour. */
function Search({ label, other, onPick, focus }: { label: string; other: Person; onPick: (p: DirectoryPlayer) => void; focus?: boolean }) {
  return (
    <SearchBox
      kind="players"
      tour={other?.tour}
      exclude={other?.name}
      autoFocus={focus}
      label={label}
      placeholder={other ? `Search ${tourLabel(other.tour)} players` : 'Search players'}
      onPick={item => { if (item.player) onPick(item.player); }}
    />
  );
}

function Swap({ a, b }: { a: Person; b: Person }) {
  const go = usePair();
  return <button type="button" className="vs-swap" aria-label="Swap players" onClick={() => go(b, a)}><SwapIcon /></button>;
}

/** One side's name and its Change button, which turns into a search. */
function Head({ side, player, other }: { side: 'a' | 'b'; player: DirectoryPlayer; other: Person }) {
  const [editing, setEditing] = useState(false);
  const go = usePair();
  if (editing) {
    return (
      <div className="vs-head vs-head--edit" data-side={side} onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }}>
        <Search label={`Replace ${player.name}`} other={other} focus onPick={p => (side === 'a' ? go(p, other) : go(other, p))} />
        <button type="button" className="cv-btn" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    );
  }
  return (
    <div className="vs-head" data-side={side}>
      <p className="cv-d"><Link to={playerPath(player.name, player.tour)} className="cv-n">{player.name}</Link></p>
      <button type="button" className="cv-btn" aria-label={`Change ${player.name}`} onClick={() => setEditing(true)}>Change</button>
    </div>
  );
}

/** The two names alone, when there is no tally to show. */
export function Names({ a, b }: { a: DirectoryPlayer; b: DirectoryPlayer }) {
  return (
    <div className="vs-halves">
      <h1 className="cv-visually-hidden">{a.name} against {b.name}</h1>
      <div className="cv-surround"><Head side="a" player={a} other={b} /></div>
      <div><Head side="b" player={b} other={a} /></div>
      <Swap a={a} b={b} />
    </div>
  );
}

/** Whether the tally needs the smaller numerals: a 1 is about two thirds as wide as other digits. */
const isWide = (n: number) => [...String(n)].reduce((w, d) => w + (d === '1' ? 0.42 : 0.64), 0) > 1.1;

export function Score({ a, b, meetings, wins, pending }: {
  a: DirectoryPlayer; b: DirectoryPlayer; meetings: H2HRow[]; wins?: [number, number]; pending: boolean;
}) {
  const half = (side: 'a' | 'b', player: DirectoryPlayer, other: DirectoryPlayer, n?: number): ReactNode => {
    const fact = meetings.length > 0 && sideFact(meetings, player.name);
    return (
      <div className={side === 'a' ? 'cv-surround' : undefined}>
        <Head side={side} player={player} other={other} />
        <div className="vs-tally" data-side={side}>
          <div className="vs-fact">{fact && <><p className="cv-d">{fact.title}</p><p>{fact.detail}</p></>}</div>
          <p className="cv-d vs-numeral" aria-hidden="true">{n ?? (pending ? <span className="cv-skel vs-numeral-wait" /> : '')}</p>
        </div>
      </div>
    );
  };
  return (
    <div className="vs-halves" data-wide={wins?.some(isWide)}>
      <h1 className="cv-visually-hidden">{a.name} against {b.name}{wins && `: ${wins[0]}–${wins[1]}`}</h1>
      {half('a', a, b, wins?.[0])}
      {half('b', b, a, wins?.[1])}
      <Swap a={a} b={b} />
    </div>
  );
}

/** No pair yet: a search on each side of the net. */
export function PairPicker({ a, b }: { a: Person; b: Person }) {
  const go = usePair();
  const half = (side: 'a' | 'b', player: Person, other: Person) => (
    <div className={side === 'a' ? 'cv-surround' : undefined}>
      {player
        ? <Head side={side} player={player} other={other} />
        : (
          <div className="vs-head vs-head--pick" data-side={side}>
            <p className="cv-quiet" aria-hidden="true">{side === 'a' ? 'First player' : 'Second player'}</p>
            <Search label={side === 'a' ? 'First player' : 'Second player'} other={other} onPick={p => (side === 'a' ? go(p, other) : go(other, p))} />
          </div>
        )}
    </div>
  );
  return <div className="vs-halves vs-halves--pick">{half('a', a, b)}{half('b', b, a)}</div>;
}

const RIVALRIES: [Tour, string, string][] = [
  ['M', 'Jannik Sinner', 'Carlos Alcaraz'],
  ['F', 'Aryna Sabalenka', 'Iga Swiatek'],
  ['M', 'Novak Djokovic', 'Rafael Nadal'],
  ['M', 'Roger Federer', 'Rafael Nadal'],
  ['F', 'Chris Evert', 'Martina Navratilova'],
  ['M', 'Novak Djokovic', 'Roger Federer'],
];

export function Rivalries() {
  const records = useQueries({
    queries: RIVALRIES.map(([tour, x, y]) => ({
      queryKey: ['h2h', { tour, player_a: x, player_b: y }],
      queryFn: () => fetchH2H({ tour, player_a: x, player_b: y }),
    })),
  });
  return (
    <Section id="rivalries" title="Popular rivalries" question="Who is ahead?" scope="All meetings, walkovers excluded">
      <ul className="vs-rivalries">
        {RIVALRIES.map(([tour, x, y], i) => {
          const [sx, sy] = shortNames(x, y);
          const s = records[i].data?.summary;
          return (
            <li key={`${x}${y}`}>
              <Link to={versusPath(x, y)}>
                <span data-ahead={s && s.wins_a > s.wins_b}>{sx}</span>
                <b className="cv-d">{s ? `${s.wins_a}–${s.wins_b}` : 'v'}</b>
                <span data-ahead={s && s.wins_b > s.wins_a}>{sy}</span>
                <small>{tourLabel(tour)}</small>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
