import { useQuery } from '@tanstack/react-query';
import {
  fetchLeadersActivityCombined, fetchLeadersDrawStrength, fetchLeadersReturn, fetchLeadersServe, fetchLeadersStreaks,
} from '../../api/client';
import { MIN_COUNT_MATCHES, MIN_RATE_MATCHES } from '../../lib/constants';
import { toApiParams, type Filters } from '../../lib/filters';
import type { Row, SourceId } from '../../lib/records';

export interface Source {
  rows: Row[];
  pending: boolean;
  error: boolean;
  retry: () => void;
}

/** The five requests behind the 24 boards. */
export function useSources(f: Filters): Record<SourceId, Source> {
  const { tour, surface, level, year_min, year_max } = toApiParams(f);
  const shared = { tour, surface, level, year_min, year_max };
  const key = (id: SourceId) => ['records', id, shared];
  const queries = {
    activity: useQuery({ queryKey: key('activity'), queryFn: () => fetchLeadersActivityCombined({ ...shared, min_matches: MIN_COUNT_MATCHES }) }),
    serve: useQuery({ queryKey: key('serve'), queryFn: () => fetchLeadersServe({ ...shared, min_matches: MIN_RATE_MATCHES }) }),
    return: useQuery({ queryKey: key('return'), queryFn: () => fetchLeadersReturn({ ...shared, min_matches: MIN_RATE_MATCHES }) }),
    streaks: useQuery({ queryKey: key('streaks'), queryFn: () => fetchLeadersStreaks(shared) }),
    draw: useQuery({ queryKey: key('draw'), queryFn: () => fetchLeadersDrawStrength(shared) }),
  };
  return Object.fromEntries(Object.entries(queries).map(([k, q]) => [k, {
    rows: (q.data ?? []) as unknown as Row[], pending: q.isPending, error: q.isError, retry: () => void q.refetch(),
  }])) as Record<SourceId, Source>;
}
