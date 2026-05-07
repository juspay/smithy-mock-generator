import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IdempotencyCache } from '../../src/state/idempotency';

describe('IdempotencyCache', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('returns the cached record on replay within TTL', () => {
    const c = new IdempotencyCache(5 * 60 * 1000);
    c.set('R', 't1', { v: 1 });
    expect(c.get('R', 't1')).toEqual({ v: 1 });
  });

  it('separates by resource', () => {
    const c = new IdempotencyCache();
    c.set('A', 't', 1);
    expect(c.get('B', 't')).toBeUndefined();
  });

  it('expires entries after TTL', () => {
    const c = new IdempotencyCache(1000);
    c.set('R', 't', 'x');
    vi.advanceTimersByTime(1500);
    expect(c.get('R', 't')).toBeUndefined();
  });
});
