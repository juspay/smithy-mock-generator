import { describe, it, expect } from 'vitest';
import { pickExample } from '../../src/generator/examples';

describe('pickExample', () => {
  const examples = [
    { title: 'a', output: { user: { userId: '1' } } },
    { title: 'b', output: { user: { userId: '2' } } },
    { title: 'c', output: { user: { userId: '3' } } },
  ];

  it('returns one of the examples deterministically', () => {
    const e1 = pickExample(examples, 'req-key');
    const e2 = pickExample(examples, 'req-key');
    expect(e1).toEqual(e2);
  });

  it('different keys may return different examples', () => {
    const seen = new Set<string>();
    for (const k of ['k1','k2','k3','k4','k5','k6','k7','k8','k9','k10']) {
      seen.add(JSON.stringify(pickExample(examples, k)));
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('returns undefined when no examples provided', () => {
    expect(pickExample([], 'k')).toBeUndefined();
  });
});
