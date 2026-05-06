import { EventEmitter } from 'node:events';
import chokidar, { type FSWatcher } from 'chokidar';
import { loadConfig } from './load';
import type { MockConfig } from './schema';

export interface ConfigWatcher {
  on(event: 'change', listener: (cfg: MockConfig) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  ready(): Promise<void>;
  close(): Promise<void>;
}

class ConfigWatcherImpl extends EventEmitter implements ConfigWatcher {
  private fsw: FSWatcher;
  private readyPromise: Promise<void>;

  constructor(private path: string) {
    super();
    this.fsw = chokidar.watch(path, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 50, pollInterval: 25 } });
    this.readyPromise = new Promise(resolve => this.fsw.on('ready', () => resolve()));
    this.fsw.on('change', () => this.reload());
    this.fsw.on('add', () => this.reload());
  }

  private reload(): void {
    try {
      const cfg = loadConfig(this.path);
      this.emit('change', cfg);
    } catch (err) {
      this.emit('error', err as Error);
    }
  }

  ready(): Promise<void> {
    return this.readyPromise;
  }

  async close(): Promise<void> {
    await this.fsw.close();
  }
}

export function watchConfig(path: string): ConfigWatcher {
  return new ConfigWatcherImpl(path);
}
