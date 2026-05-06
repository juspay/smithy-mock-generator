import { describe, it, expect } from 'vitest';
import { parseConfig } from '../../src/config/schema';

describe('MockConfigSchema', () => {
  it('accepts an empty object and applies defaults', () => {
    const cfg = parseConfig({});
    expect(cfg.server.port).toBe(8080);
    expect(cfg.server.host).toBe('127.0.0.1');
    expect(cfg.server.hotReload).toBe(false);
    expect(cfg.validation).toBe('strict');
    expect(cfg.admin.enabled).toBe(false);
    expect(cfg.defaults.latencyMs).toBe(0);
    expect(cfg.defaults.failureRate).toBe(0);
    expect(cfg.state.randomSeed).toBe(1);
    expect(cfg.scenarios).toEqual({});
    expect(cfg.operations).toEqual({});
  });

  it('accepts auth as a plain string mode', () => {
    const cfg = parseConfig({ auth: { 'smithy.api#httpBearerAuth': 'presence' } });
    expect(cfg.auth['smithy.api#httpBearerAuth']).toEqual({ mode: 'presence' });
  });

  it('accepts auth as a value-match object', () => {
    const cfg = parseConfig({
      auth: { 'smithy.api#httpApiKeyAuth': { mode: 'value-match', accept: ['k1'] } },
    });
    expect(cfg.auth['smithy.api#httpApiKeyAuth']).toEqual({ mode: 'value-match', accept: ['k1'] });
  });

  it('rejects failureRate outside [0, 1]', () => {
    expect(() => parseConfig({ defaults: { failureRate: 1.5 } })).toThrow();
  });

  it('rejects unknown top-level keys', () => {
    expect(() => parseConfig({ wat: 1 })).toThrow();
  });
});
