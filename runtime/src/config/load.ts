import { readFileSync, existsSync } from 'node:fs';
import { extname } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { parseConfig, type MockConfig } from './schema';

export interface LoadOptions {
  required?: boolean;
}

export function loadConfig(path: string, opts: LoadOptions = {}): MockConfig {
  if (!existsSync(path)) {
    if (opts.required) throw new Error(`Config file not found: ${path}`);
    return parseConfig({});
  }

  const raw = readFileSync(path, 'utf8');
  const ext = extname(path).toLowerCase();
  let data: unknown;
  try {
    data = ext === '.json' ? JSON.parse(raw) : parseYaml(raw);
  } catch (err) {
    throw new Error(`Failed to parse config at ${path}: ${(err as Error).message}`);
  }
  try {
    return parseConfig(data);
  } catch (err) {
    throw new Error(`Invalid config at ${path}: ${(err as Error).message}`);
  }
}
