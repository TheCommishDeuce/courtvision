/** Suggest the closest name for an address that matches nothing: typos, missing letters. */

/** Levenshtein distance. */
export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** What to look for, most exact first: the search matches the start of each word, so a typo is cut off its end. */
export function closestQueries(slug: string): string[] {
  const words = slug.split('-').filter(Boolean);
  const last = words[words.length - 1] ?? '';
  const first = words.slice(0, -1).join(' ');
  const cuts = [1, 2, 3].map(n => last.slice(0, -n)).filter(w => w.length >= 3);
  const tries = [
    words.join(' '),
    ...(first ? cuts.map(w => `${first} ${w}`) : []),
    ...(first ? [last] : []),
    ...cuts,
  ];
  return [...new Set(tries)].filter(q => q.length > 1);
}

/** Closest slug first; the search's own order (prominence) breaks ties. */
export const byCloseness = <T extends { slug: string }>(slug: string, found: readonly T[]): T[] =>
  [...found].sort((a, b) => editDistance(slug, a.slug) - editDistance(slug, b.slug));
