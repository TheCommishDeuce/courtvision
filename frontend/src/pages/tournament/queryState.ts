import { useSearchParams } from 'react-router-dom';

/** The query string, patched in place: changes replace the entry instead of adding one. */
export function useQueryState() {
  const [params, setParams] = useSearchParams();
  const set = (patch: Record<string, string | null>) =>
    setParams(prev => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === '') next.delete(k);
        else next.set(k, v);
      }
      return next;
    }, { replace: true, preventScrollReset: true });
  return [params, set] as const;
}
