import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

describe('state persistence', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'smg-persist-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('loads state from seed at startup', async () => {
    const seedPath = join(dir, 'seed.json');
    writeFileSync(seedPath, JSON.stringify({
      'example#User': { 'userId=u-seeded': { userId: 'u-seeded', name: 'Seeded' } },
    }));

    const server = createMockServer({
      shapes, operations,
      config: parseConfig({ state: { seed: seedPath } }),
    });
    try {
      const addr = await server.listen(0, '127.0.0.1');
      const r = await fetch(`http://${addr.host}:${addr.port}/users/u-seeded`);
      expect(r.status).toBe(200);
      const body = await r.json() as { user: { name: string } };
      expect(body.user.name).toBe('Seeded');
    } finally {
      await server.close();
    }
  });

  it('writes snapshot on close', async () => {
    const snapPath = join(dir, 'state.json');
    const server = createMockServer({
      shapes, operations,
      config: parseConfig({ state: { snapshot: snapPath } }),
    });
    const addr = await server.listen(0, '127.0.0.1');
    await fetch(`http://${addr.host}:${addr.port}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    await server.close();

    expect(existsSync(snapPath)).toBe(true);
    const dump = JSON.parse(readFileSync(snapPath, 'utf8'));
    expect(Object.keys(dump['example#User']).length).toBe(1);
  });
});
