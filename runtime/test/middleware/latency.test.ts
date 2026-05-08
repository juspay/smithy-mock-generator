import { describe, it, expect } from 'vitest';
import { applyLatency } from '../../src/middleware/latency';

describe('applyLatency', () => {
  it('resolves immediately when ms <= 0', async () => {
    const start = Date.now();
    await applyLatency(0);
    expect(Date.now() - start).toBeLessThan(50);
  });

  it('waits at least the requested ms', async () => {
    const start = Date.now();
    await applyLatency(100);
    expect(Date.now() - start).toBeGreaterThanOrEqual(95);
  });
});
