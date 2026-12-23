import { describe, expect, it } from 'vitest';
import { byCloseness, closestQueries, editDistance } from './closest';

describe('closest name', () => {
  it('measures typos', () => {
    expect(editDistance('sinnr', 'sinner')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('same', 'same')).toBe(0);
  });

  it('looks for the whole name, then shorter and shorter ends', () => {
    expect(closestQueries('jannik-sinnr')).toEqual(['jannik sinnr', 'jannik sinn', 'jannik sin', 'sinnr', 'sinn', 'sin']);
    expect(closestQueries('wimbldon')).toEqual(['wimbldon', 'wimbldo', 'wimbld', 'wimbl']);
  });

  it('puts the nearest spelling first', () => {
    const found = [{ slug: 'martin-sinner' }, { slug: 'jannik-sinner' }];
    expect(byCloseness('jannik-sinnr', found)[0].slug).toBe('jannik-sinner');
  });
});
