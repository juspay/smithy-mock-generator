import { describe, it, expect } from 'vitest';
import { OverrideRegistry } from '../../src/overrides/registry';
import { parseConfig } from '../../src/config/schema';

describe('OverrideRegistry', () => {
  it('seeds defaults from config.operations and config.scenarios', () => {
    const cfg = parseConfig({
      operations: { 'example#GetUser': { latencyMs: 50 } },
      scenarios: { flaky: { operations: { 'example#GetUser': { failureRate: 1.0, onFailure: { status: 503, body: { code: 'Unavailable' } } } } } },
    });
    const r = new OverrideRegistry(cfg);
    expect(r.get('example#GetUser', undefined)).toMatchObject({ latencyMs: 50 });
    expect(r.get('example#GetUser', 'flaky')).toMatchObject({ failureRate: 1.0 });
  });

  it('runtime set/clear takes precedence over config seed', () => {
    const cfg = parseConfig({ operations: { 'example#GetUser': { latencyMs: 50 } } });
    const r = new OverrideRegistry(cfg);
    r.set('example#GetUser', undefined, { latencyMs: 999 });
    expect(r.get('example#GetUser', undefined)).toEqual({ latencyMs: 999 });
    r.clear('example#GetUser', undefined);
    expect(r.get('example#GetUser', undefined)).toMatchObject({ latencyMs: 50 });
  });
});
