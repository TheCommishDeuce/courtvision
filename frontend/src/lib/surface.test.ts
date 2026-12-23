import { describe, expect, it } from 'vitest';
import { asSurface, bestSurface, fieldOf, mostCommonSurface } from './surface';

describe('surfaces', () => {
  it('folds the data’s lower-case spellings and keeps other courts out', () => {
    expect(asSurface('clay')).toBe('Clay');
    expect(asSurface('Wood')).toBeNull();
    expect(fieldOf('Grass')).toBe('grass');
    expect(fieldOf('')).toBe('house');
  });

  it('picks the highest win rate among surfaces with 50 matches', () => {
    const rows = [
      { surface: 'Hard', wins: 286, total: 357 },
      { surface: 'Clay', wins: 108, total: 148 },
      { surface: 'Grass', wins: 38, total: 40 },
    ];
    expect(bestSurface(rows)?.surface).toBe('Hard');
    expect(bestSurface([{ surface: 'Clay', wins: 30, total: 49 }])).toBeNull();
    expect(bestSurface([{ surface: '', wins: 60, total: 60 }])).toBeNull();
  });

  it('finds the surface a pair has met on most, and none on a tie', () => {
    expect(mostCommonSurface(['Hard', 'Clay', 'Hard'])).toBe('Hard');
    expect(mostCommonSurface(['Hard', 'Clay'])).toBeNull();
    expect(mostCommonSurface([])).toBeNull();
  });
});
