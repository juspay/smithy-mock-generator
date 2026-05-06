import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { watchConfig, type ConfigWatcher } from '../../src/config/watch';

describe('watchConfig', () => {
  let dir: string;
  let watcher: ConfigWatcher | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'smg-watch-'));
  });
  afterEach(async () => {
    if (watcher) await watcher.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('emits "change" with the new config when the file is updated', async () => {
    const p = join(dir, 'mock.yaml');
    writeFileSync(p, 'server:\n  port: 8080\n');
    watcher = watchConfig(p);
    await watcher.ready();

    const changed = new Promise<number>(resolve => {
      watcher!.on('change', cfg => resolve(cfg.server.port));
    });

    writeFileSync(p, 'server:\n  port: 9999\n');
    expect(await changed).toBe(9999);
  });

  it('emits "error" on malformed update without crashing', async () => {
    const p = join(dir, 'mock.yaml');
    writeFileSync(p, 'server:\n  port: 8080\n');
    watcher = watchConfig(p);
    await watcher.ready();

    const errored = new Promise<Error>(resolve => {
      watcher!.on('error', e => resolve(e));
    });

    writeFileSync(p, ':::: bad ::::');
    const e = await errored;
    expect(e.message).toMatch(/Failed to parse|Invalid config/);
  });
});
