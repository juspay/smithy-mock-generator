import { describe, it, expect } from 'vitest';
import { Rng, rngForKey } from '../../src/generator/rng';

describe('Rng', () => {
  it('produces identical sequences from the same seed', () => {
    const a = new Rng(42), b = new Rng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  it('next() yields values in [0, 1)', () => {
    const r = new Rng(1);
    for (let i = 0; i < 100; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('intRange returns inclusive bounds', () => {
    const r = new Rng(7);
    for (let i = 0; i < 100; i++) {
      const v = r.intRange(5, 10);
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThanOrEqual(10);
    }
  });

  it('rngForKey is deterministic per key', () => {
    expect(rngForKey(1, 'foo').next()).toEqual(rngForKey(1, 'foo').next());
    expect(rngForKey(1, 'foo').next()).not.toEqual(rngForKey(1, 'bar').next());
  });
});
