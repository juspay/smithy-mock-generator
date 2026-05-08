import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMockServer, type MockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

describe('createMockServer integration', () => {
  let server: MockServer;
  let baseUrl: string;

  beforeEach(async () => {
    server = createMockServer({ shapes, operations, config: parseConfig({}) });
    const addr = await server.listen(0, '127.0.0.1');
    baseUrl = `http://${addr.host}:${addr.port}`;
  });
  afterEach(async () => { await server.close(); });

  it('CRUD round-trip on User resource', async () => {
    const createRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', age: 30, status: 'ACTIVE' }),
    });
    expect(createRes.status).toBe(200);
    const created = await createRes.json();
    const userId = (created as { user: { userId: string } }).user.userId;
    expect(userId).toBeTruthy();

    const getRes = await fetch(`${baseUrl}/users/${userId}`);
    expect(getRes.status).toBe(200);
    const got = await getRes.json();
    expect((got as { user: { name: string } }).user.name).toBe('Alice');

    const patchRes = await fetch(`${baseUrl}/users/${userId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ age: 31 }),
    });
    expect(patchRes.status).toBe(200);

    const listRes = await fetch(`${baseUrl}/users`);
    expect(listRes.status).toBe(200);
    const list = await listRes.json() as { users: unknown[] };
    expect(list.users).toHaveLength(1);

    const delRes = await fetch(`${baseUrl}/users/${userId}`, { method: 'DELETE' });
    expect([200, 204]).toContain(delRes.status);

    const getAfter = await fetch(`${baseUrl}/users/${userId}`);
    expect(getAfter.status).toBe(404);
    const errBody = await getAfter.json() as { message: string };
    expect(errBody.message).toMatch(/not found/i);
  });

  it('returns 400 for validation failure', async () => {
    const res = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { fieldList: Array<{ path: string }>; code: string };
    expect(body.code).toBe('ValidationException');
    expect(body.fieldList.some(f => f.path === 'name')).toBe(true);
  });
});
