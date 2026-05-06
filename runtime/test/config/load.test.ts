import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../../src/config/load';

describe('loadConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'smg-cfg-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('loads YAML', () => {
    const p = join(dir, 'mock.yaml');
    writeFileSync(p, 'server:\n  port: 9000\nvalidation: warn\n');
    const cfg = loadConfig(p);
    expect(cfg.server.port).toBe(9000);
    expect(cfg.validation).toBe('warn');
  });

  it('loads JSON', () => {
    const p = join(dir, 'mock.json');
    writeFileSync(p, JSON.stringify({ server: { port: 9001 } }));
    const cfg = loadConfig(p);
    expect(cfg.server.port).toBe(9001);
  });

  it('returns defaults when path is missing and required=false', () => {
    const cfg = loadConfig(join(dir, 'nope.yaml'), { required: false });
    expect(cfg.server.port).toBe(8080);
  });

  it('throws when path is missing and required=true', () => {
    expect(() => loadConfig(join(dir, 'nope.yaml'), { required: true })).toThrow(/not found/i);
  });

  it('throws on malformed YAML with the file path included', () => {
    const p = join(dir, 'bad.yaml');
    writeFileSync(p, ': : :\n  bad');
    expect(() => loadConfig(p)).toThrow(new RegExp('bad.yaml'));
  });
});
