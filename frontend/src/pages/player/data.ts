/** Query hooks for the Player page. Each block owns its query so blocks load and fail independently. */
import { useQuery } from '@tanstack/react-query';
import {
  fetchPlayerForm, fetchPlayerMatches, fetchPlayerMilestones, fetchPlayerReturnPercentiles,
  fetchPlayerReturnStats, fetchPlayerServePercentiles, fetchPlayerServeStats, fetchPlayerSummary,
  fetchRankHistory, fetchSurfaceHeatmap, fetchTopNRecords,
} from '../../api/client';
import { fetchSplitMatches, fetchSplits, type PlayerFilterParams } from '../../api/player';
import type { Tour } from '../../lib/filters';

export interface Who {
  player: string;
  tour: Tour;
}

/** What every section needs: whose page, under which filters, and how to say so. */
export interface Subject {
  who: Who;
  params: PlayerFilterParams;
  surname: string;
  /** "Jannik Sinner · Clay · 2023–2026": each block's own caption. */
  scope: string;
  /** No match for two years: the page looks back instead of at recent form. */
  finished: boolean;
}

const useQ = <T,>(key: unknown[], fn: () => Promise<T>, enabled = true) =>
  useQuery({ queryKey: key, queryFn: fn, enabled });

export const useCareerSummary = (w: Who) => useQ(['pl-summary', w], () => fetchPlayerSummary(w));
export const useFilteredSummary = (p: PlayerFilterParams, enabled = true) =>
  useQ(['pl-summary', p], () => fetchPlayerSummary(p), enabled);
/** The whole career, whatever the filters: the best surface and the hero come from it. */
export const useCareerMatches = (w: Who) => useQ(['pl-matches', w], () => fetchPlayerMatches(w));
/** Form follows surface and level but not years: it is always the latest matches. */
const latest = (p: PlayerFilterParams) => ({ player: p.player, tour: p.tour, surface: p.surface, level: p.level });
export const useForm = (p: PlayerFilterParams) => useQ(['pl-form', latest(p)], () => fetchPlayerForm(latest(p)));
export const useLatestMatches = (p: PlayerFilterParams) => useQ(['pl-matches', latest(p)], () => fetchPlayerMatches(latest(p)));
export const useMatches = (p: PlayerFilterParams) => useQ(['pl-matches', p], () => fetchPlayerMatches(p));
export const useRankHistory = (w: Who) => useQ(['pl-rank', w], () => fetchRankHistory(w));
export const useHeatmap = (p: PlayerFilterParams) => {
  const years = { player: p.player, tour: p.tour, year_min: p.year_min, year_max: p.year_max };
  return useQ(['pl-heat', years], () => fetchSurfaceHeatmap(years));
};
export const useMilestones = (w: Who) => useQ(['pl-miles', w], () => fetchPlayerMilestones(w));
export const useTopN = (p: PlayerFilterParams) => useQ(['pl-topn', p], () => fetchTopNRecords(p));
export const useServe = (p: PlayerFilterParams) => useQ(['pl-serve', p], () => fetchPlayerServeStats(p));
export const useReturn = (p: PlayerFilterParams) => useQ(['pl-return', p], () => fetchPlayerReturnStats(p));
export const useServePct = (w: Who) => useQ(['pl-serve-pct', w], () => fetchPlayerServePercentiles(w));
export const useReturnPct = (w: Who) => useQ(['pl-return-pct', w], () => fetchPlayerReturnPercentiles(w));
export const useSplits = (p: PlayerFilterParams) => useQ(['pl-splits', p], () => fetchSplits(p));
export const useSplitMatches = (p: PlayerFilterParams, params: Record<string, string | number>) =>
  useQ(['pl-split-matches', p, params], () => fetchSplitMatches({ ...p, ...params }, 10));
