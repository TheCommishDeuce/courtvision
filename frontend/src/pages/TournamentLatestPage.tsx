/** /tournament/:slug with no year: go to the latest edition. */
import { useQuery } from '@tanstack/react-query';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { resolveTournament } from '../api/directory';
import Missing from '../components/Missing';
import { PageWait } from '../components/States';
import type { Tour } from '../lib/filters';
import { tournamentPath } from '../lib/slug';

export default function TournamentLatestPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const tourParam = params.get('tour');
  const tour: Tour | undefined = tourParam === 'M' || tourParam === 'F' ? tourParam : undefined;
  const q = useQuery({ queryKey: ['resolveTournament', slug, tour], queryFn: () => resolveTournament(slug, tour), retry: false });

  if (q.isError && (q.error as { response?: { status?: number } }).response?.status === 404) return <Missing slug={slug} kind="tournament" />;
  if (!q.data) return <PageWait failed={q.isError} message="This tournament did not load" onRetry={() => q.refetch()} />;
  const t = q.data.tournaments[0];
  return <Navigate replace to={tournamentPath(t.name, t.last_year ?? '', t.tour)} />;
}
