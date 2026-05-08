import { describe, it, expect } from 'vitest';
import { OverrideRegistry } from '../../src/overrides/registry';
import { resolveOverride } from '../../src/overrides/resolve';
import { parseConfig } from '../../src/config/schema';

describe('resolveOverride', () => {
  it('returns the active scenario override when present', () => {
    const cfg = parseConfig({
      operations: { 'example#GetUser': { latencyMs: 10 } },
      scenarios: { x: { operations: { 'example#GetUser': { latencyMs: 999 } } } },
    });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#GetUser', 'x');
    expect(o.latencyMs).toBe(999);
  });

  it('falls back to default override when scenario has none for the op', () => {
    const cfg = parseConfig({
      operations: { 'example#GetUser': { latencyMs: 10 } },
      scenarios: { x: { defaults: { latencyMs: 500 } } },
    });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#GetUser', 'x');
    expect(o.latencyMs).toBe(10);
  });

  it('uses scenario.defaults when neither op-level override exists', () => {
    const cfg = parseConfig({
      defaults: { latencyMs: 5 },
      scenarios: { x: { defaults: { latencyMs: 500 } } },
    });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#OtherOp', 'x');
    expect(o.latencyMs).toBe(500);
  });

  it('uses config.defaults when no scenario active and no op override', () => {
    const cfg = parseConfig({ defaults: { latencyMs: 5, failureRate: 0.1 } });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#X', undefined);
    expect(o).toEqual({ latencyMs: 5, failureRate: 0.1 });
  });
});
