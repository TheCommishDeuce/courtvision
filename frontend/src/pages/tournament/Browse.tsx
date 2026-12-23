/** /tournament: find an event, or read the latest finals by the day each began. */
import { useQuery } from '@tanstack/react-query';
import { get } from '../../api/http';
import SearchBox from '../../components/SearchBox';
import Section from '../../components/Section';
import SetBlock from '../../components/SetCells';
import { BlockError, SkeletonRows } from '../../components/States';
import { EventLink, SurfaceTag } from '../../components/Tags';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import type { Tour } from '../../lib/filters';
import { fmtDayMonth, levelLabel, tourLabel } from '../../lib/format';
import { setColumns } from '../../lib/score';
import { fieldOf } from '../../lib/surface';
import type { RecentChampion } from '../../types/tennis';
import { useQueryState } from './queryState';

export function TourSwitch({ tour, onChange }: { tour: Tour; onChange: (t: Tour) => void }) {
  return (
    <div role="group" aria-label="Tour" className="cv-seg">
      {(['M', 'F'] as const).map(t => (
        <button key={t} type="button" aria-pressed={tour === t} onClick={() => { if (t !== tour) onChange(t); }}>{tourLabel(t)}</button>
      ))}
    </div>
  );
}

export default function Browse() {
  useDocumentTitle('Tournaments');
  const [params, set] = useQueryState();
  const tour: Tour = params.get('tour') === 'F' ? 'F' : 'M';
  const q = useQuery({
    queryKey: ['champions', 'recent', tour, 20],
    queryFn: () => get<RecentChampion[]>('/tournament/recent-champions', { tour, limit: 20, span: 'recent' }),
  });
  const rows = q.data ?? [];
  const columns = setColumns(rows.map(c => c.score));
  const years = [...new Set(rows.map(c => c.year))];
  return (
    <main>
      <div className="cv-court on-field">
        <div className="cv-wrap tn-browse">
          <h1 className="cv-h1">Tournaments</h1>
          <p className="cv-lede">Pick an event to see who won, how, and what happened along the way.</p>
          <div>
            <SearchBox look="hero" kind="tournaments" tour={tour} placeholder="Search tournaments" label="Search tournaments" />
            <TourSwitch tour={tour} onChange={t => set({ tour: t === 'M' ? null : t })} />
          </div>
        </div>
      </div>
      <Section
        id="latest"
        title={`Latest ${tourLabel(tour)} champions`}
        question="Newest first, by the day each event began."
        scope={[tourLabel(tour), 'tour level', years.length > 1 ? `${years.at(-1)}–${years[0]}` : years[0]].filter(Boolean).join(' · ')}
      >
        {q.isPending && <SkeletonRows rows={8} height={104} />}
        {q.isError && <BlockError message="The latest champions did not load" onRetry={() => q.refetch()} />}
        <ol className="tn-latest">
          {rows.map((c, i) => {
            const same = rows[i - 1]?.date === c.date;
            return (
              <li key={`${c.tournament}${c.year}`}>
                <p className={same ? 'cv-d tn-latest-same' : 'cv-d'}>{fmtDayMonth(c.date)}</p>
                <div className="cv-court on-field" data-field={fieldOf(c.surface)}>
                  <h3 className="cv-d"><EventLink name={c.tournament} year={c.year} tour={tour} /></h3>
                  <p className="cv-quiet"><SurfaceTag surface={c.surface} /> · {levelLabel(c.level_name, tour)}</p>
                </div>
                <SetBlock size="card" winner={c.winner_name} loser={c.loser_name} score={c.score} columns={columns} />
              </li>
            );
          })}
        </ol>
      </Section>
    </main>
  );
}
