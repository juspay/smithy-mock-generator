import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { StateStore } from '../state/store';

export function loadSeed(path: string | undefined, store: StateStore): void {
  if (!path || !existsSync(path)) return;
  const data = JSON.parse(readFileSync(path, 'utf8'));
  store.import(data, 'merge');
}

export function writeSnapshot(path: string | undefined, store: StateStore): void {
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store.export(), null, 2));
}
