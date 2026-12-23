/**
 * An address that names no player or tournament. Says so, then does the
 * search the reader would do next: the closest match is a click away.
 */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchPlayerMatches } from '../api/client';
import { fetchSuggestions, type DirectoryPlayer, type DirectoryTournament } from '../api/directory';
import { useMetaStats } from '../hooks';
import { byCloseness, closestQueries } from '../lib/closest';
import { countryName } from '../lib/country';
import { fmtInt, tourLabel } from '../lib/format';
import { playerPath, tournamentPath } from '../lib/slug';
import { bestSurface, fieldOf } from '../lib/surface';
import SearchBox from './SearchBox';

type Kind = 'player' | 'tournament';
type Found = DirectoryPlayer | DirectoryTournament;

/** Shorter and shorter searches until one finds something. */
async function findClosest(slug: string, kind: Kind): Promise<Found[]> {
  for (const q of closestQueries(slug)) {
    const s = await fetchSuggestions({ q, kind: kind === 'player' ? 'players' : 'tournaments', limit: 10 });
    const found: Found[] = kind === 'player' ? s.players : s.tournaments;
    if (found.length) return byCloseness(slug, found);
  }
  return [];
}

const isPlayer = (f: Found): f is DirectoryPlayer => 'career_high' in f;
const pathOf = (f: Found) => (isPlayer(f) ? playerPath(f.name) : tournamentPath(f.name, f.last_year ?? '', f.tour));
const span = (f: Found) => (f.first_year === f.last_year ? f.first_year : `${f.first_year}–${f.last_year}`);

function facts(f: Found): [string, string] {
  return [
    [tourLabel(f.tour), isPlayer(f) ? countryName(f.country) : f.level_name, span(f)].filter(Boolean).join(' · '),
    [`${fmtInt(f.matches)} matches`, isPlayer(f) && f.career_high && `career high #${f.career_high}`].filter(Boolean).join(' · '),
  ];
}

function DidYouMean({ found }: { found: Found }) {
  // The panel is in the colour of the page it leads to.
  const career = useQuery({
    queryKey: ['pl-matches', { player: found.name, tour: found.tour }],
    queryFn: () => fetchPlayerMatches({ player: found.name, tour: found.tour }),
    enabled: isPlayer(found),
  });
  const surface = isPlayer(found)
    ? bestSurface((career.data?.by_surface ?? []).map(r => ({ ...r, surface: r.surface ?? null })))?.surface
    : found.surface;
  const [who, much] = facts(found);
  return (
    <div className="cv-mean cv-court on-field" data-field={fieldOf(surface)}>
      <div>
        <p className="cv-quiet">Did you mean</p>
        <h2><Link to={pathOf(found)} className="cv-n">{found.name}</Link></h2>
      </div>
      <p>{who}<br /><span className="cv-quiet">{much}</span></p>
    </div>
  );
}

export default function Missing({ slug, kind }: { slug: string; kind: Kind }) {
  const q = useQuery({ queryKey: ['closest', kind, slug], queryFn: () => findClosest(slug, kind), retry: false });
  const meta = useMetaStats();
  const [first, ...others] = q.data ?? [];
  const total = kind === 'player' ? meta.data?.total_players : meta.data?.total_tournaments;
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap cv-missing">
          <div>
            <div>
              <h1 className="cv-h1">No {kind} called “{slug}”</h1>
              <p className="cv-lede">
                {total ? `There are ${fmtInt(total)} ${kind}s in the data, and this address matches none of them.` : 'This address matches none in the data.'}
              </p>
            </div>
            <SearchBox key={slug} look="hero" initialQuery={slug.replace(/-/g, ' ')} startClosed kind="all" />
          </div>
          {first && <DidYouMean found={first} />}
        </div>
      </div>
      {others.length > 0 && (
        <div className="cv-wrap cv-also">
          <p className="cv-quiet">Also close</p>
          <ul>
            {others.slice(0, 3).map(f => (
              <li key={`${f.tour}${f.name}`}><Link to={pathOf(f)} className="cv-n cv-tall">{f.name}</Link> <span className="cv-quiet">{facts(f).join(' · ')}</span></li>
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}
