import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMockServer, type MockServer } from '../../src/server/create';
import { loadConfig } from '../../src/config/load';
import { shapes, operations } from '../fixtures/simpleService';

describe('hot reload', () => {
  let dir: string;
  let server: MockServer | undefined;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'smg-hr-')); });
  afterEach(async () => { if (server) await server.close(); rmSync(dir, { recursive: true, force: true }); });

  it('config file changes update overrides without restart', async () => {
    const cfgPath = join(dir, 'mock.yaml');
    writeFileSync(cfgPath, 'server:\n  hotReload: true\noperations:\n  example#GetUser:\n    latencyMs: 0\n');
    const config = loadConfig(cfgPath);

    server = createMockServer({ shapes, operations, config, configPath: cfgPath });
    const addr = await server.listen(0, '127.0.0.1');
    const url = `http://${addr.host}:${addr.port}`;

    const c = await fetch(`${url}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const id = ((await c.json()) as { user: { userId: string } }).user.userId;

    expect((await fetch(`${url}/users/${id}`)).status).toBe(200);

    writeFileSync(cfgPath, 'server:\n  hotReload: true\noperations:\n  example#GetUser:\n    status: 500\n    body: { code: "Boom" }\n');

    await new Promise(r => setTimeout(r, 400));

    const r = await fetch(`${url}/users/${id}`);
    expect(r.status).toBe(500);
  });
});
