import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMockServer, type MockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

async function startWithAdmin() {
  const server = createMockServer({
    shapes,
    operations,
    config: parseConfig({
      admin: { enabled: true, port: 0 },
      scenarios: {
        'user-not-found': { operations: { 'example#GetUser': { error: 'example#UserNotFoundException' } } },
      },
    }),
  });
  const main = await server.listen(0, '127.0.0.1');
  const admin = await server.listenAdmin!(0, '127.0.0.1');
  return { server, main: `http://${main.host}:${main.port}`, admin: `http://${admin.host}:${admin.port}` };
}

describe('admin API', () => {
  let s: { server: MockServer; main: string; admin: string };

  beforeEach(async () => { s = await startWithAdmin(); });
  afterEach(async () => { await s.server.close(); });

  it('GET /admin/scenarios lists scenarios with active=null initially', async () => {
    const res = await fetch(`${s.admin}/admin/scenarios`);
    const body = await res.json() as { scenarios: string[]; active: string | null };
    expect(body.scenarios).toContain('user-not-found');
    expect(body.active).toBeNull();
  });

  it('POST /admin/scenarios/active activates a scenario and affects the main server', async () => {
    const create = await fetch(`${s.main}/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const userId = ((await create.json()) as { user: { userId: string } }).user.userId;

    expect((await fetch(`${s.main}/users/${userId}`)).status).toBe(200);

    const act = await fetch(`${s.admin}/admin/scenarios/active`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'user-not-found' }),
    });
    expect(act.status).toBe(204);

    expect((await fetch(`${s.main}/users/${userId}`)).status).toBe(404);
  });

  it('POST /admin/operations/:opId/override installs and the main server honors it', async () => {
    const ov = await fetch(`${s.admin}/admin/operations/example%23GetUser/override`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 418, body: { teapot: true } }),
    });
    expect(ov.status).toBe(204);

    const r = await fetch(`${s.main}/users/anything`);
    expect(r.status).toBe(418);
    expect(await r.json()).toEqual({ teapot: true });
  });

  it('GET /admin/state/export and POST /admin/state/import round-trip', async () => {
    await fetch(`${s.main}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const exp = await fetch(`${s.admin}/admin/state/export`);
    expect(exp.status).toBe(200);
    const dump = await exp.json();

    const reset = await fetch(`${s.admin}/admin/state/reset`, { method: 'POST' });
    expect(reset.status).toBe(204);

    const list1 = await (await fetch(`${s.main}/users`)).json() as { users: unknown[] };
    expect(list1.users).toHaveLength(0);

    const imp = await fetch(`${s.admin}/admin/state/import?mode=replace`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dump),
    });
    expect(imp.status).toBe(204);

    const list2 = await (await fetch(`${s.main}/users`)).json() as { users: unknown[] };
    expect(list2.users).toHaveLength(1);
  });
});
