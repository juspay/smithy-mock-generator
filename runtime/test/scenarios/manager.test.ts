import { describe, it, expect } from 'vitest';
import { ScenarioManager } from '../../src/scenarios/manager';
import { parseConfig } from '../../src/config/schema';

const cfg = parseConfig({
  scenarios: {
    flaky: { defaults: { latencyMs: 1000 } },
    'user-not-found': { operations: { 'example#GetUser': { error: 'example#UserNotFoundException' } } },
  },
});

describe('ScenarioManager', () => {
  it('lists defined scenarios', () => {
    const m = new ScenarioManager(cfg);
    expect(m.listScenarios().sort()).toEqual(['flaky', 'user-not-found']);
  });

  it('starts with no active scenario', () => {
    const m = new ScenarioManager(cfg);
    expect(m.getActive()).toBeUndefined();
  });

  it('activates known scenario by name', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    expect(m.getActive()).toBe('flaky');
  });

  it('throws on unknown scenario', () => {
    const m = new ScenarioManager(cfg);
    expect(() => m.setActive('nope')).toThrow(/unknown scenario/);
  });

  it('clears active scenario when given undefined', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    m.setActive(undefined);
    expect(m.getActive()).toBeUndefined();
  });

  it('resolveRequestScenario prefers explicit header over global active', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    expect(m.resolveRequestScenario('user-not-found')).toBe('user-not-found');
    expect(m.resolveRequestScenario(undefined)).toBe('flaky');
  });

  it('ignores unknown scenario header (falls back to active)', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    expect(m.resolveRequestScenario('nope')).toBe('flaky');
  });
});
