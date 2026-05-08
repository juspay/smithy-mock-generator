import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMockServer, type MockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

describe('scenarios via X-Mock-Scenario header', () => {
  let server: MockServer;
  let url: string;
  let userId: string;

  beforeEach(async () => {
    server = createMockServer({
      shapes, operations,
      config: parseConfig({
        scenarios: {
          flaky: { defaults: { latencyMs: 0 }, operations: { 'example#GetUser': { failureRate: 1.0, onFailure: { status: 503, body: { code: 'Unavailable' } } } } },
          'user-not-found': { operations: { 'example#GetUser': { error: 'example#UserNotFoundException' } } },
        },
      }),
    });
    const addr = await server.listen(0, '127.0.0.1');
    url = `http://${addr.host}:${addr.port}`;

    const createRes = await fetch(`${url}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const created = await createRes.json() as { user: { userId: string } };
    userId = created.user.userId;
  });
  afterEach(async () => { await server.close(); });

  it('default flow returns 200', async () => {
    expect((await fetch(`${url}/users/${userId}`)).status).toBe(200);
  });

  it('X-Mock-Scenario: flaky returns the configured failure', async () => {
    const r = await fetch(`${url}/users/${userId}`, { headers: { 'x-mock-scenario': 'flaky' } });
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ code: 'Unavailable' });
  });

  it('X-Mock-Scenario: user-not-found returns the modeled error', async () => {
    const r = await fetch(`${url}/users/${userId}`, { headers: { 'x-mock-scenario': 'user-not-found' } });
    expect(r.status).toBe(404);
    expect(r.headers.get('x-amzn-errortype')).toBe('UserNotFoundException');
  });

  it('unknown scenario header is ignored (default behavior)', async () => {
    expect((await fetch(`${url}/users/${userId}`, { headers: { 'x-mock-scenario': 'wat' } })).status).toBe(200);
  });
});
